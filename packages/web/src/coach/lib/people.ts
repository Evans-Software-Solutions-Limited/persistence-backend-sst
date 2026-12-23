import { t } from "@persistence/i18n";

/**
 * Names and contact details for the add-client flow (C11a). Pure helpers.
 *
 * The canvas writes "her"/"she" for its sample client. The app never knows a
 * client's pronouns, so copy uses the client's first name or "they" instead.
 */

export function joinName(first: string, last: string): string {
  return [first.trim(), last.trim()].filter(Boolean).join(" ");
}

/** Split a stored display name back into first / last for editing. */
export function splitName(displayName: string): {
  first: string;
  last: string;
} {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

export function firstName(displayName: string): string {
  return splitName(displayName).first;
}

export function initials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ContactParse =
  | { kind: "empty" }
  | { kind: "email"; value: string }
  | { kind: "invalid" };

/**
 * The "Email" field (C11a) → the profile's contact email. Invites go by
 * email only (Brad, Dec 2026), so a mobile number is not accepted; a phone
 * already on a profile is left as it is.
 */
export function parseContact(raw: string): ContactParse {
  const value = raw.trim();
  if (value === "") return { kind: "empty" };
  return EMAIL_RE.test(value) && value.length <= 320
    ? { kind: "email", value }
    : { kind: "invalid" };
}

export function contactOf(profile: { contactEmail: string | null }): string {
  return profile.contactEmail ?? "";
}

/** "2h", "3d", "just now": the roster's Active column. */
export function lastActive(
  iso: string | null,
  now: number = Date.now(),
): string | null {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return null;
  const mins = Math.max(0, Math.round((now - at) / 60_000));
  if (mins < 1) return t("webCoach:clients.lastJustNow");
  if (mins < 60) return t("webCoach:clients.lastMinutes", { number: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return t("webCoach:clients.lastHours", { number: hours });
  const days = Math.round(hours / 24);
  if (days < 7) return t("webCoach:clients.lastDays", { number: days });
  return t("webCoach:clients.lastWeeks", { number: Math.round(days / 7) });
}

/** "09:14" in the coach's local time: the offline banner's "as of". */
export function clockTime(epochMs: number): string {
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
