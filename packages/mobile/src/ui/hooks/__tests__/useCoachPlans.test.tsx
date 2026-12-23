import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { ClientTrainerRelationship } from "@/domain/models/clientRelationship";
import type { MyCoach } from "@/domain/models/myCoaching";
import type {
  ActiveProgramme,
  HomePayload,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import { session } from "@/domain/services/__tests__/youFixtures";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "../useAdapters";
import { useCoachPlans } from "../useCoachPlans";

const COACHES = [{ trainerId: "t1", name: "Jordan Reid" }] as MyCoach[];
const BLOCK = {
  name: "Strength block",
  assignedById: "t1",
  scheduleMode: "sequence",
  nextAssignmentId: "a1",
} as ActiveProgramme;
const row = (id: string, over: Partial<TodaysTrainingItem> = {}) =>
  ({
    assignmentId: id,
    workoutId: `w-${id}`,
    name: id,
    dueDate: null,
    assignedByName: "Jordan Reid",
    ...over,
  }) as TodaysTrainingItem;

async function plansOf(input: {
  user: string;
  relationship?: {
    programme: ActiveProgramme | null;
    rows: TodaysTrainingItem[];
  };
  home?: Partial<HomePayload>;
  enabled?: boolean;
  /** A workout finished on this phone and not uploaded yet. */
  finishedWorkoutId?: string;
}) {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "t",
    refreshToken: "r",
    // Relationship reads are remembered per account.
    userId: input.user,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  if (input.relationship) {
    api.clientRelationships = [
      {
        relationshipId: "r1",
        status: "active",
        trainerId: "t1",
        assignment: {
          activeProgramme: input.relationship.programme,
          upcomingWorkouts: input.relationship.rows,
        },
      } as unknown as ClientTrainerRelationship,
    ];
  } else {
    api.shouldFail = true;
  }
  const getRelationships = jest.spyOn(api, "getClientRelationships");
  const storage = new InMemoryStorageAdapter();
  if (input.finishedWorkoutId) {
    storage.saveTrainingLogEntry(input.user, {
      ...session("local-1", new Date().toISOString(), {}),
      workoutId: input.finishedWorkoutId,
    });
  }
  const adapters = {
    api,
    auth,
    storage,
  } as unknown as Adapters;
  const home = (input.home ?? null) as HomePayload | null;
  const { result } = renderHook(
    () =>
      useCoachPlans({
        userId: input.user,
        coaches: COACHES,
        enabled: input.enabled ?? true,
        home,
      }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
      ),
    },
  );
  await act(async () => {});
  return { result, getRelationships };
}

const HOME = { activeProgramme: BLOCK, todaysTraining: [row("a1")] };

describe("useCoachPlans", () => {
  it("reads the coach's programme in order, and again on refresh", async () => {
    const { result, getRelationships } = await plansOf({
      user: "u-order",
      relationship: {
        programme: BLOCK,
        rows: [
          row("a2", { sequenceIndex: 1 }),
          row("a1", { sequenceIndex: 0 }),
        ],
      },
    });
    const [plan] = result.current.plans;
    expect(plan?.programmeName).toBe("Strength block");
    expect(plan?.order.map((r) => r.name)).toEqual(["a1", "a2"]);
    const reads = getRelationships.mock.calls.length;
    await act(async () => result.current.refresh());
    expect(getRelationships.mock.calls.length).toBe(reads + 1);
  });

  it("a workout just finished on the phone makes way for the one after it", async () => {
    const { result } = await plansOf({
      user: "u-finished",
      relationship: {
        programme: BLOCK,
        rows: [
          row("a1", { sequenceIndex: 0 }),
          row("a2", { sequenceIndex: 1 }),
        ],
      },
      finishedWorkoutId: "w-a1",
    });
    expect(result.current.plans[0]?.order.map((r) => r.name)).toEqual(["a2"]);
  });

  it("the coach's own read wins: no programme there, none from the cached Home", async () => {
    const { result } = await plansOf({
      user: "u-none",
      relationship: { programme: null, rows: [] },
      home: HOME,
    });
    expect(result.current.plans).toEqual([]);
  });

  it("a dated programme has its dated workouts, not single ones", async () => {
    const { result } = await plansOf({
      user: "u-dated",
      relationship: {
        programme: { ...BLOCK, scheduleMode: "dated" },
        rows: [row("mon", { dueDate: "2026-12-21" }), row("single")],
      },
    });
    expect(result.current.plans[0]?.order.map((r) => r.name)).toEqual(["mon"]);
  });

  it("without that read, the cached Home stands in", async () => {
    const { result } = await plansOf({
      user: "u-offline",
      home: {
        ...HOME,
        todaysTraining: [row("a1", { sequenceIndex: 0 })],
      } as Partial<HomePayload>,
    });
    expect(result.current.plans[0]?.programmeName).toBe("Strength block");
    expect(result.current.plans[0]?.order.map((r) => r.name)).toEqual(["a1"]);
  });

  it("reads nothing while it's off", async () => {
    const { result, getRelationships } = await plansOf({
      user: "u-off",
      relationship: { programme: BLOCK, rows: [] },
      enabled: false,
    });
    await act(async () => result.current.refresh());
    expect(result.current.plans).toEqual([]);
    expect(getRelationships).not.toHaveBeenCalled();
  });
});
