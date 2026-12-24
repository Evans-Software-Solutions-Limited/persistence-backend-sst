import { getApiBaseUrl } from "@/adapters/api";
import type {
  TranslationConsent,
  TranslationConsentSource,
} from "@/domain/models/translationConsent";
import type { ApiPort } from "@/domain/ports/api.port";
import type { AuthPort } from "@/domain/ports/auth.port";
import type { StoragePort, SyncQueueEntry } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import { translationChoiceRequest } from "@/domain/services/translationConsent.service";
import { fail, ok, type ApiError, type Result } from "@/shared/errors";
import { processSyncQueue } from "./sync.command";

/**
 * A client's answer about translation with one coach (PER-246, H1–H10).
 *
 * Saying yes needs the server: nothing counts as agreed until it has saved it.
 * "Not now" and "Turn off" count on this phone at once, and wait in the sync
 * queue when there is no connection.
 */

export const TRANSLATION_CHOICE_ENTITY = "translation_consent";

type Deps = { storage: StoragePort; userId: string };

function queued(deps: Deps): SyncQueueEntry[] {
  return deps.storage
    .getUncompletedMutations()
    .filter(
      (e) =>
        e.entityType === TRANSLATION_CHOICE_ENTITY &&
        e.entityId?.startsWith(`${deps.userId}:`) === true &&
        isAutoResolvableSyncEntry(e),
    );
}

export const queuedTranslationChoices = (
  storage: StoragePort,
  userId: string,
): SyncQueueEntry[] => queued({ storage, userId });

const entityId = (userId: string, relationshipId: string) =>
  `${userId}:${relationshipId}`;

/** The server's list, with answers it hasn't had yet on top. */
export function reconcileTranslationConsents(
  storage: StoragePort,
  userId: string,
  server: TranslationConsent[],
): TranslationConsent[] {
  const waiting = new Set(queued({ storage, userId }).map((e) => e.entityId));
  return server.map((c) =>
    waiting.has(entityId(userId, c.relationshipId))
      ? { ...c, state: "off", since: null }
      : c,
  );
}

/** "Not now" (H1, H2) or "Turn off" (H8). Works offline. */
export function declineTranslationCommand(
  deps: Deps,
  relationshipId: string,
  choice: "not_now" | "turn_off",
  source: TranslationConsentSource,
): void {
  const { storage, userId } = deps;
  const { endpoint, body } = translationChoiceRequest(
    relationshipId,
    choice,
    source,
  );
  storage.enqueueMutation({
    entityType: TRANSLATION_CHOICE_ENTITY,
    entityId: entityId(userId, relationshipId),
    operation: "update",
    payload: body,
    endpoint,
    method: "POST",
  });
  const cached = storage.getCachedTranslationConsents(userId);
  if (cached) {
    storage.cacheTranslationConsents(
      userId,
      reconcileTranslationConsents(storage, userId, cached),
    );
  }
}

/** Agree (H3). On until the server says so: no. */
export async function agreeToTranslationCommand(
  deps: Deps & { api: ApiPort; auth: AuthPort },
  relationshipId: string,
  source: TranslationConsentSource,
): Promise<Result<void, ApiError>> {
  const { api, auth, storage, userId } = deps;
  const waiting = () =>
    queued(deps).filter((e) => e.entityId === entityId(userId, relationshipId));
  // An earlier no goes first, or it would undo this yes when it arrives.
  if (waiting().length > 0) {
    await processSyncQueue(storage, auth, getApiBaseUrl());
    if (waiting().length > 0) {
      return fail({
        kind: "api",
        code: "network",
        message: "An earlier answer hasn't been sent yet",
      });
    }
  }
  const saved = await api.saveTranslationConsent(
    relationshipId,
    "agree",
    source,
  );
  if (!saved.ok) return saved;
  storage.cacheTranslationConsents(
    userId,
    reconcileTranslationConsents(storage, userId, saved.value),
  );
  return ok(undefined);
}

/**
 * A queued no that the server has nothing to do with: coaching has ended (404),
 * or it now asks in other words (409). Resolved, never retried.
 */
export const isGoneTranslationChoice = (
  entry: SyncQueueEntry,
  status: number,
): boolean =>
  entry.entityType === TRANSLATION_CHOICE_ENTITY &&
  (status === 404 || status === 409);
