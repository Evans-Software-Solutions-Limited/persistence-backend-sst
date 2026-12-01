/**
 * PER-144 part 2: where the iPhone calendar lives (Brad, 29 Nov: an icon in
 * the coach Today header opens it as its own page) and where a forms-due
 * client opens (their Check-ins tab).
 */
export const coachCalendarRoutes = {
  calendar: () => ({ pathname: "/(app)/coach-calendar" }) as const,
  clientCheckIns: (clientId: string) =>
    ({
      pathname: "/(app)/clients/[id]",
      params: { id: clientId, tab: "check-ins" },
    }) as const,
};
