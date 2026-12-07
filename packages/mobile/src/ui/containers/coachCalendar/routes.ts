/**
 * PER-144 part 2: where the iPhone calendar lives (PER-195, canvas C4b:
 * Today's Calendar tab) and where a forms-due client opens (their
 * Check-ins tab).
 */
export const coachCalendarRoutes = {
  /** PER-195 (C4b): Today's Calendar tab. */
  calendar: () =>
    ({ pathname: "/(app)/(tabs)", params: { view: "calendar" } }) as const,
  clientCheckIns: (clientId: string) =>
    ({
      pathname: "/(app)/clients/[id]",
      params: { id: clientId, tab: "check-ins" },
    }) as const,
};
