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
  recordSlots,
  roundStart,
  singleWorkoutMeta,
  singleWorkouts,
  workoutMeta,
  workoutStates,
  slotKey,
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
    // PER-191: Next is workout 23 (index 22), so this round is 20..23.
    expect(p!.workouts.map((w) => w.slot)).toEqual([
      "pa-1:20",
      "pa-1:21",
      "pa-1:22",
      "pa-1:23",
    ]);
  });

  it("PER-191: the round's slots, for Next's round or a finished programme's last", () => {
    const d = detail([]);
    expect(roundStart(d, 4, assignment())).toBe(20);
    // Next is the first of a round: that round starts at Next.
    expect(
      roundStart(
        d,
        4,
        assignment({
          next: {
            workoutId: "w-ua",
            workoutName: "Upper A",
            number: 5,
            of: 48,
          },
        }),
      ),
    ).toBe(4);
    // Every workout done: 12 weeks × 4 = 48, the last round is 44..47.
    expect(roundStart(d, 4, assignment({ next: null }))).toBe(44);
    // A 3-workout cycle on 4 a week: 48 workouts, last round starts at 45.
    expect(roundStart(d, 3, assignment({ next: null }))).toBe(45);
    // No round to name: ongoing and all done, nothing to do, dated, empty.
    expect(
      roundStart(
        detail([], { durationWeeks: null }),
        4,
        assignment({ next: null }),
      ),
    ).toBeNull();
    expect(
      roundStart(
        detail([], { durationWeeks: 0 }),
        4,
        assignment({ next: null }),
      ),
    ).toBeNull();
    expect(roundStart(d, 4, assignment({ scheduleMode: "dated" }))).toBeNull();
    expect(roundStart(d, 0, assignment())).toBeNull();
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
    expect(p!.workouts.every((w) => w.slot === null)).toBe(true);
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
      slot: slotKey("pa-1", 20),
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
    expect(workoutStatus(w, new Set(["pa-1:20"]))).toEqual({
      text: "Done · record",
      tone: "record",
    });
    // A record in the previous round's slot (same workout) is not this one.
    expect(workoutStatus(w, new Set(["pa-1:16"]))).toEqual({
      text: "Done",
      tone: "done",
    });
    // Nor is the same slot number on another assignment.
    expect(workoutStatus(w, new Set(["pa-2:20"]))).toEqual({
      text: "Done",
      tone: "done",
    });
    expect(workoutStatus({ ...w, slot: null }, new Set(["pa-1:20"]))).toEqual({
      text: "Done",
      tone: "done",
    });
    expect(
      workoutStatus({ ...w, state: "next" }, new Set(["pa-1:20"])),
    ).toEqual({
      text: "Next",
      tone: "next",
    });
    expect(workoutStatus({ ...w, state: "later" })).toBeNull();
    expect(workoutStatus({ ...w, state: null })).toBeNull();
    expect(
      recordSlots([
        {
          programmeSlot: { assignmentId: "pa-1", sequenceIndex: 20 },
          record: true,
        },
        {
          programmeSlot: { assignmentId: "pa-1", sequenceIndex: 21 },
          record: false,
        },
        { programmeSlot: null, record: true },
        { record: true },
      ]),
    ).toEqual(new Set(["pa-1:20"]));
    expect(assignedLine(2, 1)).toBe("Assigned · 2 programmes, 1 workout");
    expect(assignedLine(1, 0)).toBe("Assigned · 1 programme, 0 workouts");
  });
});
