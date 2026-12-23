import type { AthleteFormRequest } from "@/domain/models/athleteForms";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import type { MyCoach } from "@/domain/models/myCoaching";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  homeCoachSections,
  homeSessionDetail,
  homeWorkFromCoach,
  isFromCoach,
} from "../homeCoach.service";

// Wednesday 16 December 2026, 09:00 local.
const now = new Date(2026, 11, 16, 9);
const at = (day: number, h = 17, m = 30) =>
  new Date(2026, 11, day, h, m).toISOString();

const coach = (trainerId: string, name: string) =>
  ({ relationshipId: `rel-${trainerId}`, trainerId, name }) as MyCoach;
const jordan = coach("jordan", "Jordan Reed");

const form = (
  id: string,
  over: Partial<AthleteFormRequest> = {},
): AthleteFormRequest => ({
  id,
  formId: `f-${id}`,
  title: "Weekly check-in",
  description: null,
  coach: { id: "jordan", name: "Jordan Reed" },
  trigger: "weekly",
  periodKey: "p",
  sentAt: at(14),
  dueAt: at(16, 20),
  closesAt: null,
  status: "pending",
  late: false,
  version: {
    id: "v",
    version: 1,
    questions: Array.from({ length: 6 }, (_, i) => ({
      id: `q${i}`,
      type: "short_text",
      prompt: "?",
      required: false,
    })) as AthleteFormRequest["version"]["questions"],
  },
  ...over,
});

const session = (
  id: string,
  over: Partial<MyCoachSession> = {},
): MyCoachSession => ({
  id,
  kind: "in_person",
  startsAt: at(16),
  endsAt: at(16, 18),
  durationMin: 30,
  location: null,
  videoUrl: null,
  workout: { id: "w", name: "Lower Body B" },
  seriesId: null,
  reminderMinutes: null,
  cancelledAt: null,
  revision: 1,
  updatedAt: at(14),
  status: "invited",
  coach: { id: "jordan", name: "Jordan Reed", avatarUrl: null },
  ...over,
});

const next = { workoutId: "w", name: "Lower Body B" } as TodaysTrainingItem;
const build = (over: Partial<Parameters<typeof homeCoachSections>[0]>) =>
  homeCoachSections({
    coaches: [jordan],
    requests: [],
    locals: [],
    sessions: [],
    plans: [],
    now,
    ...over,
  });

describe("homeCoachSections", () => {
  it("lists today's form and session under the coach's first name (H1)", () => {
    const [section] = build({
      requests: [form("a")],
      sessions: [session("s")],
    });
    expect(section).toMatchObject({
      relationshipId: "rel-jordan",
      title: "From Jordan",
      due: "2 due today",
    });
    expect(section!.items).toEqual([
      expect.objectContaining({
        kind: "form",
        title: "Weekly check-in",
        detail: "Due today · 6 questions",
        late: false,
      }),
      expect.objectContaining({
        kind: "session",
        title: "Session today · 17:30",
        detail: "In person · Lower Body B",
        answer: "invited",
        canAnswer: true,
      }),
    ]);
  });

  it("lists a form due later without counting it as today's", () => {
    const [section] = build({ requests: [form("a", { dueAt: at(18) })] });
    expect(section!.items).toHaveLength(1);
    expect(section!.due).toBeNull();
  });

  it("leaves out other days' and finished sessions", () => {
    const [section] = build({
      sessions: [
        session("tomorrow", { startsAt: at(17), endsAt: at(17, 18) }),
        session("over", { startsAt: at(16, 7), endsAt: at(16, 8) }),
      ],
    });
    expect(section!.items).toEqual([]);
  });

  it("doesn't count a declined or cancelled session as due", () => {
    const [section] = build({
      sessions: [
        session("no", { status: "declined" }),
        session("off", { cancelledAt: at(15) }),
      ],
    });
    expect(section!.due).toBeNull();
  });

  it("names the plan's Next when nothing is due (H3)", () => {
    const [section] = build({
      plans: [{ trainerId: "jordan", programmeName: "Block", order: [next] }],
    });
    expect(section).toMatchObject({
      items: [],
      due: null,
      next: "Next in your plan: Lower Body B",
    });
    expect(build({})[0]!.next).toBeNull();
  });

  it("keeps each coach's things in their own section", () => {
    const sections = build({
      coaches: [jordan, coach("sam", "Sam Lee")],
      requests: [form("a")],
      sessions: [
        session("s", {
          coach: { id: "sam", name: "Sam Lee", avatarUrl: null },
        }),
      ],
      plans: [{ trainerId: "sam", programmeName: "Block", order: [next] }],
    });
    expect(
      sections.map((s) => [s.title, s.items.map((i) => i.kind), s.next]),
    ).toEqual([
      ["From Jordan", ["form"], null],
      ["From Sam", ["session"], "Next in your plan: Lower Body B"],
    ]);
  });
});

describe("homeSessionDetail", () => {
  it("adds the place, and the length when no workout is set", () => {
    expect(
      homeSessionDetail(session("s", { location: "Studio A", workout: null })),
    ).toBe("In person · Studio A · 30 min");
  });
});

describe("isFromCoach", () => {
  it("goes by id, and by name only for payloads without one", () => {
    expect(
      isFromCoach({ assignedById: "jordan", assignedByName: null }, jordan),
    ).toBe(true);
    expect(
      isFromCoach(
        { assignedById: "sam", assignedByName: "Jordan Reed" },
        jordan,
      ),
    ).toBe(false);
    expect(isFromCoach({ assignedByName: "Jordan Reed" }, jordan)).toBe(true);
    expect(isFromCoach({ assignedByName: null }, jordan)).toBe(false);
  });
});

describe("homeWorkFromCoach", () => {
  const programme = (over: Partial<ActiveProgramme>): ActiveProgramme => ({
    assignmentId: "pa-1",
    programId: "p-1",
    name: "Strength block",
    week: 1,
    totalWeeks: 8,
    endDate: null,
    startDate: "2026-11-01",
    ...over,
  });
  const named = (assignmentId: string, assignedByName: string | null) => ({
    assignmentId,
    workoutId: `w-${assignmentId}`,
    name: "Upper A",
    estimatedDurationMinutes: null,
    dueDate: null,
    assignedByType: null,
    assignedByName,
  });

  it("is empty without a Home read", () => {
    expect(homeWorkFromCoach(null, jordan, [])).toEqual({
      programme: null,
      rows: [],
    });
  });

  it("goes by name on an older read, unless another coach shares it", () => {
    const home = {
      activeProgramme: programme({ assignedByName: "Jordan Reed" }),
      todaysTraining: [named("a", "Jordan Reed"), named("b", null)],
    };
    const own = homeWorkFromCoach(home, jordan, [{ name: "Sam Patel" }]);
    expect(own.programme).toBe(home.activeProgramme);
    expect(own.rows.map((r) => r.assignmentId)).toEqual(["a"]);
    expect(homeWorkFromCoach(home, jordan, [{ name: "Jordan Reed" }])).toEqual({
      programme: null,
      rows: [],
    });
  });

  it.each([
    ["have no name", null, "Your coach"],
    ["share a name", "Jordan Reed", "Jordan Reed"],
  ])(
    "gives each workout to who set it when two coaches %s",
    (_, setBy, name) => {
      const home = {
        activeProgramme: programme({
          scheduleMode: "dated",
          nextAssignmentId: null,
          assignedById: "jordan",
          assignedByName: setBy,
        }),
        todaysTraining: [
          { ...named("a", setBy), assignedById: "jordan" },
          { ...named("b", setBy), assignedById: "other" },
          // Set by the athlete themselves.
          { ...named("c", setBy), assignedById: "athlete" },
        ],
      };
      const work = (trainerId: string) =>
        homeWorkFromCoach(home, { trainerId, name }, [{ name }]);
      expect(work("jordan").programme).toBe(home.activeProgramme);
      expect(work("jordan").rows.map((r) => r.assignmentId)).toEqual(["a"]);
      expect(work("other").programme).toBeNull();
      expect(work("other").rows.map((r) => r.assignmentId)).toEqual(["b"]);
    },
  );

  it("goes by a workout's own id over its name or the programme's Next", () => {
    const home = {
      activeProgramme: programme({
        assignedById: "jordan",
        assignedByName: "Jordan Reed",
        nextAssignmentId: "a",
      }),
      todaysTraining: [
        { ...named("a", "Jordan Reed"), assignedById: "someone-else" },
        { ...named("b", "Old Name"), assignedById: "jordan" },
      ],
    };
    const work = homeWorkFromCoach(home, jordan, []);
    expect(work.rows.map((r) => r.assignmentId)).toEqual(["b"]);
  });

  it.each([
    ["has no name", null, "Your coach", []],
    ["shares a name", "Jordan Reed", "Jordan Reed", [{ name: "Jordan Reed" }]],
  ])(
    "leaves out an older read's dated workouts when the coach %s",
    (_, setBy, name, others) => {
      const home = {
        activeProgramme: programme({
          scheduleMode: "dated",
          nextAssignmentId: null,
          assignedById: "jordan",
          assignedByName: setBy,
        }),
        todaysTraining: [{ ...named("a", setBy), dueDate: "2026-12-16" }],
      };
      // Nothing on an older row says which coach it came from.
      const work = homeWorkFromCoach(home, { ...jordan, name }, others);
      expect(work.programme).toBe(home.activeProgramme);
      expect(work.rows).toEqual([]);
    },
  );

  it("gives Next to whoever set the programme, whatever the names say", () => {
    const home = {
      activeProgramme: programme({
        assignedById: "someone-else",
        assignedByName: "Jordan Reed",
        nextAssignmentId: "a",
      }),
      todaysTraining: [named("a", "Jordan Reed"), named("b", "Jordan Reed")],
    };
    const work = homeWorkFromCoach(home, jordan, []);
    expect(work.programme).toBeNull();
    expect(work.rows.map((r) => r.assignmentId)).toEqual(["b"]);
  });
});
