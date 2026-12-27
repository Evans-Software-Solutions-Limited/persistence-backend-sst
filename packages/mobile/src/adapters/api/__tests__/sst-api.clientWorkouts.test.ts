import { setCurrentLanguage } from "@persistence/i18n";

/**
 * SST adapter: a client's workouts, opened and changed by their coach (PER-262).
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";

type FetchImpl = (input: any, init?: any) => Promise<Response>;

const globalScope = globalThis as unknown as { fetch: FetchImpl };
const originalFetch = globalScope.fetch;

afterEach(() => {
  setCurrentLanguage("en");
  globalScope.fetch = originalFetch;
});

function jsonOnce(body: unknown, status = 200): jest.Mock {
  const mock = jest.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  globalScope.fetch = mock as unknown as FetchImpl;
  return mock;
}

const BASE = "http://test.local/trainers/me/clients/c%201";

/** The one request a call made. */
function sent(mock: jest.Mock) {
  const [url, init] = mock.mock.calls[0] as [string, RequestInit];
  const u = new URL(url);
  return {
    path: `${u.origin}${u.pathname}`,
    query: Object.fromEntries(u.searchParams),
    method: init.method ?? "GET",
    body: init.body ? JSON.parse(init.body as string) : undefined,
  };
}

const WIRE_CHANGES = [
  {
    kind: "swapped",
    fromExerciseId: "a",
    fromName: "A",
    toExerciseId: "b",
    toName: "B",
  },
  { kind: "edited", exerciseId: "c", name: "C", fields: ["reps"] },
  { kind: "added", exerciseId: "d", name: "D" },
  { kind: "removed", exerciseId: "e", name: "E" },
  { kind: "reordered" },
  { kind: "from-a-newer-server" },
];
const CHANGES = [
  {
    kind: "swapped",
    from: { exerciseId: "a", name: "A" },
    to: { exerciseId: "b", name: "B" },
  },
  { kind: "edited", exerciseId: "c", name: "C" },
  { kind: "added", exerciseId: "d", name: "D" },
  { kind: "removed", exerciseId: "e", name: "E" },
  { kind: "reordered" },
];

describe("SSTApiAdapter: a client's workouts", () => {
  const api = () => new SSTApiAdapter();

  it("lists them, and opens one with its differences", async () => {
    setCurrentLanguage("de");
    let mock = jsonOnce({
      data: { workouts: [], sharing: { workouts: true } },
    });
    const list = await api().getClientWorkouts("c 1");
    expect(list.ok && list.value.sharing.workouts).toBe(true);
    expect(sent(mock)).toMatchObject({
      path: `${BASE}/workouts`,
      query: { lang: "de" },
      method: "GET",
    });

    mock = jsonOnce({ data: { revision: "r", differences: WIRE_CHANGES } });
    const one = await api().getClientWorkout("c 1", "w 1");
    expect(sent(mock).path).toBe(`${BASE}/workouts/w%201`);
    expect(one.ok && one.value.differences).toEqual(CHANGES);
    // Left out by a server without it: nothing is tagged.
    expect(one.ok && one.value.doneExerciseIds).toEqual([]);

    mock = jsonOnce({
      data: { revision: "r", differences: [], doneExerciseIds: ["e"] },
    });
    const done = await api().getClientWorkout("c 1", "w 1");
    expect(done.ok && done.value.doneExerciseIds).toEqual(["e"]);
  });

  it.each([
    ["client", "from_now_on"],
    ["next", "next_time"],
    ["everyone", "everyone"],
  ] as const)("saves for %s as %s", async (scope, reach) => {
    const mock = jsonOnce({ data: { changeId: "ch", changes: WIRE_CHANGES } });
    const r = await api().saveClientWorkout("c 1", "w1", {
      revision: "r1",
      scope,
      exercises: [],
      alsoSwap: [],
    });
    expect(sent(mock)).toMatchObject({
      path: `${BASE}/workouts/w1`,
      method: "PUT",
      // Nothing it wasn't asked for: no empty alsoSwap, no replyFollows.
      body: { revision: "r1", reach, exercises: [] },
    });
    expect(Object.keys(sent(mock).body)).toHaveLength(3);
    expect(r.ok && r.value.changes).toEqual(CHANGES);
  });

  it("sends the other swaps, and that a reply follows", async () => {
    const mock = jsonOnce({ data: { changes: [] } });
    const alsoSwap = [
      { fromExerciseId: "a", toExerciseId: "b", workoutIds: ["w2"] },
    ];
    await api().saveClientWorkout("c 1", "w1", {
      revision: "r1",
      scope: "client",
      exercises: [],
      alsoSwap,
      replyFollows: true,
    });
    expect(sent(mock).body).toMatchObject({ alsoSwap, replyFollows: true });
  });

  it("goes back to the Library copy", async () => {
    let mock = jsonOnce({ data: { version: "library", changes: [] } });
    await api().removeClientWorkoutVersion("c 1", "w1", {
      revision: "r 1",
      replyFollows: true,
    });
    expect(sent(mock)).toMatchObject({
      path: `${BASE}/workouts/w1/version`,
      method: "DELETE",
      query: { revision: "r 1", replyFollows: "true" },
    });
    mock = jsonOnce({ data: { version: "library", changes: [] } });
    await api().removeClientWorkoutVersion("c 1", "w1", { revision: "r" });
    expect(sent(mock).query).not.toHaveProperty("replyFollows");
  });

  it("reads a finished workout", async () => {
    const mock = jsonOnce({ data: { sessionId: "s1" } });
    const r = await api().getClientFinishedWorkout("c 1", "s 1");
    expect(sent(mock).path).toBe(`${BASE}/sessions/s%201`);
    expect(r.ok && r.value.sessionId).toBe("s1");
  });

  it("keeps the server's code and the exercises it names", async () => {
    jsonOnce(
      {
        code: "exercise_not_found",
        message: "x",
        index: 2,
        exerciseIds: ["e1", 7],
      },
      422,
    );
    const r = await api().saveClientWorkout("c1", "w1", {
      revision: "r",
      scope: "client",
      exercises: [],
    });
    expect(!r.ok && r.error).toMatchObject({
      status: 422,
      serverCode: "exercise_not_found",
      index: 2,
      exerciseIds: ["e1"],
    });
  });

  it("an answer with no code, and no signal, are still errors", async () => {
    jsonOnce(null, 500);
    const failed = await api().getClientWorkout("c1", "w1");
    expect(!failed.ok && failed.error.serverCode).toBeUndefined();
    expect(!failed.ok && failed.error.status).toBe(500);
    globalScope.fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    }) as unknown as FetchImpl;
    for (const r of [
      await api().getClientWorkout("c1", "w1"),
      await api().removeClientWorkoutVersion("c1", "w1", { revision: "r" }),
    ])
      expect(!r.ok && r.error.code).toBe("network");
  });
});
