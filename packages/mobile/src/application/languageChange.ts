/**
 * When the language was last changed while the app was open (PER-246). Some
 * server replies carry words only the server can translate, such as a built-in
 * workout's notes, so one saved before the change is out of date however
 * recent it is.
 */
let changedAt = 0;

export function noteLanguageChange(now: number = Date.now()): void {
  changedAt = now;
}

/** Whether a reply saved at `syncedAt` is from before the last change. */
export const savedBeforeLanguageChange = (syncedAt: string | null): boolean =>
  syncedAt !== null && Date.parse(syncedAt) < changedAt;
