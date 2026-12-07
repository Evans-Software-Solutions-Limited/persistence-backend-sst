import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { ProgramDetail } from "@/domain/models/program";
import { fail } from "@/shared/errors/result";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  programmeWorkoutOptions,
  useClientProgrammeWorkouts,
} from "@/ui/hooks/useClientProgrammeWorkouts";

/** PER-195 (C4c "Upper B · from Lean bulk"). */

const live: ActiveProgramme = {
  assignmentId: "a1",
  programId: "p1",
  name: "Lean bulk",
  week: 6,
  totalWeeks: 12,
  endDate: null,
  startDate: "2026-09-21",
};

const detail = {
  id: "p1",
  name: "Lean bulk",
  workouts: [
    { id: "e2", workoutId: "w-up", position: 1, name: "Upper B" },
    { id: "e1", workoutId: "w-lo", position: 0, name: "Lower A" },
    { id: "e3", workoutId: "w-up", position: 2, name: "Upper B" },
  ],
  assignments: [
    { id: "a0", clientId: "c-other", next: null },
    {
      id: "a1",
      clientId: "c-sam",
      next: { workoutId: "w-up", workoutName: "Upper B", number: 2, of: 48 },
    },
  ],
} as unknown as ProgramDetail;

describe("programmeWorkoutOptions", () => {
  it("lists each workout once, in programme order, with the client's Next", () => {
    expect(programmeWorkoutOptions(live, detail, "c-sam")).toEqual({
      options: [
        { id: "w-lo", name: "Lower A", from: "Lean bulk" },
        { id: "w-up", name: "Upper B", from: "Lean bulk" },
      ],
      nextWorkoutId: "w-up",
    });
  });

  it("has no Next for a client not on it, done, or pointing outside it", () => {
    expect(programmeWorkoutOptions(live, detail, "c-other").nextWorkoutId).toBe(
      null,
    );
    expect(programmeWorkoutOptions(live, detail, "c-new").nextWorkoutId).toBe(
      null,
    );
    const stray = {
      ...detail,
      assignments: [
        {
          id: "a1",
          clientId: "c-sam",
          next: { workoutId: "w-gone", workoutName: "x", number: 1, of: 2 },
        },
      ],
    } as unknown as ProgramDetail;
    expect(programmeWorkoutOptions(live, stray, "c-sam").nextWorkoutId).toBe(
      null,
    );
  });
});

function setUp() {
  const api = new InMemoryApiAdapter();
  const adapters = { api } as unknown as Adapters;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return { api, wrapper };
}

const settle = () => act(async () => {});

describe("useClientProgrammeWorkouts", () => {
  it("reads the client's live programme and its workouts", async () => {
    const { api, wrapper } = setUp();
    api.clientActiveProgrammes["c-sam"] = live;
    api.programDetail = detail;
    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => useClientProgrammeWorkouts(id),
      { wrapper, initialProps: { id: "c-sam" as string | null } },
    );
    expect(result.current.options).toEqual([]);
    await settle();
    expect(result.current.options.map((o) => o.name)).toEqual([
      "Lower A",
      "Upper B",
    ]);
    expect(api.getProgramCalls).toEqual(["p1"]);
    // Another client with no programme: nothing, not the last client's.
    rerender({ id: "c-tom" });
    expect(result.current.options).toEqual([]);
    await settle();
    expect(result.current).toEqual({ options: [], nextWorkoutId: null });
    // No client: no read.
    rerender({ id: null });
    await settle();
    expect(api.getClientActiveProgrammeCalls).toEqual(["c-sam", "c-tom"]);
  });

  it("offers nothing when a read fails or the programme isn't the coach's", async () => {
    const { api, wrapper } = setUp();
    api.getClientActiveProgramme = async () =>
      fail({ kind: "api", code: "server", message: "x" });
    const a = renderHook(() => useClientProgrammeWorkouts("c-sam"), {
      wrapper,
    });
    await settle();
    expect(a.result.current.options).toEqual([]);

    const b = setUp();
    b.api.clientActiveProgrammes["c-sam"] = live;
    b.api.programDetail = null; // another coach's programme → 404
    const r = renderHook(() => useClientProgrammeWorkouts("c-sam"), {
      wrapper: b.wrapper,
    });
    await settle();
    expect(r.result.current.options).toEqual([]);
    expect(b.api.getProgramCalls).toEqual(["p1"]);
  });

  it("drops an answer that lands after it unmounts", async () => {
    const { api, wrapper } = setUp();
    api.clientActiveProgrammes["c-sam"] = live;
    api.programDetail = detail;
    const r = renderHook(() => useClientProgrammeWorkouts("c-sam"), {
      wrapper,
    });
    r.unmount();
    await settle();
    expect(api.getClientActiveProgrammeCalls).toEqual(["c-sam"]);
  });
});
