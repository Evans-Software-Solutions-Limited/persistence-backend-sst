import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { processSyncQueue } from "../sync.command";
import {
  ASSIGN_TO_ME,
  PROGRAM_ASSIGN_ENTITY,
  isSettledProgramAssignRefusal,
  liveProgramAssignEntries,
  pendingProgramAssignTargets,
  programAssignRequest,
  programAssignRowState,
  queueProgramAssignCommand,
} from "../programAssign.command";
import { ME } from "@/ui/forms/assignProgramForms";

const COACH = "coach-1";
let storage: InMemoryStorageAdapter;

type Call = { url: string; method: string; key?: string; body: unknown };

function stubFetch(
  answer: (call: Call) => { status: number; json: unknown },
): Call[] {
  const calls: Call[] = [];
  (globalThis as Record<string, unknown>).fetch = jest.fn(
    async (url: string, init: RequestInit) => {
      const headers = (init.headers ?? {}) as Record<string, string>;
      const call: Call = {
        url,
        method: init.method ?? "GET",
        key: headers["Idempotency-Key"],
        body: init.body ? JSON.parse(init.body as string) : undefined,
      };
      calls.push(call);
      const { status, json } = answer(call);
      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => JSON.stringify(json),
        json: async () => json,
      };
    },
  );
  return calls;
}

const input = (target: string, programId = "prog-1") => ({
  programId,
  target,
  showInPlan: true,
  showInLibrary: false,
});

beforeEach(async () => {
  storage = new InMemoryStorageAdapter();
  await storage.initialize();
});

describe("programAssign.command (PER-196)", () => {
  it("uses the same 'me' as the sheet", () => {
    expect(ASSIGN_TO_ME).toBe(ME);
  });

  it("sends a client to the coach route and Me to the owner route, never a start date", () => {
    expect(programAssignRequest(input("c-1"))).toEqual({
      endpoint: "/trainers/me/programs/prog-1/assign",
      payload: { clientId: "c-1", showInPlan: true, showInLibrary: false },
    });
    expect(programAssignRequest(input(ASSIGN_TO_ME))).toEqual({
      endpoint: "/users/me/program-assignments",
      payload: { programId: "prog-1", showInPlan: true, showInLibrary: false },
    });
  });

  it("queues each person as its own row with its own Idempotency-Key", () => {
    const ids = [
      queueProgramAssignCommand(storage, COACH, input("c-1")),
      queueProgramAssignCommand(storage, COACH, input("c-2")),
      queueProgramAssignCommand(storage, COACH, input(ASSIGN_TO_ME)),
    ];
    const rows = liveProgramAssignEntries(storage, COACH, "prog-1");
    expect(rows).toHaveLength(3);
    // Each call hands back its own row's id.
    expect(ids).toEqual(rows.map((r) => r.id));
    expect(rows.map((r) => r.entityId)).toEqual([
      `${COACH}:prog-1:c-1`,
      `${COACH}:prog-1:c-2`,
      `${COACH}:prog-1:me`,
    ]);
    expect(rows.every((r) => r.entityType === PROGRAM_ASSIGN_ENTITY)).toBe(
      true,
    );
    const keys = rows.map((r) => r.idempotencyKey);
    expect(keys.every((k) => typeof k === "string" && k.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(3);
    expect([...pendingProgramAssignTargets(storage, COACH, "prog-1")]).toEqual([
      "c-1",
      "c-2",
      "me",
    ]);
  });

  it("won't stack a second row for the same person and programme", () => {
    const first = queueProgramAssignCommand(storage, COACH, input("c-1"));
    // The second tap queues nothing and points at the waiting row.
    expect(queueProgramAssignCommand(storage, COACH, input("c-1"))).toBe(first);
    // A different programme, or another coach, is its own row.
    const other = queueProgramAssignCommand(
      storage,
      COACH,
      input("c-1", "prog-2"),
    );
    const coach2 = queueProgramAssignCommand(storage, "coach-2", input("c-1"));
    expect(new Set([first, other, coach2]).size).toBe(3);
    expect(liveProgramAssignEntries(storage, COACH, "prog-1")).toHaveLength(1);
    expect(liveProgramAssignEntries(storage, COACH, "prog-2")).toHaveLength(1);
  });

  it("treats only a 409 already_assigned on its own rows as settled", () => {
    const entry = { entityType: PROGRAM_ASSIGN_ENTITY };
    const body = JSON.stringify({ code: "already_assigned", message: "x" });
    expect(isSettledProgramAssignRefusal(entry, 409, body)).toBe(true);
    expect(isSettledProgramAssignRefusal(entry, 422, body)).toBe(false);
    expect(
      isSettledProgramAssignRefusal(
        entry,
        409,
        JSON.stringify({ code: "other" }),
      ),
    ).toBe(false);
    expect(isSettledProgramAssignRefusal(entry, 409, "not json")).toBe(false);
    expect(isSettledProgramAssignRefusal(entry, 409, "null")).toBe(false);
    expect(
      isSettledProgramAssignRefusal({ entityType: "session" }, 409, body),
    ).toBe(false);
  });

  it("drains each row on its own: one refusal doesn't hold back the others", async () => {
    queueProgramAssignCommand(storage, COACH, input("c-ok"));
    queueProgramAssignCommand(storage, COACH, input("c-empty"));
    queueProgramAssignCommand(storage, COACH, input(ASSIGN_TO_ME));
    const keys = liveProgramAssignEntries(storage, COACH, "prog-1").map(
      (r) => r.idempotencyKey,
    );
    const calls = stubFetch((call) =>
      (call.body as { clientId?: string }).clientId === "c-empty"
        ? { status: 422, json: { code: "PROGRAM_EMPTY", message: "x" } }
        : { status: 201, json: { data: { id: "a" } } },
    );
    const r = await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST https://api.test/trainers/me/programs/prog-1/assign",
      "POST https://api.test/trainers/me/programs/prog-1/assign",
      "POST https://api.test/users/me/program-assignments",
    ]);
    expect(calls.map((c) => c.key)).toEqual(keys);
    expect(r.succeeded).toBe(2);
    expect(r.failed).toBe(1);
    // The refused one isn't hidden: it stays in the queue as failed for the
    // sync review, and isn't counted as waiting any more.
    const left = storage.getUncompletedMutations();
    expect(left).toHaveLength(1);
    expect(left[0]!.entityId).toBe(`${COACH}:prog-1:c-empty`);
    expect(left[0]!.status).toBe("permanently_failed");
    expect(pendingProgramAssignTargets(storage, COACH, "prog-1").size).toBe(0);
  });

  it("resolves a replay answered 409 already_assigned (the first try was saved)", async () => {
    queueProgramAssignCommand(storage, COACH, input("c-1"));
    stubFetch(() => ({
      status: 409,
      json: { code: "already_assigned", message: "live" },
    }));
    const r = await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(r.succeeded).toBe(1);
    expect(storage.getUncompletedMutations()).toHaveLength(0);
  });

  it("keeps a row waiting while there's no connection", async () => {
    queueProgramAssignCommand(storage, COACH, input("c-1"));
    (globalThis as Record<string, unknown>).fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    const r = await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(r.failed).toBe(1);
    expect([...pendingProgramAssignTargets(storage, COACH, "prog-1")]).toEqual([
      "c-1",
    ]);
  });

  it("says where a queued row stands: sent, waiting, or refused for good", async () => {
    const sent = queueProgramAssignCommand(storage, COACH, input("c-ok"))!;
    const refused = queueProgramAssignCommand(
      storage,
      COACH,
      input("c-empty"),
    )!;
    const bare = queueProgramAssignCommand(storage, COACH, input("c-bare"))!;
    const junk = queueProgramAssignCommand(storage, COACH, input("c-junk"))!;
    const num = queueProgramAssignCommand(storage, COACH, input("c-num"))!;
    stubFetch((call) => {
      const id = (call.body as { clientId?: string }).clientId;
      if (id === "c-empty") {
        return { status: 422, json: { code: "PROGRAM_EMPTY", message: "x" } };
      }
      if (id === "c-bare") return { status: 404, json: "gone" };
      if (id === "c-junk") return { status: 400, json: "{oops}" };
      if (id === "c-num") return { status: 422, json: { code: 5 } };
      return { status: 201, json: { data: { id: "a" } } };
    });
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    expect(programAssignRowState(storage, sent)).toEqual({ kind: "done" });
    expect(programAssignRowState(storage, refused)).toEqual({
      kind: "failed",
      code: "PROGRAM_EMPTY",
    });
    expect(programAssignRowState(storage, bare)).toEqual({
      kind: "failed",
      code: undefined,
    });
    expect(programAssignRowState(storage, junk)).toEqual({
      kind: "failed",
      code: undefined,
    });
    expect(programAssignRowState(storage, num)).toEqual({
      kind: "failed",
      code: undefined,
    });
    const later = queueProgramAssignCommand(storage, COACH, input("c-new"))!;
    expect(programAssignRowState(storage, later)).toEqual({ kind: "pending" });
  });

  it("a refused row left in the queue doesn't stop queuing the same person again", async () => {
    const old = queueProgramAssignCommand(storage, COACH, input("c-1"))!;
    stubFetch(() => ({ status: 422, json: { code: "PROGRAM_EMPTY" } }));
    await processSyncQueue(
      storage,
      new InMemoryAuthAdapter(),
      "https://api.test",
    );
    const again = queueProgramAssignCommand(storage, COACH, input("c-1"))!;
    expect(again).not.toBe(old);
    expect(programAssignRowState(storage, again)).toEqual({ kind: "pending" });
    expect(programAssignRowState(storage, old).kind).toBe("failed");
  });
});
