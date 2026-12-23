import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import type { ApiError, Result } from "@/shared/errors";
import type { ProgramDetail, ProgramSummary } from "@/domain/models/program";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useCoachClientPlans } from "@/ui/hooks/useCoachClientPlans";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

/** PER-190: the client's programmes for the Overview's "2 plans". */

const summary = (id: string, clients: number): ProgramSummary => ({
  id,
  name: id,
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 0,
  activeClientCount: clients,
  createdAt: null,
  updatedAt: null,
});

function detail(id: string, name: string, clientId: string): ProgramDetail {
  return {
    ...summary(id, 1),
    name,
    workouts: [],
    assignments: [
      {
        id: `pa-${id}`,
        clientId,
        clientName: "Sam Patel",
        clientInitials: "SP",
        avatarUrl: null,
        startDate: "2026-11-01",
        endDate: null,
        status: "started",
        currentWeek: 2,
      },
    ],
  };
}

const NOT_FOUND: Result<ProgramDetail, ApiError> = {
  ok: false,
  error: { kind: "api", code: "not_found", message: "x", status: 404 },
};

function setup() {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "coach-1",
    email: "c@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  api.programs = [
    summary("p-bulk", 2),
    summary("p-mob", 1),
    summary("p-other", 1),
    summary("p-gone", 1),
    summary("p-draft", 0),
  ];
  const details: Record<string, Result<ProgramDetail, ApiError>> = {
    "p-bulk": { ok: true, value: detail("p-bulk", "Lean bulk", "c-sam") },
    "p-mob": { ok: true, value: detail("p-mob", "Mobility", "c-sam") },
    // Someone else's programme.
    "p-other": { ok: true, value: detail("p-other", "Cut", "c-tom") },
  };
  const getProgram = jest
    .spyOn(api, "getProgram")
    .mockImplementation(async (id: string) => details[id] ?? NOT_FOUND);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return { details, getProgram, wrapper };
}

describe("useCoachClientPlans", () => {
  it("the client's programmes only, skipping drafts and deleted ones", async () => {
    const { getProgram, wrapper } = setup();
    const { result } = renderHook(() => useCoachClientPlans("c-sam", 0), {
      wrapper,
    });
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current!.map((p) => p.name)).toEqual([
      "Lean bulk",
      "Mobility",
    ]);
    expect(getProgram.mock.calls.map((c) => c[0])).not.toContain("p-draft");
  });

  it("a failed re-read keeps what's shown; a refresh reads again", async () => {
    const { details, getProgram, wrapper } = setup();
    const { result, rerender } = renderHook(
      ({ key }: { key: number }) => useCoachClientPlans("c-sam", key),
      { wrapper, initialProps: { key: 0 } },
    );
    await waitFor(() => expect(result.current).toHaveLength(2));
    details["p-mob"] = {
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    };
    const before = getProgram.mock.calls.length;
    rerender({ key: 1 });
    await waitFor(() =>
      expect(getProgram.mock.calls.length).toBeGreaterThan(before),
    );
    expect(result.current).toHaveLength(2);
  });

  it("an older read that lands late is dropped", async () => {
    const { details, getProgram, wrapper } = setup();
    const slow: ((v: Result<ProgramDetail, ApiError>) => void)[] = [];
    getProgram.mockImplementation(async (id: string) =>
      id === "p-mob" && slow.length === 0
        ? new Promise((resolve) => slow.push(resolve))
        : (details[id] ?? NOT_FOUND),
    );
    const { result, rerender } = renderHook(
      ({ key }: { key: number }) => useCoachClientPlans("c-sam", key),
      { wrapper, initialProps: { key: 0 } },
    );
    await waitFor(() => expect(slow).toHaveLength(1));
    details["p-mob"] = NOT_FOUND;
    rerender({ key: 1 });
    await waitFor(() => expect(result.current).toHaveLength(1));
    slow[0]!({ ok: true, value: detail("p-mob", "Mobility", "c-sam") });
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current!.map((p) => p.name)).toEqual(["Lean bulk"]);
  });

  it("no client: nothing is read", async () => {
    const { getProgram, wrapper } = setup();
    const { result } = renderHook(() => useCoachClientPlans("", 0), {
      wrapper,
    });
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(result.current).toBeNull();
    expect(getProgram).not.toHaveBeenCalled();
  });
});
