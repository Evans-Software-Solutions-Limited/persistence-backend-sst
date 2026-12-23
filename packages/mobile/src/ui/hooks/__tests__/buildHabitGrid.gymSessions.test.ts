import { buildHabitGrid } from "@/ui/hooks/useGetHabits";

const USER = "athlete-1";

describe("buildHabitGrid: gym sessions this week (PER-247)", () => {
  const WEEK = [16, 17, 18, 19, 20, 21, 22].map((d) => `2026-11-${d}`);
  const gym = {
    category: "gym",
    enabled: true,
    goalId: "g-gym",
    assignedByCoach: false,
    locked: false,
    targetValue: 3,
    unit: "x",
    period: "weekly",
    completionRule: "count",
    daysPerWeek: null,
    tolerancePct: null,
    pending: null,
  };
  /** The API sends the count as text, whatever the app's type says. */
  const row = (day: string, count: number | null, id = "derived-") => ({
    id: `${id}g-gym-${day}`,
    userId: USER,
    goalId: "g-gym",
    completedAt: `${day}T12:00:00.000Z`,
    localCompletedDate: day,
    value: (count === null ? null : String(count)) as unknown as number | null,
  });
  const grid = (rows: ReturnType<typeof row>[]) =>
    buildHabitGrid(rows, WEEK, [gym])[0]!;

  it("adds up each day's sessions; the ticks stay one a day", () => {
    const g = grid([row("2026-11-16", 2), row("2026-11-18", 1)]);
    expect(g.sessions).toBe(3);
    expect(g.days.filter(Boolean)).toHaveLength(2);
  });

  it("leaves out last week, which the 7-day read still holds", () => {
    const g = grid([row("2026-11-15", 2), row("2026-11-16", 1)]);
    expect(g.sessions).toBe(1);
  });

  it("isn't known when any day this week comes without a count", () => {
    expect(
      grid([row("2026-11-16", 2), row("2026-11-17", null)]).sessions,
    ).toBeNull();
    // Last week's doesn't matter.
    expect(grid([row("2026-11-15", null)]).sessions).toBe(0);
  });

  it("a ticked completion isn't a session: the streak doesn't count it", () => {
    const g = grid([row("2026-11-16", 1), row("2026-11-17", 1, "real-")]);
    expect(g.sessions).toBe(1);
    expect(g.days.filter(Boolean)).toHaveLength(2);
  });
});
