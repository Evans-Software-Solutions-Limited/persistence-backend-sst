import { act, cleanup } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() =>
  vi.fn(async (_path: string, _init?: RequestInit) => ({ data: {} })),
);
vi.mock("../api/coachApi", async (original) => ({
  ...(await original<typeof import("../api/coachApi")>()),
  coachFetch,
}));

import { clientWorkoutApi } from "../clients/workout/api";
import { changeLine, handedBack } from "../clients/workout/changeLine";
import {
  alsoOptions,
  askedAt,
  clientNames,
  closestFirst,
  dayAndTime,
  draftChanges,
  fromNextOn,
  lastTimeText,
  longDay,
  plannedText,
  setText,
  titleAfterName,
  weekHeads,
} from "../clients/workout/model";
import {
  openClientWorkout,
  openedWith,
  readSavedChange,
} from "../clients/workout/openClientWorkout";
import type { WorkoutChange } from "../clients/workout/types";
import { workoutValues } from "../library/workoutBuilder";
import { opened, row, set } from "./clientWorkoutFixtures";
import { EXERCISES } from "./libraryFixtures";

/** PER-262: what the C13 screens work out, and the requests they make. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  act(() => setCurrentLanguage("en"));
});

const swapped: WorkoutChange = {
  kind: "swapped",
  fromExerciseId: "a",
  fromName: "Cable curl",
  toExerciseId: "b",
  toName: "Incline DB curl",
};

describe("changes", () => {
  const base = workoutValues(opened().workout).exercises;

  it("opening counts none; moving counts one; adding and removing count each", () => {
    expect(draftChanges(base, base)).toEqual([]);
    expect(draftChanges(base, [base[1]!, base[0]!, base[2]!])).toEqual([
      { kind: "reordered" },
    ]);
    const added = { ...base[0]!, key: "new", exerciseId: "ex-new" };
    expect(
      draftChanges(base, [base[0]!, base[1]!, added]).map((c) => c.kind),
    ).toEqual(["added", "removed"]);
    expect(
      draftChanges(base, [
        { ...base[0]!, restSeconds: 30 },
        base[1]!,
        base[2]!,
      ]),
    ).toEqual([
      expect.objectContaining({ kind: "edited", exerciseId: "ex-Bench press" }),
    ]);
  });

  it("a stray space in a note isn't a change, as the server sees it", () => {
    const noted = [{ ...base[0]!, notes: "Slow" }];
    expect(draftChanges(noted, [{ ...noted[0]!, notes: "Slow " }])).toEqual([]);
    expect(draftChanges([base[0]!], [{ ...base[0]!, notes: " " }])).toEqual([]);
    expect(draftChanges(noted, [{ ...noted[0]!, notes: null }])).toHaveLength(
      1,
    );
  });

  it("each kind in words, and as handed back", () => {
    const all: WorkoutChange[] = [
      swapped,
      { kind: "added", exerciseId: "x", name: "Dips" },
      { kind: "removed", exerciseId: "x", name: "Dips" },
      { kind: "edited", exerciseId: "x", name: "Dips", fields: [] },
      { kind: "reordered" },
    ];
    const lines = all.map(changeLine);
    expect(lines[0]).toBe("Cable curl → Incline DB curl");
    expect(lines[4]).toBe("Exercises reordered");
    expect(new Set(lines).size).toBe(5);
    expect(all.map(handedBack)).toEqual([
      {
        kind: "swapped",
        from: { exerciseId: "a", name: "Cable curl" },
        to: { exerciseId: "b", name: "Incline DB curl" },
      },
      { kind: "added", exerciseId: "x", name: "Dips" },
      { kind: "removed", exerciseId: "x", name: "Dips" },
      { kind: "edited", exerciseId: "x", name: "Dips" },
      { kind: "reordered" },
    ]);
  });

  it("offers each other workout once per exercise swapped out", () => {
    const others = [{ workoutId: "w", name: "Upper A", exerciseIds: ["a"] }];
    expect(
      alsoOptions([swapped, swapped, { kind: "reordered" }], others),
    ).toHaveLength(1);
    expect(
      alsoOptions([swapped], [{ ...others[0]!, exerciseIds: [] }]),
    ).toEqual([]);
  });
});

describe("words and figures", () => {
  it("first names, but full names for two with the same one", () => {
    const c = (name: string) => ({ clientId: name, name });
    expect(clientNames([c("Sam Patel"), c("Jade Oak"), c("Bo Lind")])).toBe(
      "Sam, Jade and Bo",
    );
    expect(clientNames([c("Sam Patel"), c("Sam Reid")])).toBe(
      "Sam Patel and Sam Reid",
    );
    expect(clientNames([c("Sam Patel")], [c("Sam Patel"), c("Sam Reid")])).toBe(
      "Sam Patel",
    );
  });

  it("closest first: the most muscles shared, then the fewest others", () => {
    const ex = (id: string, primaryMuscles: string[]) => ({
      ...EXERCISES[0]!,
      id,
      primaryMuscles,
    });
    expect(
      closestFirst(
        [ex("other", ["x"]), ex("wide", ["m", "x"]), ex("exact", ["m"])],
        ["m"],
      ).map((e) => e.id),
    ).toEqual(["exact", "wide", "other"]);
  });

  it("sets with weight, reps only, a time, a distance or nothing", () => {
    expect(setText(set({ weightKg: 92.5 }))).toBe("92.5 × 8");
    expect(setText(set())).toBe("8");
    expect(setText(set({ reps: null, durationSeconds: 75 }))).toBe("1:15");
    expect(setText(set({ reps: null, distanceMeters: 400 }))).toBe("400 m");
    expect(setText(set({ reps: null }))).toBe("–");
    expect(
      lastTimeText([
        set({ weightKg: 60 }),
        set({ weightKg: 60, reps: 6 }),
        set({ reps: 5 }),
      ]),
    ).toBe("60 kg × 8, 6 · 5");
  });

  it("what was planned", () => {
    const p = (
      reps: number | null,
      repsMax: number | null,
      durationSeconds: number | null = null,
    ) => ({
      reps,
      repsMax,
      durationSeconds,
    });
    expect(plannedText(null)).toBeNull();
    expect(plannedText([])).toBeNull();
    expect(
      plannedText([p(8, null), p(8, 10), p(null, null, 60), p(null, null)]),
    ).toBe("8, 8–10, 1:00, –");
  });

  it("days and times, in both languages", () => {
    const now = new Date(2026, 9, 28, 12);
    const at = (day: number, h = 18, m = 40) =>
      new Date(2026, 9, day, h, m).toISOString();
    expect(askedAt(at(28, 11), now)).toBe("11:40");
    expect(askedAt(at(23, 11), now)).toBe("23 Oct, 11:40");
    expect(askedAt("nonsense", now)).toBe("");
    expect(dayAndTime(at(25), now)).toBe("Sunday 18:40");
    expect(dayAndTime(at(18), now)).toBe("Sun 18 Oct, 18:40");
    expect(longDay(at(23))).toBe("Friday 23 October");
    act(() => setCurrentLanguage("de"));
    expect(longDay(at(23))).toBe("Freitag, 23. Oktober");
    expect(dayAndTime(at(25), now)).toBe("Sonntag 18:40");
  });

  it("a check-in's title after a name", () => {
    expect(titleAfterName("Weekly check-in")).toBe("weekly check-in");
    expect(titleAfterName("PAR-Q")).toBe("PAR-Q");
    expect(titleAfterName("Monday check-in")).toBe("Monday check-in");
    act(() => setCurrentLanguage("de"));
    expect(titleAfterName("Wöchentlicher Check-in")).toBe(
      "Wöchentlicher Check-in",
    );
  });

  it("this week and last week only when that's true", () => {
    const now = new Date("2026-11-23T09:00:00Z");
    const weekly = (submittedAt: string, trigger = "weekly") => ({
      trigger,
      submittedAt,
    });
    const r = weekly("2026-11-22T10:00:00Z");
    expect(weekHeads(r, { submittedAt: "2026-11-15T10:00:00Z" }, now)).toEqual({
      now: true,
      before: true,
    });
    expect(weekHeads(r, { submittedAt: "2026-11-01T10:00:00Z" }, now)).toEqual({
      now: true,
      before: false,
    });
    expect(weekHeads(r, null, now)).toEqual({ now: true, before: false });
    expect(weekHeads(weekly(r.submittedAt, "once"), null, now).now).toBe(false);
    expect(weekHeads(weekly("2026-11-08T10:00:00Z"), null, now).now).toBe(
      false,
    );
  });

  it("each programme from its next workout on, then single workouts", () => {
    const names = (rows: ReturnType<typeof row>[]) =>
      fromNextOn(rows).map((r) => r.name);
    const single = row({ name: "Single", programme: null });
    expect(
      names([
        single,
        row({ name: "A" }),
        row({ name: "B", isNext: true }),
        row({ name: "C" }),
      ]),
    ).toEqual(["B", "C", "A", "Single"]);
    expect(names([row({ name: "A" }), row({ name: "B" })])).toEqual(["A", "B"]);
  });
});

describe("opening and handing back", () => {
  it("only goes back to a page of the coach site", () => {
    const state = (returnTo: string) => ({ clientWorkout: { returnTo } });
    expect(openedWith(state("/coach/clients")).returnTo).toBe("/coach/clients");
    expect(openedWith(state("https://elsewhere.example")).returnTo).toBe(
      undefined,
    );
    expect(openedWith(null)).toEqual({});
    expect(openedWith({ other: 1 })).toEqual({});
    expect(readSavedChange("x")).toBeNull();
  });

  it("puts what the client wrote in the state, never in the address", () => {
    const navigate = vi.fn();
    openClientWorkout(navigate, {
      clientId: "c 1",
      workoutId: "w/1",
      ask: { from: "message", text: "Private words", at: "2026-10-23" },
    });
    const [to, options] = navigate.mock.calls[0]!;
    expect(to).toBe("/coach/clients/c%201/training/workouts/w%2F1");
    expect(options.state.clientWorkout.ask.text).toBe("Private words");
  });
});

it("asks the contract's routes", async () => {
  await clientWorkoutApi.list("c1");
  await clientWorkoutApi.open("c1", "w1");
  await clientWorkoutApi.save("c1", "w1", {
    revision: "r1",
    reach: "everyone",
    exercises: [],
  });
  await clientWorkoutApi.dropVersion("c1", "w1", "r+1", true);
  await clientWorkoutApi.finished("c1", "s1");
  const calls = coachFetch.mock.calls.map(([input, init]) => {
    const url = new URL(String(input), "http://x");
    return [
      init?.method ?? "GET",
      url.pathname.slice(url.pathname.indexOf("/trainers")),
      url.searchParams.get("revision"),
      url.searchParams.get("replyFollows"),
    ];
  });
  const base = "/trainers/me/clients/c1";
  expect(calls).toEqual([
    ["GET", `${base}/workouts`, null, null],
    ["GET", `${base}/workouts/w1`, null, null],
    ["PUT", `${base}/workouts/w1`, null, null],
    ["DELETE", `${base}/workouts/w1/version`, "r+1", "true"],
    ["GET", `${base}/sessions/s1`, null, null],
  ]);
});
