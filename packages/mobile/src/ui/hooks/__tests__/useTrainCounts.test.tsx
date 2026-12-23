import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { AthleteFormRequest } from "@/domain/models/athleteForms";
import type { MyCoach } from "@/domain/models/myCoaching";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useAthleteFormActions } from "@/ui/hooks/useAthleteForms";
import { useTrainCounts } from "@/ui/hooks/useTrainCounts";

/**
 * PER-242: the counts on Train and its header tabs. Forms run on the real
 * hook and in-memory storage; chat and partner workouts have their own tests.
 */

const mockThreads: { list: unknown[] } = { list: [] };
jest.mock("@/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: mockThreads.list }),
}));
const mockWaiting = { count: 0 };
jest.mock("@/ui/hooks/useOnePhoneWaiting", () => ({
  useOnePhoneWaitingCount: () => mockWaiting.count,
}));
jest.mock("@/lib/sentry", () => ({ captureSyncFailure: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "uuid" }));
jest.mock("@/application/commands/sync.command", () => ({
  processSyncQueue: jest.fn(async () => undefined),
}));

const USER = "athlete-1";

const coach = (id: string, dueForms = 0): MyCoach => ({
  relationshipId: `rel-${id}`,
  trainerId: id,
  name: id,
  avatarUrl: null,
  since: null,
  features: {
    nutrition: true,
    checkIns: true,
    photos: true,
    habits: true,
    messages: true,
    resources: true,
  },
  due: { forms: dueForms },
  newPlans: 0,
  resources: 0,
});

const form = (id: string, coachId: string): AthleteFormRequest => ({
  id,
  formId: `f-${id}`,
  title: id,
  description: null,
  coach: { id: coachId, name: coachId },
  trigger: "weekly",
  periodKey: "p",
  sentAt: "2026-12-21T09:00:00Z",
  dueAt: null,
  closesAt: null,
  status: "pending",
  late: false,
  version: { id: "v", version: 1, questions: [] },
});

function setup() {
  const api = new InMemoryApiAdapter();
  const getForms = jest.spyOn(api, "getMyFormRequests");
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const adapters: Adapters = {
    api,
    storage,
    auth: {
      getSession: jest.fn(async () => ok(session)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    } as unknown as Adapters["auth"],
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  const cache = (...requests: AthleteFormRequest[]) =>
    storage.cacheFormRequests(USER, { requests, asOf: "a" });
  return { api, storage, wrapper, cache, getForms };
}

beforeEach(() => {
  mockThreads.list = [];
  mockWaiting.count = 0;
});

describe("useTrainCounts", () => {
  it("adds unread messages, forms to fill in and workouts waiting, each once", async () => {
    const { wrapper, cache } = setup();
    cache(form("a", "ellie"), form("b", "ellie"));
    mockThreads.list = [{ unread: 2, otherParty: { id: "ellie" } }];
    mockWaiting.count = 3;
    // The server's own count of the same two forms isn't added on top.
    const { result } = renderHook(() => useTrainCounts([coach("ellie", 2)]), {
      wrapper,
    });
    await act(async () => {});
    expect(result.current).toEqual({
      plan: { count: 4, label: "2 unread, 2 forms to fill in" },
      together: { count: 3, label: "3 waiting" },
      train: {
        count: 7,
        label: "2 unread, 2 forms to fill in, 3 workouts waiting",
      },
    });
  });

  it("a form drops off as soon as it's sent from this phone, offline included", async () => {
    const { wrapper, cache } = setup();
    const a = form("a", "ellie");
    cache(a);
    const { result } = renderHook(
      () => ({
        counts: useTrainCounts([coach("ellie", 1)]),
        actions: useAthleteFormActions(),
      }),
      { wrapper },
    );
    await act(async () => {});
    expect(result.current.counts.train).toEqual({
      count: 1,
      label: "1 form to fill in",
    });

    // A draft is still to fill in.
    await act(async () => result.current.actions.saveDraft(a, { q: 1 }, 0));
    expect(result.current.counts.train.count).toBe(1);

    await act(async () => {
      result.current.actions.queueSend(a, { q: 1 }, { q: 1 });
    });
    expect(result.current.counts.train).toEqual({ count: 0, label: "" });
  });

  it("offline with nothing read yet, the server's count per coach stands in", async () => {
    const { wrapper } = setup();
    const noCount = {
      ...coach("marcus"),
      due: undefined,
    } as unknown as MyCoach;
    const { result } = renderHook(
      () => useTrainCounts([coach("ellie", 2), noCount]),
      { wrapper },
    );
    await act(async () => {});
    expect(result.current.plan).toEqual({
      count: 2,
      label: "2 forms to fill in",
    });
  });

  it("leaves out forms from a coach they no longer have", async () => {
    const { wrapper, cache } = setup();
    cache(form("a", "ellie"), form("old", "marcus"));
    const { result } = renderHook(() => useTrainCounts([coach("ellie")]), {
      wrapper,
    });
    await act(async () => {});
    expect(result.current.plan.count).toBe(1);
  });

  it("no coach: no forms counted or fetched, and one workout reads as one", async () => {
    const { wrapper, cache, getForms } = setup();
    cache(form("old", "marcus"));
    mockWaiting.count = 1;
    const { result } = renderHook(
      () => useTrainCounts([], { fetchForms: true }),
      { wrapper },
    );
    await act(async () => {});
    expect(getForms).not.toHaveBeenCalled();
    expect(result.current.plan).toEqual({ count: 0, label: "" });
    expect(result.current.train).toEqual({
      count: 1,
      label: "1 workout waiting",
    });
  });

  it("fetches the list only where asked", async () => {
    const { api, wrapper, getForms } = setup();
    api.formRequests = { requests: [form("a", "ellie")], asOf: "a" };
    const coaches = [coach("ellie")];
    renderHook(() => useTrainCounts(coaches), { wrapper });
    await act(async () => {});
    expect(getForms).not.toHaveBeenCalled();
    const { result } = renderHook(
      () => useTrainCounts(coaches, { fetchForms: true }),
      { wrapper },
    );
    await act(async () => {});
    expect(getForms).toHaveBeenCalledTimes(1);
    expect(result.current.train.count).toBe(1);
  });
});
