/**
 * The rail places a coach path belongs to (PER-131 adds Today and
 * Notifications, PER-136 Messages, PER-217 You and its settings).
 */

export type CoachPlace =
  | "clients"
  | "library"
  | "today"
  | "notifications"
  | "messages"
  | "you";

export function placeFor(pathname: string): CoachPlace {
  if (pathname.startsWith("/coach/library")) return "library";
  if (pathname.startsWith("/coach/today")) return "today";
  if (pathname.startsWith("/coach/notifications")) return "notifications";
  if (pathname.startsWith("/coach/messages")) return "messages";
  if (pathname.startsWith("/coach/you")) return "you";
  return "clients";
}
