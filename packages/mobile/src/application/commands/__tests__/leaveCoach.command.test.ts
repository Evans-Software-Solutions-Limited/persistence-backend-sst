import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type {
  AthleteFormHistory,
  AthleteFormRequest,
  LocalFormState,
} from "@/domain/models/athleteForms";
import type { ChatThread } from "@/domain/models/chat";
import type { MyCoachSession } from "@/domain/models/coachCalendar";
import type { AthleteResource } from "@/domain/models/coachResources";
import type { MyCoach } from "@/domain/models/myCoaching";
import {
  emptyPlansCache,
  type PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import type { HomePayload } from "@/domain/models/progress";
import type { Workout } from "@/domain/models/workout";
import { forgetCoachCommand, isGoneCoachWrite } from "../leaveCoach.command";
import { processSyncQueue } from "../sync.command";

const U = "athlete-1";
const LEFT = { relationshipId: "rel-e", trainerId: "t-e" };
const by = (id: string) => ({ id, name: id, avatarUrl: null });

let storage: InMemoryStorageAdapter;

const queue = (entityType: string, entityId: string, endpoint = "/x") => {
  storage.enqueueMutation({
    entityType,
    entityId,
    operation: "update",
    payload: {},
    endpoint,
    method: "POST",
  });
};
const queued = () =>
  storage
    .getUncompletedMutations()
    .map((e) => `${e.entityType}|${e.entityId}`)
    .sort();

/** One of everything from Ellie (`t-e`) and from Marcus (`t-m`). */
function seedBoth() {
  const coach = (id: string) =>
    ({
      relationshipId: `rel-${id}`,
      trainerId: `t-${id}`,
      name: `Coach ${id}`,
    }) as MyCoach;
  storage.cacheMyCoaches(U, { coaches: [coach("e"), coach("m")], asOf: "a" });
  storage.cacheHome(U, {
    activeProgramme: {
      name: "Lean bulk",
      assignedById: "t-e",
      assignedByName: "Coach e",
    },
    todaysTraining: [
      { assignmentId: "1", assignedByName: "Coach e" },
      { assignmentId: "2", assignedByName: "Coach m" },
      { assignmentId: "3", assignedByName: null },
    ],
    habits: [{ id: "h" }],
  } as unknown as HomePayload);
  storage.cacheWorkoutsList(
    U,
    "assigned",
    [
      { id: "we", createdBy: "t-e" },
      { id: "wm", createdBy: "t-m" },
    ] as Workout[],
    null,
  );
  storage.cacheMyCoachSessions(U, {
    sessions: [
      { id: "se", coach: by("t-e") },
      { id: "sm", coach: by("t-m") },
    ] as MyCoachSession[],
    from: "a",
    to: "b",
    asOf: "a",
  });
  storage.cacheFormRequests(U, {
    requests: [
      { id: "fe", coach: by("t-e") },
      { id: "fm", coach: by("t-m") },
    ] as unknown as AthleteFormRequest[],
    asOf: "a",
  });
  storage.cacheFormHistory(U, {
    items: [
      { requestId: "he", coach: by("t-e") },
      { requestId: "hm", coach: by("t-m") },
    ],
    paused: [
      { formId: "pe", coach: by("t-e") },
      { formId: "pm", coach: by("t-m") },
    ],
    nextCursor: null,
    asOf: "a",
  } as unknown as AthleteFormHistory);
  for (const k of ["e", "m"]) {
    storage.saveLocalFormState(U, {
      requestId: `f${k}`,
      coachId: `t-${k}`,
      updatedAt: "a",
    } as LocalFormState);
  }
  storage.cacheMyResources(U, [
    { assignmentId: "re", coach: by("t-e") },
    { assignmentId: "rm", coach: by("t-m") },
  ] as AthleteResource[]);
  storage.cacheNutritionPlans(U, {
    ...emptyPlansCache(),
    mine: [{ id: "mine" }] as never,
    fromCoaches: [
      { plan: { id: "pe" }, coach: by("t-e") },
      { plan: { id: "pm" }, coach: by("t-m") },
    ] as PlanFromCoach[],
  });
  const ref = (nutritionPlanId: string | null) => ({
    nutritionPlanId,
    mealPlanId: nutritionPlanId ? null : "day",
    addedAt: "a",
  });
  storage.cachePlansShopping(U, {
    list: {
      aisles: [],
      totalItems: 0,
      plans: [ref("pe"), ref("pm"), ref(null)],
      asOf: "a",
    },
    ticked: ["milk"],
  });
  storage.cacheChatThreads(
    U,
    ["e", "m"].map(
      (k) =>
        ({
          relationshipId: `rel-${k}`,
          channelId: `coach-rel-${k}`,
          otherParty: by(`t-${k}`),
          unread: 2,
        }) as ChatThread,
    ),
  );
  for (const k of ["e", "m"]) {
    storage.saveChatOutboxItem(U, {
      id: `msg-${k}`,
      channelId: `coach-rel-${k}`,
    } as never);
    queue("my_coach_session_answer", `${U}:s${k}`);
    queue("form_response", `${U}:f${k}`);
    queue("form_dismissal", `${U}:f${k}`);
    queue("my_resource_opened", `${U}:r${k}`);
    queue("nutrition_plan_assignment", `p${k}`);
    queue("shopping_list_plan", `p${k}`);
  }
  queue("nutrition_plan", "mine");
}

beforeEach(async () => {
  storage = new InMemoryStorageAdapter();
  await storage.initialize();
});

describe("forgetCoachCommand", () => {
  it("drops everything from that coach and leaves the other coach's alone", () => {
    seedBoth();
    forgetCoachCommand(storage, U, LEFT);

    expect(
      storage.getCachedMyCoaches(U)!.coaches.map((c) => c.trainerId),
    ).toEqual(["t-m"]);
    const home = storage.getCachedHome(U)!;
    expect(home.activeProgramme).toBeNull();
    expect(home.todaysTraining.map((r) => r.assignmentId)).toEqual(["2", "3"]);
    // Habits they set stay.
    expect(home.habits).toHaveLength(1);
    expect(
      storage.getCachedWorkoutsList(U, "assigned")!.workouts.map((w) => w.id),
    ).toEqual(["wm"]);
    expect(
      storage.getCachedMyCoachSessions(U)!.sessions.map((s) => s.id),
    ).toEqual(["sm"]);
    expect(storage.getCachedFormRequests(U)!.requests.map((r) => r.id)).toEqual(
      ["fm"],
    );
    const history = storage.getCachedFormHistory(U)!;
    expect(history.items.map((i) => i.requestId)).toEqual(["hm"]);
    expect(history.paused.map((i) => i.formId)).toEqual(["pm"]);
    expect(storage.getLocalFormStates(U).map((l) => l.requestId)).toEqual([
      "fm",
    ]);
    expect(storage.getCachedMyResources(U)!.map((r) => r.assignmentId)).toEqual(
      ["rm"],
    );
    const plans = storage.getCachedNutritionPlans(U)!;
    expect(plans.fromCoaches.map((p) => p.plan.id)).toEqual(["pm"]);
    expect(plans.mine).toHaveLength(1);
    const shopping = storage.getCachedPlansShopping(U)!;
    expect(shopping.list!.plans.map((p) => p.nutritionPlanId)).toEqual([
      "pm",
      null,
    ]);
    expect(shopping.ticked).toEqual(["milk"]);
    expect(storage.getCachedChatThreads(U).map((t) => t.channelId)).toEqual([
      "coach-rel-m",
    ]);
    expect(storage.getChatOutbox(U).map((o) => o.id)).toEqual(["msg-m"]);
  });

  it("discards that coach's queued writes only", () => {
    seedBoth();
    forgetCoachCommand(storage, U, LEFT);
    expect(queued()).toEqual([
      `form_dismissal|${U}:fm`,
      `form_response|${U}:fm`,
      `my_coach_session_answer|${U}:sm`,
      `my_resource_opened|${U}:rm`,
      "nutrition_plan_assignment|pm",
      "nutrition_plan|mine",
      "shopping_list_plan|pm",
    ]);
  });

  it("leaves a write already on its way to finish", () => {
    seedBoth();
    const entry = storage
      .getUncompletedMutations()
      .find((e) => e.entityId === `${U}:se`)!;
    storage.markMutationInFlight(entry.id);
    forgetCoachCommand(storage, U, LEFT);
    expect(storage.getMutationById(entry.id)?.status).toBe("in_flight");
  });

  it("leaves the athlete's own programme in place", () => {
    seedBoth();
    const own = {
      ...storage.getCachedHome(U)!,
      activeProgramme: { name: "Mine", assignedById: U },
      todaysTraining: [],
    } as unknown as HomePayload;
    storage.cacheHome(U, own);
    forgetCoachCommand(storage, U, LEFT);
    expect(storage.getCachedHome(U)!.activeProgramme!.name).toBe("Mine");
  });

  it("does nothing when nothing is cached", () => {
    forgetCoachCommand(storage, U, LEFT);
    expect(storage.getCachedMyCoaches(U)).toBeNull();
    expect(storage.getCachedHome(U)).toBeNull();
    expect(storage.getCachedNutritionPlans(U)).toBeNull();
  });

  it("copes with plans but no shopping list", () => {
    storage.cacheNutritionPlans(U, emptyPlansCache());
    forgetCoachCommand(storage, U, LEFT);
    expect(storage.getCachedPlansShopping(U)).toBeNull();
  });
});

describe("a write that reaches the server after coaching ended", () => {
  it("is settled by its 404, with nothing left to retry or show", async () => {
    queue("my_resource_opened", `${U}:re`, "/users/me/resources/re/opened");
    queue("nutrition_plan_assignment", "pe", "/plans/pe/assignment");
    queue("shopping_list_plan", "pe", "/shopping-list/plans");
    const fetchMock = jest.fn(async () => ({
      ok: false,
      status: 404,
      text: async () => JSON.stringify({ error: "not_found" }),
      json: async () => ({ error: "not_found" }),
    }));
    const before = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      await processSyncQueue(
        storage,
        new InMemoryAuthAdapter(),
        "https://api.test",
      );
    } finally {
      globalThis.fetch = before;
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(queued()).toEqual([]);
  });

  it("only a 404, and only for what a coach gives", () => {
    queue("my_resource_opened", `${U}:re`);
    queue("nutrition_plan", "mine");
    const [opened, mine] = storage.getUncompletedMutations();
    expect(isGoneCoachWrite(opened!, 404)).toBe(true);
    expect(isGoneCoachWrite(opened!, 500)).toBe(false);
    expect(isGoneCoachWrite(mine!, 404)).toBe(false);
  });
});
