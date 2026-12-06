import { describe, expect, it } from "vitest";
import {
  NOT_SHARED,
  maskClientDetail,
  type ClientDetail,
} from "../clientDetail";
import {
  LEGACY_SHARING_AREAS,
  habitCategoryShared,
  type SharingAreas,
} from "../../relationships/sharingAreas";

/** PER-212: the client detail aggregate as a coach may see it. */

function detail(): ClientDetail {
  return {
    client: {
      id: "c",
      name: "Sam",
      initials: "S",
      avatarUrl: null,
      status: "active",
      ageYears: 30,
      heightCm: 180,
      preferredUnits: "metric",
      clientSince: null,
    },
    adherence: {
      overall: 75,
      band: "strong",
      categories: [
        {
          label: "Workouts completed",
          pct: 75,
          sub: "Last 28 days",
          available: true,
        },
        { label: "Calorie target", pct: 60, sub: "Days", available: true },
        {
          label: "Protein target",
          pct: null,
          sub: "Available with Fuel",
          available: false,
        },
        {
          label: "Check-ins",
          pct: null,
          sub: "Available with habits",
          available: false,
        },
        {
          label: "Sleep",
          pct: null,
          sub: "Available with Health",
          available: false,
        },
      ],
    },
    prs: [
      {
        type: "1rm",
        exerciseName: "Squat",
        value: 140,
        unit: "kg",
        achievedAt: null,
      },
    ],
    volume: { weekKg: 12000, daily: [{ date: "2026-12-01", volumeKg: 4000 }] },
    calorieHit: {
      targetKcal: 2200,
      daysHit: 3,
      daysLogged: 5,
      todayKcal: 1500,
      todayRemainingKcal: 700,
    },
    goal: {
      id: "g",
      title: "Lose weight",
      unit: "kg",
      targetDate: null,
      assignedByCoach: true,
      weight: { startKg: 90, nowKg: 85, targetKg: 80 },
      pct: 0.5,
    },
    habits: {
      habits: [
        {
          goalId: "w",
          label: "Water",
          category: "water",
          met: true,
          pct: 1,
          targetValue: 2,
          unit: "l",
        },
        {
          goalId: "s",
          label: "Sleep",
          category: "sleep",
          met: false,
          pct: 0.4,
          targetValue: 8,
          unit: "h",
        },
      ],
      collectionStreak: 3,
      collectionSatisfied: false,
    },
    aiSummary: {
      summary: null,
      coversDate: null,
      generatedAt: null,
      canManualRefresh: false,
    },
    thisWeek: {
      workoutsCompleted: 3,
      workoutsPlanned: 4,
      volumeKg: 12000,
      prs: 1,
      checkIns: null,
    },
    recentSessions: [
      { id: "s1", name: "Push", completedAt: "2026-12-01", volumeKg: 4000 },
    ],
    notes: [
      {
        id: "n",
        noteType: "general",
        title: "t",
        content: "c",
        createdAt: "x",
      },
    ],
    assignment: {} as ClientDetail["assignment"],
  };
}

const mask = (sharing: SharingAreas) =>
  maskClientDetail(detail(), sharing, (c) => habitCategoryShared(c, sharing));

const category = (d: ClientDetail, label: string) =>
  d.adherence.categories.find((c) => c.label === label)!;

describe("maskClientDetail", () => {
  it("with everything shared, changes nothing but sleep habits stay out while Sleep is off", () => {
    const out = mask({ ...LEGACY_SHARING_AREAS, sleep: true });
    expect(out.prs).toHaveLength(1);
    expect(out.habits!.habits).toHaveLength(2);
    expect(out.calorieHit).not.toBeNull();
    expect(category(out, "Sleep").sub).toBe("Available with Health");
  });

  it("Workouts and records off: no adherence %, PRs, volume, this week's training or sessions", () => {
    const out = mask({ ...LEGACY_SHARING_AREAS, workouts: false });
    expect(out.adherence.overall).toBeNull();
    expect(out.adherence.band).toBeNull();
    expect(category(out, "Workouts completed")).toEqual({
      label: "Workouts completed",
      pct: null,
      sub: NOT_SHARED,
      available: false,
    });
    expect(out.prs).toEqual([]);
    expect(out.volume).toEqual({ weekKg: null, daily: [] });
    expect(out.thisWeek).toEqual({
      workoutsCompleted: 0,
      workoutsPlanned: 4,
      volumeKg: null,
      prs: 0,
      checkIns: null,
    });
    expect(out.recentSessions).toEqual([]);
    // Other areas untouched; the coach's own notes always shown.
    expect(out.calorieHit).not.toBeNull();
    expect(out.notes).toHaveLength(1);
  });

  it("Food and calories off: no calorie hit; Calories says Not shared", () => {
    const out = mask({ ...LEGACY_SHARING_AREAS, food: false });
    expect(out.calorieHit).toBeNull();
    expect(category(out, "Calorie target").sub).toBe(NOT_SHARED);
    expect(category(out, "Workouts completed").pct).toBe(75);
  });

  it("Habits and steps off: no goal or habits", () => {
    const out = mask({ ...LEGACY_SHARING_AREAS, habits: false });
    expect(out.goal).toBeNull();
    expect(out.habits).toBeNull();
  });

  it("Weight and body off: the goal stays without its weights", () => {
    const out = mask({ ...LEGACY_SHARING_AREAS, body: false });
    expect(out.goal).toMatchObject({
      title: "Lose weight",
      weight: { startKg: null, nowKg: null, targetKg: null },
      pct: null,
    });
  });

  it("the sleep habit follows Habits and steps, not Sleep; the Health Sleep category does", () => {
    // Brad, 5 Dec: Sleep and heart data is raw Health data only.
    const out = mask(LEGACY_SHARING_AREAS);
    expect(out.habits!.habits.map((h) => h.category)).toEqual([
      "water",
      "sleep",
    ]);
    expect(out.habits!.collectionSatisfied).toBe(false);
    expect(category(out, "Sleep").sub).toBe(NOT_SHARED);
  });

  it("a habit that reads an unshared area is left out, and the week is judged on the rest", () => {
    const base = detail();
    const d: ClientDetail = {
      ...base,
      habits: {
        ...base.habits!,
        habits: [
          base.habits!.habits[0]!,
          {
            ...base.habits!.habits[1]!,
            goalId: "g",
            label: "Gym",
            category: "gym",
          },
        ],
      },
    };
    const sharing = { ...LEGACY_SHARING_AREAS, workouts: false };
    const out = maskClientDetail(d, sharing, (c) =>
      habitCategoryShared(c, sharing),
    );
    expect(out.habits!.habits.map((h) => h.category)).toEqual(["water"]);
    expect(out.habits!.collectionSatisfied).toBe(true);
  });

  it("with no goal or habits module, masking leaves them null", () => {
    const d = { ...detail(), goal: null, habits: null };
    const out = maskClientDetail(
      d,
      { ...LEGACY_SHARING_AREAS, body: false },
      () => true,
    );
    expect(out.goal).toBeNull();
    expect(out.habits).toBeNull();
  });
});
