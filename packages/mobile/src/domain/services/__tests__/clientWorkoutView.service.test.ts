import { setCurrentLanguage } from "@persistence/i18n";
import type { ClientWorkoutChange } from "@/domain/models/clientWorkout";
import {
  clientWorkout,
  finishedExercise,
  finishedWorkout,
  loggedSet,
} from "@/domain/models/__tests__/clientWorkoutFixtures";
import { draftOf, plannedLine } from "../clientWorkoutDraft.service";
import {
  alsoSwapInput,
  alsoSwapOptions,
  changesLine,
  finishedDay,
  finishedRow,
  finishedStats,
  loggedRuns,
  nameList,
  openProblem,
  refusedLine,
  saveLabel,
  saveNote,
  saveOptions,
  setsText,
  versionLines,
  workoutRow,
} from "../clientWorkoutView.service";

const SWAP: ClientWorkoutChange = {
  kind: "swapped",
  from: { exerciseId: "ex-curl", name: "Cable curl" },
  to: { exerciseId: "ex-db", name: "Incline DB curl" },
};
const about = (kind: "added" | "removed" | "edited"): ClientWorkoutChange => ({
  kind,
  exerciseId: "e",
  name: "Fly",
});

afterEach(() => setCurrentLanguage("en"));

describe("logged sets", () => {
  it("writes a weight once for sets in a row, in the coach's unit", () => {
    const sets = [loggedSet(8, 60), loggedSet(8, 60), loggedSet(10, 50)];
    expect(setsText(sets, "kg")).toBe("60 kg × 8, 8 · 50 kg × 10");
    expect(setsText([loggedSet(5, 100)], "lb")).toMatch(/^220(\.5)? lb × 5$/);
  });

  it("bodyweight reads in reps, a hold in seconds, nothing logged as nothing", () => {
    expect(setsText([loggedSet(12, null), loggedSet(9, 0)], "kg")).toBe(
      "12, 9 reps",
    );
    expect(
      setsText([loggedSet(null, null, { durationSeconds: 45 })], "kg"),
    ).toBe("45s");
    expect(setsText([loggedSet(null, 20)], "kg")).toBeNull();
    expect(setsText([], "kg")).toBeNull();
  });

  it("marks the sets the server says fell short", () => {
    const [run] = loggedRuns(
      [loggedSet(12, 20), loggedSet(8, 20, { belowPlan: true })],
      "kg",
    );
    expect(run!.sets).toEqual([
      { text: "12", short: false },
      { text: "8", short: true },
    ]);
  });
});

describe("what changed, in words", () => {
  it("names one change and counts several", () => {
    expect(changesLine([SWAP])).toBe("Cable curl becomes Incline DB curl");
    expect(changesLine([about("edited")])).toBe("Fly changed");
    expect(changesLine([about("added")])).toContain("Fly");
    expect(changesLine([about("removed")])).toContain("Fly");
    expect(changesLine([about("added")])).not.toBe(
      changesLine([about("removed")]),
    );
    expect(changesLine([{ kind: "reordered" }])).toBe(
      "Exercises in a new order",
    );
    expect(changesLine([SWAP, about("added")])).toBe("2 changes");
  });

  it("the client's version against the Library copy", () => {
    const read = clientWorkout({ version: "ongoing", differences: [SWAP] });
    expect(versionLines(read)).toEqual([
      "Cable curl is swapped here only. Your Library copy still has it.",
    ]);
    expect(
      versionLines({ ...read, differences: [SWAP, about("edited")] }),
    ).toEqual([
      "Different from your Library copy",
      "Cable curl → Incline DB curl",
      "Fly changed",
    ]);
    expect(versionLines({ ...read, version: "library" })).toEqual([]);
    expect(versionLines({ ...read, library: null })).toEqual([]);
  });
});

describe("who gets it (C14e)", () => {
  it("the three choices, this client from now on first", () => {
    const options = saveOptions(clientWorkout(), "Sam");
    expect(options.map((o) => [o.scope, o.title, o.enabled])).toEqual([
      ["client", "Sam only, from now on", true],
      ["next", "Sam only, just the next time", true],
      ["everyone", "Everyone using Upper B", true],
    ]);
    expect(options[2]!.detail).toBe(
      "Changes your Library copy, so it changes for 3 clients: Sam, Jade and Dan. Bo has their own version and keeps it.",
    );
  });

  it("leaves out what can't be used, and says why Everyone can't", () => {
    const read = clientWorkout();
    const no = (reason: "no_open_workout" | "client_has_own_version") => ({
      available: false,
      reason,
    });
    read.reach.fromNowOn = no("no_open_workout");
    read.reach.nextTime = no("no_open_workout");
    Object.assign(read.reach.everyone, no("client_has_own_version"));
    const own = saveOptions(read, "Sam");
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ scope: "everyone", enabled: false });
    expect(own[0]!.detail).toContain("Sam");
    Object.assign(read.reach.everyone, no("no_open_workout"));
    expect(saveOptions(read, "Sam")).toEqual([]);
  });

  it("offers the same swap in the client's other workouts with the exercise", () => {
    const read = clientWorkout();
    expect(alsoSwapOptions(read, [SWAP, about("edited")], "Sam")).toEqual([
      {
        id: "ex-curl:w-ua",
        title: "Swap it in Sam’s Upper A too",
        detail: "Cable curl is also in that workout.",
      },
    ]);
    expect(alsoSwapInput(read, [SWAP], [])).toEqual([]);
    // A tick left from a swap since undone sends nothing.
    expect(alsoSwapInput(read, [about("edited")], ["ex-curl:w-ua"])).toEqual(
      [],
    );
    expect(alsoSwapInput(read, [SWAP], ["ex-curl:w-ua"])).toEqual([
      {
        fromExerciseId: "ex-curl",
        toExerciseId: "ex-db",
        workoutIds: ["w-ua"],
      },
    ]);
  });

  it("the same exercise swapped twice is offered, and sent, once", () => {
    const twice: ClientWorkoutChange[] = [
      SWAP,
      { ...SWAP, to: { exerciseId: "ex-ez", name: "EZ-bar curl" } } as never,
    ];
    const read = clientWorkout();
    expect(alsoSwapOptions(read, twice, "Sam")).toHaveLength(1);
    expect(alsoSwapInput(read, twice, ["ex-curl:w-ua"])).toEqual([
      expect.objectContaining({ toExerciseId: "ex-db" }),
    ]);
  });

  it("the button and the note say who hears about it", () => {
    expect(saveLabel("client", "Sam", 3)).toBe("Save for Sam");
    expect(saveLabel("everyone", "Sam", 3)).toBe("Change for 3 clients");
    expect(saveLabel("everyone", "Sam", 1)).toBe("Change for 1 client");
    expect(saveNote("next", "Sam", 3)).toBe(
      "Sam gets a notification. Workouts already started or finished don’t change.",
    );
    expect(saveNote("everyone", "Sam", 3)).toMatch(/^All 3 get/);
    expect(saveNote("everyone", "Sam", 1)).toMatch(/^Sam gets/);
  });

  it("lists names by first name", () => {
    const c = (name: string) => ({ clientId: name, name });
    expect(nameList([])).toBe("");
    expect(nameList([c("Sam Patel")])).toBe("Sam");
    expect(nameList([c("Sam Patel"), c("Bo")])).toBe("Sam and Bo");
  });
});

describe("rows", () => {
  const read = clientWorkout();
  const [bench, curl, plank] = draftOf(read.workout);
  const row = (d = curl!, over = {}, from: Partial<typeof read> = {}) =>
    workoutRow(d, {
      read: { ...read, ...from },
      saved: d,
      edited: false,
      planned: plannedLine(d),
      unit: "kg",
      ...over,
    });

  it("last time under the plan, orange when it fell short", () => {
    expect(row(bench).detail).toEqual({
      text: "Last 92.5 kg × 8, 6, 6",
      tone: "last",
    });
    expect(row(curl).detail).toEqual({
      text: "Last 20 kg × 12, 8",
      tone: "short",
    });
    expect(row(plank).detail).toBeNull();
    expect(
      row(curl, {}, { lastTime: { status: "not_shared", session: null } })
        .detail,
    ).toBeNull();
  });

  it("a swap says what it was, from this edit or the client's version", () => {
    const db = { ...curl!, exerciseId: "ex-db", name: "Incline DB curl" };
    const now = row(db, { saved: curl, edited: true });
    expect(now.detail).toEqual({ text: "Was Cable curl", tone: "was" });
    expect(now.changed).toBe(true);
    const theirs = row(db, { saved: db }, { differences: [SWAP] });
    expect(theirs.detail?.text).toBe("Was Cable curl");
    expect(theirs.changed).toBe(true);
    expect(row(bench).changed).toBe(false);
  });
});

describe("a finished workout (C14g)", () => {
  it("time, sets, lifted and effort, with effort left out when not given", () => {
    const said = (w = finishedWorkout(), unit: "kg" | "lb" = "kg") =>
      finishedStats(w, unit).map((s) => `${s.value}${s.unit} ${s.label}`);
    expect(said()).toEqual([
      "52min Time",
      "21 Sets",
      "8.9t Lifted",
      "7/10 Effort",
    ]);
    expect(said(finishedWorkout({ effort: null, volumeKg: 640 }))).toEqual([
      "52min Time",
      "21 Sets",
      "640kg Lifted",
    ]);
    expect(said(finishedWorkout({ volumeKg: 100 }), "lb")[2]).toBe(
      "220lb Lifted",
    );
  });

  it("each exercise beside its plan, and what the client swapped", () => {
    expect(finishedRow(finishedExercise(), 0, "kg")).toMatchObject({
      planned: "Planned 8, 6, 6",
      insteadOf: null,
      note: null,
    });
    const other = finishedRow(
      finishedExercise({
        insteadOf: { exerciseId: "x", name: "Dips" },
        planned: [
          { reps: 8, repsMax: 10, durationSeconds: null },
          { reps: 8, repsMax: null, durationSeconds: null },
          { reps: null, repsMax: null, durationSeconds: 30 },
          { reps: null, repsMax: null, durationSeconds: null },
        ],
        sets: [],
      }),
      1,
      "kg",
    );
    expect(other).toMatchObject({
      planned: "Planned 8–10, 8, 30s",
      insteadOf: "Was Dips",
      runs: [],
    });
    expect(
      finishedRow(finishedExercise({ planned: null }), 0, "kg").planned,
    ).toBeNull();
  });

  it("keeps its date", () => {
    expect(finishedDay("2026-10-22T12:00:00Z")).toBe("Thu 22 Oct");
  });
});

describe("a read or save the server refused", () => {
  it("tells apart gone, refused, no signal and failed", () => {
    const e = (over: object) =>
      openProblem({ code: "unknown", ...over } as never);
    expect(e({ code: "network" })).toBe("offline");
    expect(e({ code: "timeout" })).toBe("offline");
    expect(e({ status: 404, serverCode: "workout_not_on_plan" })).toBe("gone");
    expect(e({ status: 403 })).toBe("refused");
    expect(e({ status: 500 })).toBe("failed");
  });

  it("says why in the coach's words", () => {
    const off = refusedLine("training_plan_off", "Sam");
    expect(off).toBe("Training is switched off for Sam.");
    expect(refusedLine("workout_logging_off", "Sam")).toBe(off);
    expect(refusedLine("not_shared", "Sam")).toContain("Sam");
    expect(refusedLine("not_your_client", "Sam")).not.toBe(off);
    expect(refusedLine(undefined, "Sam")).toBeTruthy();
  });
});

it("reads in German, plurals and names included", () => {
  setCurrentLanguage("de");
  expect(saveOptions(clientWorkout(), "Sam")[2]!.detail).toBe(
    "Ändert deine Bibliothekskopie und damit das Workout für 3 Personen: Sam, Jade und Dan. Bo hat eine eigene Version und behält sie.",
  );
  expect(changesLine([SWAP])).toBe("Incline DB curl statt Cable curl");
  expect(finishedStats(finishedWorkout(), "kg")[2]!.value).toBe("8,9");
  expect(finishedDay("2026-10-22T12:00:00Z")).toBe("Do. 22. Okt.");
});
