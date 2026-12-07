import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import * as sync from "@/application/commands/sync.command";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useProgramAssignActions } from "@/ui/hooks/useProgramAssignActions";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

function setup(opts: { signedIn: boolean; online: boolean }) {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  if (opts.signedIn) {
    auth.currentSession = {
      accessToken: "tok",
      refreshToken: "rtok",
      userId: "coach-1",
      email: "x@y.com",
      expiresAt: Date.now() + 3_600_000,
    };
  }
  const storage = new InMemoryStorageAdapter();
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(opts.online),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  const hook = renderHook(() => useProgramAssignActions(), { wrapper });
  return { api, storage, hook };
}

const run = (targets: string[]) => ({
  programId: "prog-1",
  targets,
  showInPlan: true,
  showInLibrary: true,
});

afterEach(() => jest.restoreAllMocks());

describe("useProgramAssignActions (PER-196)", () => {
  it("signed out: nothing can be queued, so each person is reported as not assigned", async () => {
    const { api, storage, hook } = setup({ signedIn: false, online: false });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    let out: Awaited<ReturnType<typeof hook.result.current.assignMany>> = [];
    await act(async () => {
      out = await hook.result.current.assignMany(run(["me", "c-1"]));
    });
    expect(out).toEqual([
      { target: "me", kind: "failed", programCode: undefined },
      { target: "c-1", kind: "failed", programCode: undefined },
    ]);
    expect(api.assignProgramCalls).toHaveLength(0);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
    expect(hook.result.current.pendingTargets("prog-1").size).toBe(0);
  });

  it("signed out and online: a request with no answer isn't queued either", async () => {
    const { api, hook } = setup({ signedIn: false, online: true });
    jest.spyOn(api, "assignProgram").mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "network", message: "down" },
    });
    let out: Awaited<ReturnType<typeof hook.result.current.assignMany>> = [];
    await act(async () => {
      out = await hook.result.current.assignMany(run(["c-1"]));
    });
    expect(out).toEqual([
      { target: "c-1", kind: "failed", programCode: undefined },
    ]);
  });

  it("reports what the immediate flush did: sent → assigned, refused → failed, unreachable → queued", async () => {
    const { api, hook } = setup({ signedIn: true, online: true });
    // Wait for the signed-in coach to land.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    // Every online try gets no answer, so all three are queued…
    jest.spyOn(api, "assignProgram").mockResolvedValue({
      ok: false,
      error: { kind: "api", code: "timeout", message: "slow" },
    });
    // …and the queue's own send right after reaches the server.
    (globalThis as Record<string, unknown>).fetch = jest.fn(
      async (_url: string, init: RequestInit) => {
        const { clientId } = JSON.parse(init.body as string) as {
          clientId: string;
        };
        if (clientId === "c-down") throw new TypeError("Network failed");
        const [status, json] =
          clientId === "c-empty"
            ? [422, { code: "PROGRAM_EMPTY", message: "x" }]
            : clientId === "c-live"
              ? [409, { code: "already_assigned", message: "x" }]
              : [201, { data: { id: "a" } }];
        return {
          ok: status < 300,
          status,
          text: async () => JSON.stringify(json),
          json: async () => json,
        };
      },
    );
    let out: Awaited<ReturnType<typeof hook.result.current.assignMany>> = [];
    await act(async () => {
      out = await hook.result.current.assignMany(
        run(["c-ok", "c-live", "c-empty", "c-down"]),
      );
    });
    expect(out).toEqual([
      { target: "c-ok", kind: "assigned" },
      // A replay answered already_assigned: the person has it live.
      { target: "c-live", kind: "assigned" },
      { target: "c-empty", kind: "failed", programCode: "PROGRAM_EMPTY" },
      { target: "c-down", kind: "queued" },
    ]);
    expect([...hook.result.current.pendingTargets("prog-1")]).toEqual([
      "c-down",
    ]);
  });

  it("a queue flush that throws is logged, and the queued outcome still stands", async () => {
    const { storage, hook } = setup({ signedIn: true, online: false });
    await waitFor(() =>
      expect(hook.result.current.pendingTargets("")).toEqual(new Set()),
    );
    // Wait for the signed-in coach and the offline probe to land.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    jest.spyOn(sync, "processSyncQueue").mockRejectedValue(new Error("boom"));
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    let out: Awaited<ReturnType<typeof hook.result.current.assignMany>> = [];
    await act(async () => {
      out = await hook.result.current.assignMany(run(["c-1"]));
    });
    expect(out).toEqual([{ target: "c-1", kind: "queued" }]);
    expect(error).toHaveBeenCalled();
    expect(storage.getUncompletedMutations()).toHaveLength(1);
    expect([...hook.result.current.pendingTargets("prog-1")]).toEqual(["c-1"]);
  });
});
