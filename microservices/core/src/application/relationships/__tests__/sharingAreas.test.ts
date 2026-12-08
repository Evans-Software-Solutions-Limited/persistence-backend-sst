import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HABIT_CATEGORY_AREAS,
  LEGACY_SHARING_AREAS,
  NO_SHARING_AREAS,
  coachSleepSharingEnabled,
  emailInviteAreas,
  compareConsentVersions,
  consentAllowsSleep,
  shouldStampConsentVersion,
  gateSleep,
  gateSleepForConsent,
  habitCategoryShared,
  inviteAreas,
  notSharedBody,
  pickAreas,
  type SharingAreas,
} from "../sharingAreas";
import {
  CONSENT_VERSION,
  LEGACY_CONSENT_VERSION,
  SLEEP_CONSENT_VERSION,
} from "../consent";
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
  it("stores the athlete's choice as an invite choice (Sleep flag on, v2 consent)", () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const chosen = { ...ALL_OFF, photos: true, sleep: true };
    expect(inviteAreas(chosen, "v2-2026-12")).toEqual({
      areas: chosen,
      source: "invite",
    });
  });

  it("PER-239: stores Sleep as off from a v1 or missing consent version, even with the flag on", () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const chosen = { ...ALL_OFF, photos: true, sleep: true };
    for (const version of ["v1-2026-07", undefined, ""]) {
      expect(inviteAreas(chosen, version)).toEqual({
        areas: { ...chosen, sleep: false },
        source: "invite",
      });
    }
  });

  it("PER-212 PR B: stores Sleep as off while its release flag is off", () => {
    const chosen = { ...ALL_OFF, photos: true, sleep: true };
    expect(inviteAreas(chosen, "v2-2026-12")).toEqual({
      areas: { ...chosen, sleep: false },
      source: "invite",
    });
  });

  it("gives an older build (no areas) the legacy set: photos and sleep off", () => {
    expect(inviteAreas(undefined, "v1-2026-07")).toEqual({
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
    expect(
      inviteAreas({ ...ALL_OFF, photos: true }, "v2-2026-12", true).areas
        .photos,
    ).toBe(false);
  });
});

describe("emailInviteAreas (PER-239 PR 2)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("stores every area off, Sleep included, when the app sends no choice", () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    expect(NO_SHARING_AREAS).toEqual(ALL_OFF);
    for (const version of ["v1-2026-07", "v2-2026-12", undefined]) {
      expect(emailInviteAreas(undefined, version)).toEqual({
        areas: ALL_OFF,
        source: "invite",
      });
      expect(emailInviteAreas(undefined, version, true).areas).toEqual(ALL_OFF);
    }
  });

  it("never hands out the shared all-off object", () => {
    const a = emailInviteAreas(undefined, "v2-2026-12").areas;
    a.food = true;
    expect(NO_SHARING_AREAS.food).toBe(false);
    expect(emailInviteAreas(undefined, "v2-2026-12").areas.food).toBe(false);
  });

  it("keeps an explicit choice, gated as on any invite", () => {
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    const chosen = { ...ALL_OFF, food: true, photos: true, sleep: true };
    expect(emailInviteAreas(chosen, "v2-2026-12")).toEqual({
      areas: chosen,
      source: "invite",
    });
    expect(emailInviteAreas(chosen, "v1-2026-07").areas).toEqual({
      ...chosen,
      sleep: false,
    });
    expect(emailInviteAreas(chosen, "v2-2026-12", true).areas).toEqual({
      ...chosen,
      photos: false,
    });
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

describe("PER-239: the consent-version gate on Sleep", () => {
  it("the current version is v2-2026-12, which is the first that covers Sleep", () => {
    expect(CONSENT_VERSION).toBe("v2-2026-12");
    expect(SLEEP_CONSENT_VERSION).toBe("v2-2026-12");
    expect(LEGACY_CONSENT_VERSION).toBe("v1-2026-07");
  });

  it("allows Sleep only from v2-2026-12 or a later version, comparing the version itself", () => {
    for (const later of [
      "v2-2026-12",
      "v2-2027-01",
      "v2-2030-06",
      "v3-2026-01",
      "v10-2025-01",
    ]) {
      expect(consentAllowsSleep(later)).toBe(true);
    }
    for (const earlier of [
      "v1-2026-07",
      "v2-2026-11",
      "v2-2025-12",
      "v1-2027-12",
      "v0-2030-01",
    ]) {
      expect(consentAllowsSleep(earlier)).toBe(false);
    }
  });

  it("refuses Sleep for a missing or unrecognised version", () => {
    for (const bad of [
      undefined,
      "",
      "v2",
      "2026-12",
      "V2-2026-12",
      "v2-2026-12-extra",
      "v2-26-12",
      "photos-v1",
    ]) {
      expect(consentAllowsSleep(bad)).toBe(false);
    }
  });

  it("gateSleepForConsent keeps the other areas as sent and never mutates its input", () => {
    const all = { ...ALL_OFF, workouts: true, habits: true, sleep: true };
    // Flag off: Sleep off whatever the version.
    expect(gateSleepForConsent(all, "v2-2026-12")).toEqual({
      ...all,
      sleep: false,
    });
    vi.stubEnv("COACH_SLEEP_SHARING_ENABLED", "true");
    expect(gateSleepForConsent(all, "v2-2026-12")).toEqual(all);
    expect(gateSleepForConsent(all, "v1-2026-07")).toEqual({
      ...all,
      sleep: false,
    });
    expect(gateSleepForConsent(all, undefined)).toEqual({
      ...all,
      sleep: false,
    });
    expect(all.sleep).toBe(true);
  });
});

describe("PER-239 round 2: comparing and stamping consent versions", () => {
  it("orders versions by number, then year, then month; null when either is not a version", () => {
    expect(compareConsentVersions("v2-2026-12", "v2-2026-12")).toBe(0);
    expect(compareConsentVersions("v2-2026-12", "v1-2026-07")).toBeGreaterThan(
      0,
    );
    expect(compareConsentVersions("v1-2026-07", "v2-2026-12")).toBeLessThan(0);
    expect(compareConsentVersions("v2-2027-01", "v2-2026-12")).toBeGreaterThan(
      0,
    );
    expect(compareConsentVersions("v2-2026-11", "v2-2026-12")).toBeLessThan(0);
    expect(compareConsentVersions(undefined, "v2-2026-12")).toBeNull();
    expect(compareConsentVersions("v2-2026-12", null)).toBeNull();
    expect(compareConsentVersions("latest", "v2-2026-12")).toBeNull();
  });

  it("stamps only a valid version at least as new as the stored one", () => {
    expect(shouldStampConsentVersion("v2-2026-12", "v1-2026-07")).toBe(true);
    expect(shouldStampConsentVersion("v2-2026-12", "v2-2026-12")).toBe(true);
    // A stored value that is missing or not a version is replaced.
    expect(shouldStampConsentVersion("v2-2026-12", null)).toBe(true);
    expect(shouldStampConsentVersion("v2-2026-12", "photos-v1")).toBe(true);
    // Never a downgrade, and never from a missing or malformed version.
    expect(shouldStampConsentVersion("v1-2026-07", "v2-2026-12")).toBe(false);
    expect(shouldStampConsentVersion(undefined, "v1-2026-07")).toBe(false);
    expect(shouldStampConsentVersion("", null)).toBe(false);
    expect(shouldStampConsentVersion("latest", "v1-2026-07")).toBe(false);
  });
});
