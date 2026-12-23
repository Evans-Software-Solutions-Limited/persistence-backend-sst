import type { StoragePort } from "@/domain/ports/storage.port";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";

/** Profile choices whose last answer must be the last to reach the account. */
const ORDERED = [
  "showTemplateWorkouts",
  "language",
  "nutritionMarket",
] as const;
export type OrderedPreference = (typeof ORDERED)[number];

function parsed(payload: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(payload) as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** The ordered choices a queued profile PATCH carries. */
export function orderedPreferences(payload: string): OrderedPreference[] {
  const fields = parsed(payload);
  return fields ? ORDERED.filter((name) => fields[name] !== undefined) : [];
}

/**
 * Whether the app has stopped trying to send this value, the newest one chosen.
 * The account doesn't have it, so choosing it again must send it again.
 */
export function preferenceGivenUp(
  storage: StoragePort,
  userId: string,
  name: OrderedPreference,
  value: unknown,
): boolean {
  const unsaved = storage
    .getQueuedEntriesForEntity("profile", userId)
    .filter((entry) => orderedPreferences(entry.payload).includes(name));
  const newest = unsaved.at(-1);
  return (
    newest !== undefined &&
    !unsaved.some(isAutoResolvableSyncEntry) &&
    parsed(newest.payload)?.[name] === value
  );
}

/**
 * Remove older terminal copies of these choices without reviving their
 * mutation. Any unrelated failed profile fields remain available to the manual
 * Retry UI, and so does a malformed entry.
 */
export function stripSupersededPreferences(
  storage: StoragePort,
  userId: string,
  names: readonly OrderedPreference[],
  beforeId = Number.POSITIVE_INFINITY,
): void {
  if (names.length === 0) return;
  for (const entry of storage.getQueuedEntriesForEntity("profile", userId)) {
    if (entry.id >= beforeId || isAutoResolvableSyncEntry(entry)) continue;
    const fields = parsed(entry.payload);
    if (!fields || !names.some((name) => name in fields)) continue;

    const remaining = { ...fields };
    for (const name of names) delete remaining[name];
    if (Object.keys(remaining).length === 0) {
      storage.discardEntries([entry.id]);
    } else {
      storage.replaceInactiveMutationPayload(entry.id, remaining);
    }
  }
}
