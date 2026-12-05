/**
 * SST adapter — Quick edit's "Rest of the client's programme" swap (PER-214).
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

describe("SSTApiAdapter — swapClientProgrammeWorkout", () => {
  it("PATCHes the programme assignment's workouts and unwraps the envelope", async () => {
    const fetchMock = jsonOnce({
      data: {
        programAssignmentId: "pa 1",
        assignmentIds: ["wa-1"],
        nextKept: true,
        keptDifferent: 2,
      },
    });
    const result = await new SSTApiAdapter().swapClientProgrammeWorkout(
      "c 1",
      "pa 1",
      { fromAssignmentId: "wa-next", toWorkoutId: "w-new" },
    );
    expect(result.ok && result.value).toEqual({
      programAssignmentId: "pa 1",
      assignmentIds: ["wa-1"],
      nextKept: true,
      keptDifferent: 2,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "http://test.local/trainers/me/clients/c%201/program-assignments/pa%201/workouts",
    );
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({
      fromAssignmentId: "wa-next",
      toWorkoutId: "w-new",
    });
  });

  it("carries the server's code on a 409", async () => {
    jsonOnce({ code: "nothing_to_swap", message: "none" }, 409);
    const result = await new SSTApiAdapter().swapClientProgrammeWorkout(
      "c1",
      "pa1",
      { fromAssignmentId: "wa-next", toWorkoutId: "w-new" },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.programCode).toBe("nothing_to_swap");
      expect(result.error.status).toBe(409);
    }
  });
});
