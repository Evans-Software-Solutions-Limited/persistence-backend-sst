/**
 * Update-profile command — offline-capable.
 *
 * Spec: specs/08-profile-settings/design.md § Revised 2026-05-31 § I
 *       (offline-first profile write — closes requirements STORY-009 AC 9.2)
 *       specs/08-profile-settings/requirements.md STORY-010
 *
 * Before this command, `EditProfileContainer` called `api.updateProfile`
 * directly — a bare `PATCH /profile` that failed hard when offline (no
 * queue, no optimistic write). That contradicted the V2 offline-first
 * invariant + the spec's AC 9.2 ("edit-profile saves queue + optimistic").
 *
 * This command mirrors `updateWorkoutCommand`:
 *   1. validate the patch (DOB format — keeps a bad date out of the queue,
 *      since the sync worker POSTs queued payloads with no feedback loop)
 *   2. optimistically merge the patch into the cached `/profile/page`
 *      payload so the drawer + edit form reflect the change immediately
 *   3. enqueue a PATCH /profile mutation for the sync worker to drain
 *
 * The cached profile-page payload is the read source for both the drawer
 * (`useProfilePage`) and the edit form, so the optimistic write is what
 * makes the change survive an offline save + app restart until the queue
 * drains.
 */

import type { ProfilePageData } from "@/domain/models/profilePage";
import type { ApiProfile } from "@/domain/ports/api.port";
import type { StoragePort } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import { fail, ok, type Result, type ValidationError } from "@/shared/errors";
import { isIsoDateString } from "@/shared/utils/date";
import { t } from "@persistence/i18n";
import {
  orderedPreferences,
  stripSupersededPreferences,
} from "./profile-preference-queue";

/** The subset of profile fields the Edit Profile screen can patch. */
export type UpdateProfileInput = Partial<
  Pick<
    ApiProfile,
    | "fullName"
    | "fitnessLevel"
    | "dateOfBirth"
    | "gender"
    | "heightCm"
    | "weightUnit"
    | "heightUnit"
    | "isProfilePublic"
    | "showTemplateWorkouts"
    | "language"
    | "nutritionMarket"
  >
>;

export type UpdateProfileCommandDeps = {
  storage: StoragePort;
  userId: string;
};

export function updateProfileCommand(
  deps: UpdateProfileCommandDeps,
  input: UpdateProfileInput,
): Result<void, ValidationError> {
  // No-op patch — nothing changed, nothing to enqueue. Caller treats
  // this as success (routes back) without a pointless queue entry.
  if (Object.keys(input).length === 0) {
    return ok(undefined);
  }

  // Validate DOB shape BEFORE enqueueing. `null` clears the field (valid);
  // a non-empty string must be a real YYYY-MM-DD calendar date. An invalid
  // date queued offline would 500 the server on every drain attempt.
  if (typeof input.dateOfBirth === "string") {
    if (!isIsoDateString(input.dateOfBirth)) {
      return fail({
        kind: "validation",
        fields: {
          dateOfBirth: t("account:profile.error.date"),
        },
      });
    }
  }

  if (input.fullName !== undefined && input.fullName !== null) {
    if (input.fullName.trim().length === 0) {
      return fail({
        kind: "validation",
        fields: { fullName: t("account:profile.error.name") },
      });
    }
  }

  // Sanity-bound height before enqueueing — an invalid value queued offline
  // would 500 the server on every drain attempt, same rationale as DOB.
  if (typeof input.heightCm === "number") {
    if (
      !Number.isFinite(input.heightCm) ||
      input.heightCm < 50 ||
      input.heightCm > 272
    ) {
      return fail({
        kind: "validation",
        fields: { heightCm: t("account:profile.error.height") },
      });
    }
  }

  // Optimistic cache write — merge the patch into the cached profile-page
  // payload so reads reflect it instantly (and across a restart) until the
  // queue drains. Skipped when there's no cached row yet (the next
  // /profile/page fetch will carry server truth).
  const cached = deps.storage.getCachedProfilePage(deps.userId);
  if (cached) {
    const merged: ProfilePageData = {
      ...cached.payload,
      profile: {
        ...cached.payload.profile,
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.fitnessLevel !== undefined
          ? { fitnessLevel: input.fitnessLevel }
          : {}),
        ...(input.dateOfBirth !== undefined
          ? { dateOfBirth: input.dateOfBirth }
          : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.heightCm !== undefined ? { heightCm: input.heightCm } : {}),
        ...(input.weightUnit !== undefined
          ? { weightUnit: input.weightUnit }
          : {}),
        ...(input.heightUnit !== undefined
          ? { heightUnit: input.heightUnit }
          : {}),
        ...(input.isProfilePublic !== undefined
          ? { isProfilePublic: input.isProfilePublic }
          : {}),
        ...(input.showTemplateWorkouts !== undefined
          ? { showTemplateWorkouts: input.showTemplateWorkouts }
          : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(input.nutritionMarket !== undefined
          ? { nutritionMarket: input.nutritionMarket }
          : {}),
      },
    };
    deps.storage.cacheProfilePage(deps.userId, merged);
  }

  // A terminal older preference must not become live again through the manual
  // Retry flow after this newer choice succeeds. Remove only the superseded
  // field; unrelated failed profile edits remain recoverable in place. Before
  // merging too: the waiting change can be older than the refused one, and then
  // sending it wouldn't clear the refused copy.
  const ordered = orderedPreferences(JSON.stringify(input));
  stripSupersededPreferences(deps.storage, deps.userId, ordered);

  // Coalesce edits into the newest rewritable profile PATCH. Besides keeping
  // the queue small, this makes a rapid OFF -> ON preference change one
  // latest-write-wins mutation instead of two requests whose failures could
  // later replay the older value. In-flight/terminal rows are deliberately
  // not rewritten by the storage port, so they receive a following PATCH.
  //
  // An ordered choice joins only the newest row of all, whatever its state.
  // Rows are sent by id, so in an older one it could go before a value of the
  // same setting that is already on its way, and lose to it.
  const rows = deps.storage.getQueuedEntriesForEntity("profile", deps.userId);
  const newestId = Math.max(...rows.map((entry) => entry.id));
  const queuedUpdate = rows
    .filter(
      (entry) =>
        (ordered.length === 0 || entry.id === newestId) &&
        entry.operation === "update" &&
        entry.endpoint === "/profile" &&
        entry.method === "PATCH" &&
        (entry.status === "pending" || entry.status === "failed") &&
        isAutoResolvableSyncEntry(entry),
    )
    .at(-1);

  if (queuedUpdate) {
    try {
      const pending = JSON.parse(queuedUpdate.payload) as unknown;
      if (
        typeof pending === "object" &&
        pending !== null &&
        !Array.isArray(pending)
      ) {
        deps.storage.updateMutationPayload(queuedUpdate.id, {
          ...(pending as Record<string, unknown>),
          ...input,
        });
        return ok(undefined);
      }
    } catch {
      // Leave malformed history for the sync failure surface and enqueue a
      // clean patch rather than destroying evidence needed for recovery.
    }
  }

  deps.storage.enqueueMutation({
    entityType: "profile",
    entityId: deps.userId,
    operation: "update",
    payload: input,
    endpoint: "/profile",
    method: "PATCH",
  });

  return ok(undefined);
}
