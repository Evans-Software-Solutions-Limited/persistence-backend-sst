import type {
  ProgramAssignmentEntry,
  ProgramDetail,
} from "@/domain/models/program";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import {
  assignedLine,
  clientAssignment,
  clientProgrammes,
  programmeLine,
  recordWorkoutIds,
  singleWorkoutMeta,
  singleWorkouts,
  workoutMeta,
  workoutStates,
  workoutStatus,
} from "@/domain/services/coachClientProgrammes.service";

const assignment = (
  over: Partial<ProgramAssignmentEntry> = {},
): ProgramAssignmentEntry => ({
  id: "pa-1",
  clientId: "c-sam",
  clientName: "Sam Patel",
  clientInitials: "SP",
  avatarUrl: null,
  startDate: "2026-10-01",
  endDate: null,
  status: "started",
  currentWeek: 9,
  scheduleMode: "sequence",
  nextAssignmentId: "wa-22",
  weekOfProgramme: { week: 6, of: 12 },
  next: { workoutId: "w-ub", workoutName: "Upper B", number: 23, of: 48 },
  ...over,
});

const detail = (
  assignments: ProgramAssignmentEntry[],
  over: Partial<ProgramDetail> = {},
): ProgramDetail => ({
  id: "p-lean",
  name: "Lean bulk",
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 4,
  activeClientCount: assignments.length,
  createdAt: null,
  updatedAt: null,
  workouts: [
    {
      id: "pw-4",
      workoutId: "w-lb",
      position: 3,
      name: "Lower B",
      estimatedDurationMinutes: 55,
      exerciseCount: 6,
    },
    {
      id: "pw-1",
      workoutId: "w-ua",
      position: 0,
      name: "Upper A",
      estimatedDurationMinutes: 50,
    },
    {
      id: "pw-3",
      workoutId: "w-ub",
      position: 2,
      name: "Upper B",
      estimatedDurationMinutes: 55,
    },
    {
      id: "pw-2",
      workoutId: "w-la",
      position: 1,
      name: "Lower A",
      estimatedDurationMinutes: null,
    },
  ],
  assignments,
  ...over,
});

describe("clientProgrammes", () => {
  it("lists the client's programme in order with Next, and no dates", () => {
    const [p] = clientProgrammes([detail([assignment()])], "c-sam");
    expect(p).toMatchObject({
      programmeId: "p-lean",
      assignmentId: "pa-1",
      name: "Lean bulk",
      line: "Week 6 of 12 · 4 a week · 4 workouts",
      sequence: true,
      nextWorkoutId: "w-ub",
    });
    // PER-191: each workout carries its exercise count (null from an older API).
    expect(p!.workouts.map((w) => w.exerciseCount)).toEqual([
      null,
      null,
      null,
      6,
    ]);
    expect(p!.workouts.map((w) => [w.name, w.state])).toEqual([
      ["Upper A", "done"],
      ["Lower A", "done"],
      ["Upper B", "next"],
      ["Lower B", "later"],
    ]);
    expect(p!.line).not.toMatch(/Mon|Tue|Wed|Thu|Fri|Sat|Sun|starts|ends/);
  });

  it("skips programmes the client isn't live on, and other clients", () => {
    const other = assignment({ id: "pa-2", clientId: "c-tom" });
    const finished = assignment({ id: "pa-3", status: "completed" });
    expect(
      clientProgrammes(
        [detail([other]), detail([finished], { id: "p-2" })],
        "c-sam",
      ),
    ).toEqual([]);
    expect(clientAssignment(detail([other]), "c-sam")).toBeNull();
  });

  it("a dated (1.2.0) assignment keeps its calendar week and shows no Next", () => {
    const [p] = clientProgrammes(
      [
        detail([
          assignment({
            scheduleMode: "dated",
            next: null,
            nextAssignmentId: null,
            weekOfProgramme: undefined,
          }),
        ]),
      ],
      "c-sam",
    );
    expect(p!.line).toBe("Week 9 of 12 · 4 a week · 4 workouts");
    expect(p!.sequence).toBe(false);
    expect(p!.workouts.every((w) => w.state === null)).toBe(true);
  });

  it("an ongoing programme has no 'of'", () => {
    const a = assignment({
      weekOfProgramme: { week: 3, of: null },
      next: { workoutId: "w-ua", workoutName: "Upper A", number: 9, of: null },
    });
    expect(programmeLine(detail([a], { durationWeeks: null }), a)).toBe(
      "Week 3 · 4 a week · 4 workouts",
    );
  });

  it("every workout done reads so, and marks the round done", () => {
    const a = assignment({ next: null, nextAssignmentId: null });
    expect(programmeLine(detail([a]), a)).toBe(
      "Week 6 of 12 · 4 a week · 4 workouts",
    );
    expect(workoutStates(4, a)).toEqual(["done", "done", "done", "done"]);
  });

  it("works from an older API with no PER-112 fields", () => {
    const a = assignment({
      scheduleMode: undefined,
      weekOfProgramme: undefined,
      next: undefined,
    });
    expect(workoutStates(4, a)).toBeNull();
    expect(programmeLine(detail([a], { workouts: [] }), a)).toBe(
      "Week 9 of 12 · 4 a week · 0 workouts",
    );
  });

  it("Next in a later round lands on its place in the cycle", () => {
    const a = assignment({
      next: { workoutId: "w-la", workoutName: "Lower A", number: 6, of: 48 },
    });
    expect(workoutStates(4, a)).toEqual(["done", "next", "later", "later"]);
  });
});

describe("single workouts and copy", () => {
  const open = (
    over: Partial<CoachClientAssignment>,
  ): CoachClientAssignment => ({
    assignmentId: "wa-1",
    workoutId: "w-core",
    name: "Core finisher",
    estimatedDurationMinutes: 12,
    dueDate: null,
    status: "assigned",
    isProgrammeOccurrence: false,
    occurrenceIndex: null,
    isSwapped: false,
    ...over,
  });

  it("keeps only workouts outside a programme", () => {
    const single = open({});
    const occurrence = open({
      assignmentId: "wa-2",
      isProgrammeOccurrence: true,
      sequenceIndex: 4,
    });
    expect(singleWorkouts([single, occurrence])).toEqual([single]);
  });

  it("reads Any time, or keeps an older due date", () => {
    expect(singleWorkoutMeta(open({}))).toBe("Single workout · Any time");
    expect(singleWorkoutMeta(open({ dueDate: "2026-12-03" }))).toBe(
      "Single workout · due 3 Dec",
    );
    expect(singleWorkoutMeta(open({ dueDate: "soon" }))).toBe(
      "Single workout · due soon",
    );
  });

  it("workoutMeta, workoutStatus and assignedLine (PER-191, C3.1b)", () => {
    const w = {
      key: "k",
      workoutId: "w",
      name: "Upper A",
      estimatedDurationMinutes: 50,
      exerciseCount: 6,
      state: "done" as const,
    };
    expect(workoutMeta(w)).toBe("6 exercises · ~50 min");
    expect(workoutMeta({ ...w, exerciseCount: 1 })).toBe(
      "1 exercise · ~50 min",
    );
    expect(
      workoutMeta({
        ...w,
        exerciseCount: null,
        estimatedDurationMinutes: null,
      }),
    ).toBe("");
    expect(workoutStatus(w)).toEqual({ text: "Done", tone: "done" });
    expect(workoutStatus(w, new Set(["w"]))).toEqual({
      text: "Done · record",
      tone: "record",
    });
    expect(workoutStatus({ ...w, state: "next" }, new Set(["w"]))).toEqual({
      text: "Next",
      tone: "next",
    });
    expect(workoutStatus({ ...w, state: "later" })).toBeNull();
    expect(workoutStatus({ ...w, state: null })).toBeNull();
    expect(
      recordWorkoutIds([
        { workoutId: "w-a", record: true },
        { workoutId: "w-b", record: false },
        { workoutId: null, record: true },
        { record: true },
      ]),
    ).toEqual(new Set(["w-a"]));
    expect(assignedLine(2, 1)).toBe("Assigned · 2 programmes, 1 workout");
    expect(assignedLine(1, 0)).toBe("Assigned · 1 programme, 0 workouts");
  });
});
