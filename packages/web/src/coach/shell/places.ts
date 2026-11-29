/** The rail places a coach path belongs to (PER-131 adds Today and Notifications, PER-136 Messages). */

export function placeFor(
  pathname: string,
): "clients" | "library" | "today" | "notifications" | "messages" {
  if (pathname.startsWith("/coach/library")) return "library";
  if (pathname.startsWith("/coach/today")) return "today";
  if (pathname.startsWith("/coach/notifications")) return "notifications";
  if (pathname.startsWith("/coach/messages")) return "messages";
  return "clients";
}
