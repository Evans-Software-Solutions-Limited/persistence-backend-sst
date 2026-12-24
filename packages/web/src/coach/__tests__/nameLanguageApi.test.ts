import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { calendarApi } from "../calendar/api";
import { coachApi } from "../api/coachApi";
import { saveSession } from "../api/coachAuth";
import { sectionsApi } from "../clients/sections/api";
import { libraryApi } from "../library/api";
import { workoutValues, toWorkoutInput } from "../library/workoutBuilder";
import { notificationsApi } from "../notifications/api";
import { trainingApi } from "../training/api";
import { youApi } from "../you/api";
import { workout } from "./libraryFixtures";

/** PER-246: reads whose answers show exercise names ask for the language. */

const fetchMock = vi.fn();
const C = "/trainers/me/clients/c1";
const input = toWorkoutInput(workoutValues(workout()));

const READS: [string, () => Promise<unknown>][] = [
  ["/workouts?type=mine&limit=200", () => libraryApi.workouts()],
  ["/workouts/w1", () => libraryApi.workout("w1")],
  ["/workouts", () => libraryApi.createWorkout(input, "key")],
  ["/workouts/w1", () => libraryApi.updateWorkout("w1", input)],
  ["/exercises?limit=60&q=press", () => libraryApi.exercises("press", [])],
  ["/exercises/e1", () => libraryApi.exercise("e1")],
  [`${C}/training-week`, () => sectionsApi.trainingWeek("c1")],
  [C, () => sectionsApi.clientDetail("c1")],
  [`${C}/training-review?window=7d`, () => trainingApi.review("c1")],
  ["/trainers/me/practice", () => youApi.practice()],
  ["/users/me/recap?period=week", () => youApi.week()],
  ["/users/me/home", () => youApi.programme()],
  ["/trainers/me/notifications?limit=200", () => notificationsApi.feed()],
  ["/workouts?type=mine&limit=", () => calendarApi.workouts()],
  [
    "/workouts?type=mine&limit=100&ownerLibraryOnly=true",
    () => coachApi.workouts(),
  ],
];

beforeAll(() => loadLanguage("de"));
beforeEach(() => {
  vi.stubEnv("VITE_CORE_API_URL", "https://api.test/");
  saveSession({
    accessToken: "test-token",
    refreshToken: "test-refresh",
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    email: null,
  });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockImplementation(
    async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
});
afterEach(() => {
  setCurrentLanguage("en");
  localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const sent = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)! as [string, RequestInit];
  return { url: String(url), body: init?.body };
};

describe("the language on reads with exercise names", () => {
  it.each(READS)("%s", async (path, read) => {
    await read();
    const english = sent();
    expect(english.url).toContain(path);
    expect(english.url).not.toContain("lang");

    setCurrentLanguage("de");
    await read();
    const german = sent();
    expect(german.url).toBe(
      `${english.url}${english.url.includes("?") ? "&" : "?"}lang=de`,
    );
    // Only the address changes: what is saved is the same in both.
    expect(german.body).toEqual(english.body);
  });
});
