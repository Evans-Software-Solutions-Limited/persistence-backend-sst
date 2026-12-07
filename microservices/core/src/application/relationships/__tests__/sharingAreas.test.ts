import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HABIT_CATEGORY_AREAS,
  LEGACY_SHARING_AREAS,
  coachSleepSharingEnabled,
  gateSleep,
  habitCategoryShared,
  inviteAreas,
  notSharedBody,
  pickAreas,
  type SharingAreas,
} from "../sharingAreas";
import { EVENT_AREAS, kindsForArea } from "../../coaching/events/kinds";
import { maskRosterRow } from "../../trainers/clients/trainersClientsListHandler";

/** PER-212: the pure parts of per-area sharing. */

const ALL_OFF: SharingAreas = {
  workouts: false,
  food: false,
  body: false,
  habits: false,
  photos: false,
  sleep: false,
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("inviteAreas", () => {
  it("stores the athlete's choice as an invite choice (Sleep flag on)", () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const chosen = { ...ALL_OFF, photos: true, sleep: true };
    expect(inviteAreas(chosen)).toEqual({ areas: chosen, source: "invite" });
  });

  it("PER-212 PR B: stores Sleep as off while its release flag is off", () => {
    const chosen = { ...ALL_OFF, photos: true, sleep: true };
    expect(inviteAreas(chosen)).toEqual({
      areas: { ...chosen, sleep: false },
      source: "invite",
    });
  });

  it("gives an older build (no areas) the legacy set: photos and sleep off", () => {
    expect(inviteAreas(undefined)).toEqual({
      areas: { ...LEGACY_SHARING_AREAS },
      source: "legacy",
    });
    expect(LEGACY_SHARING_AREAS).toEqual({
      workouts: true,
      food: true,
      body: true,
      habits: true,
      photos: false,
      sleep: false,
    });
  });

  it("never gives an AI coach photos", () => {
    expect(inviteAreas({ ...ALL_OFF, photos: true }, true).areas.photos).toBe(
      false,
    );
  });
});

describe("pickAreas and notSharedBody", () => {
  it("keeps only the six areas", () => {
    const extra = { ...ALL_OFF, food: true, admin: true } as SharingAreas;
    expect(pickAreas(extra)).toEqual({ ...ALL_OFF, food: true });
  });

  it("answers Not shared with the area", () => {
    expect(notSharedBody("food")).toEqual({
      code: "not_shared",
      area: "food",
      message: "Not shared",
    });
  });
});

describe("habitCategoryShared", () => {
  const habitsOnly = { ...ALL_OFF, habits: true };
  it("needs Habits and steps for every habit", () => {
    for (const category of Object.keys(HABIT_CATEGORY_AREAS)) {
      expect(habitCategoryShared(category, ALL_OFF)).toBe(false);
    }
    expect(habitCategoryShared("water", habitsOnly)).toBe(true);
    expect(habitCategoryShared("steps", habitsOnly)).toBe(true);
    // Unknown or missing categories need Habits only.
    expect(habitCategoryShared("future", habitsOnly)).toBe(true);
    expect(habitCategoryShared(null, habitsOnly)).toBe(true);
  });

  it("needs the area a habit reads: gym workouts, calories food; the sleep habit is a habit", () => {
    expect(habitCategoryShared("gym", habitsOnly)).toBe(false);
    expect(habitCategoryShared("gym", { ...habitsOnly, workouts: true })).toBe(
      true,
    );
    expect(habitCategoryShared("calories", habitsOnly)).toBe(false);
    expect(habitCategoryShared("calories", { ...habitsOnly, food: true })).toBe(
      true,
    );
    // Brad, 5 Dec: the sleep habit belongs under Habits and steps; the Sleep
    // area is raw sleep and heart data from Health only.
    expect(habitCategoryShared("sleep", habitsOnly)).toBe(true);
    expect(
      habitCategoryShared("sleep", {
        ...habitsOnly,
        habits: false,
        sleep: true,
      }),
    ).toBe(false);
  });
});

describe("event areas", () => {
  it("maps workout, record and training-behind events to Workouts, photos to Photos, streaks to Habits", () => {
    expect(kindsForArea("workouts").sort()).toEqual(
      ["record_hit", "training_behind", "workout_completed"].sort(),
    );
    expect(kindsForArea("photos")).toEqual(["progress_photos_added"]);
    expect(kindsForArea("habits")).toEqual(["habit_streak_broken"]);
    expect(kindsForArea("food")).toEqual([]);
    expect(EVENT_AREAS.form_completed).toBeUndefined();
  });
});

describe("maskRosterRow", () => {
  const row = {
    id: "c",
    adherence: 80,
    band: "strong",
    lastSeenAt: "2026-12-01T10:00:00.000Z",
    flags: [{ tone: "gold", label: "NEW PR" }],
  };

  it("empties the workout numbers when Workouts and records isn't shared", () => {
    expect(
      maskRosterRow(row, { ...LEGACY_SHARING_AREAS, workouts: false }),
    ).toEqual({
      id: "c",
      adherence: null,
      band: null,
      lastSeenAt: null,
      flags: [],
    });
  });

  it("leaves a sharing or pending client's row alone", () => {
    expect(maskRosterRow(row, LEGACY_SHARING_AREAS)).toBe(row);
    expect(maskRosterRow(row, undefined)).toBe(row);
  });
});

describe("PER-212 PR B: the Sleep release flag", () => {
  it('is off unless COACH_SLEEP_SHARING_ENABLED is exactly "true"', () => {
    expect(coachSleepSharingEnabled()).toBe(false);
    for (const value of ["", "false", "1", "TRUE", "on"]) {
      vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", value);
      expect(coachSleepSharingEnabled()).toBe(false);
    }
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    expect(coachSleepSharingEnabled()).toBe(true);
  });

  it("gateSleep forces only Sleep off while the flag is off, without changing its input", () => {
    const all = { ...ALL_OFF, workouts: true, photos: true, sleep: true };
    expect(gateSleep(all)).toEqual({ ...all, sleep: false });
    expect(all.sleep).toBe(true);
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    expect(gateSleep(all)).toEqual(all);
  });
});
