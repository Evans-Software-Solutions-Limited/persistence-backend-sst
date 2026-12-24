import { togetherInitials } from "../TogetherAthleteAvatar";
import { t } from "@persistence/i18n";
import { displayLocale } from "@/shared/utils/locale";

/** Under this, the time left turns amber (canvas P5). */
export const SOON_MS = 6 * 3_600_000;
const MINUTE = 60_000;

/** "1 d 4 h left", "20 h left", "40 min left": what a waiting workout has. */
export function timeLeft(expiresAt: string, now: number): string {
  const minutes = Math.max(
    1,
    Math.floor((Date.parse(expiresAt) - now) / MINUTE),
  );
  if (minutes < 60) return t("together:left.minutes", { number: minutes });
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days === 0) return t("together:left.hours", { number: hours });
  return hours % 24 === 0
    ? t("together:left.days", { number: days })
    : t("together:left.daysHours", { days, hours: hours % 24 });
}
export const isSoon = (expiresAt: string, now: number) =>
  Date.parse(expiresAt) - now < SOON_MS;

const parts = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(iso)
    .toLocaleDateString(displayLocale("en-GB"), options)
    .replace(",", "");
/** "18:05" on this phone's clock. */
export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString(displayLocale("en-GB"), {
    hour: "2-digit",
    minute: "2-digit",
  });
/** "Thu 18:05". */
export const dayAndTime = (iso: string) =>
  `${parts(iso, { weekday: "short" })} ${clock(iso)}`;
/** "17 Dec". */
export const shortDate = (iso: string) =>
  parts(iso, { day: "numeric", month: "short" });
/** "Thu 17 Dec · 18:05–18:57". */
export const workoutWhen = (startedAt: string, completedAt: string) =>
  `${parts(startedAt, { weekday: "short", day: "numeric", month: "short" })} · ${clock(startedAt)}–${clock(completedAt)}`;
/** "52:08", or "1:02:08" from an hour up. */
export function duration(startedAt: string, completedAt: string): string {
  const seconds = Math.max(
    0,
    Math.round((Date.parse(completedAt) - Date.parse(startedAt)) / 1000),
  );
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0
    ? `${h}:${two(m)}:${two(seconds % 60)}`
    : `${m}:${two(seconds % 60)}`;
}

/** What the screens call a person: never a pronoun, never blank. */
export function personNames(displayName: string | null | undefined) {
  const full = displayName?.trim() || t("together:partner");
  return {
    full,
    first: displayName?.trim() ? full.split(/\s+/)[0]! : full,
    initials: togetherInitials(full),
  };
}
/** "Jo", "Jo and Sam", "Jo, Sam and Kemi". */
export const andNames = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? "")
    : t("together:names.and", {
        names: names.slice(0, -1).join(", "),
        last: names[names.length - 1],
      });
/** "Thu 17 Dec · 18:05". */
export const startedWhen = (iso: string) =>
  `${parts(iso, { weekday: "short", day: "numeric", month: "short" })} · ${clock(iso)}`;
