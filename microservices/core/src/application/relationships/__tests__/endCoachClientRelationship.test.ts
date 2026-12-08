/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@persistence/db/client", () => ({
  getDb: vi.fn(),
}));

import { getDb } from "@persistence/db/client";

// auditTrainerAction is mocked so this test can assert the exact audit
// payload (25-coach-client-offboarding § 1 step 5) without re-deriving the
// insert path — mirrors trainersRespondToClientRequestHandler.test.ts.
const auditTrainerAction = vi.fn(async () => {});
vi.mock("../auditTrainerAction", () => ({
  auditTrainerAction: (...args: unknown[]) =>
    auditTrainerAction(...(args as [])),
}));

// 28-coach-data-sharing-consent: recordDataSharingConsent is unit-tested on
// its own (recordDataSharingConsent.test.ts) — mocked here so the teardown-tx
// queue assertions stay focused on the relationship/assignment writes.
const recordConsent = vi.fn(async () => {});
vi.mock("../recordDataSharingConsent", () => ({
  recordDataSharingConsent: (...args: unknown[]) =>
    recordConsent(...(args as [])),
}));

// PER-116: the forms teardown (exit form, cancel, stop targets) runs on PGlite
// in coaching/forms/__tests__/forms.integration.test.ts. Mocked here so the
// queue below stays the relationship/assignment writes.
const closeFormsOnEnd = vi.fn(async () => ({
  exitRequestIds: [],
  cancelled: 0,
}));
vi.mock("../../coaching/forms/generators", () => ({
  closeFormsOnEnd: (...args: unknown[]) => closeFormsOnEnd(...(args as [])),
}));

// PER-123: cancelling this relationship's future bookings (step 4b) runs on
// PGlite in coaching/sessions/__tests__/coachSessions.integration.test.ts.
// Mocked here so the queue below stays the relationship/assignment writes.
const cancelBookingsForRelationship = vi.fn(async () => 0);
vi.mock("../../coaching/sessions/sessionRepository", () => ({
  cancelBookingsForRelationship: (...args: unknown[]) =>
    cancelBookingsForRelationship(...(args as [])),
}));

// PER-201: the client-left coach event is written in the tx and delivered
// after it. Its insert runs on PGlite in coachEvents.integration.test.ts.
const recordClientLeft = vi.fn(async () => "evt-left" as string | null);
const deliverCoachEvents = vi.fn(async () => 0);
vi.mock("../../coaching/events/writers", () => ({
  recordClientLeft: (...args: unknown[]) => recordClientLeft(...(args as [])),
}));
vi.mock("../../coaching/events/coachEvents", () => ({
  deliverCoachEvents: (...args: unknown[]) =>
    deliverCoachEvents(...(args as [])),
}));

/**
 * Thenable query-builder mock (one queue entry == one awaited query),
 * extended from trainersRespondToClientRequestHandler.test.ts's `executor`
 * with `delete`/`insert`/`values` and a `.where()` condition capture so the
 * delete queries' scoping columns can be rendered via `PgDialect` — the
 * mocked-DB SQL blind spot per reference_drizzle_groupby_param_bug.md.
 */
interface Capture {
  wheres: unknown[];
}
function executor(queue: unknown[], capture: Capture) {
  let i = 0;
  const builder: any = {};
  const passthrough = () => builder;
  for (const m of [
    "select",
    "from",
    "innerJoin",
    "leftJoin",
    "orderBy",
    "limit",
    "update",
    "delete",
    "insert",
    "values",
    "set",
    "returning",
    "for",
  ]) {
    builder[m] = vi.fn(passthrough);
  }
  builder.where = vi.fn((cond: unknown) => {
    capture.wheres.push(cond);
    return builder;
  });
  builder.then = (
    resolve: (v: unknown[]) => unknown,
    reject: (e: unknown) => unknown,
  ) => {
    const next = queue[i++] ?? [];
    if (next instanceof Error) return reject(next);
    return resolve(next as unknown[]);
  };
  return builder;
}

/** db mock whose `.transaction(fn)` runs `fn` against the SAME queued executor. */
function txDb(queue: unknown[], capture: Capture = { wheres: [] }) {
  const ex = executor(queue, capture);
  (ex as any).transaction = vi.fn(async (fn: any) => fn(ex));
  return { ex, capture };
}

describe("endCoachClientRelationship", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("PER-239 round 3: reads the consent stamp FOR UPDATE, inside the transaction, before the soft-end", async () => {
    // A Coach-tab sharing save holds the same row FOR UPDATE and may
    // re-stamp consent_version; the read must wait for it (no v2 grant
    // followed by a v1 withdraw).
    const { ex } = txDb([
      [{ consentVersion: "v2-2026-12" }],
      [{ id: "rel-1" }],
      [],
      [],
      [],
    ]);
    (getDb as any).mockReturnValue(ex);

    const { endCoachClientRelationship } =
      await import("../endCoachClientRelationship");
    await endCoachClientRelationship({
      trainerId: "trainer-1",
      clientId: "client-1",
      initiatedBy: "client",
    });

    expect(ex.transaction).toHaveBeenCalledTimes(1);
    // The only row lock taken in the teardown is this one, and it is FOR UPDATE.
    expect(ex.for).toHaveBeenCalledTimes(1);
    expect(ex.for).toHaveBeenCalledWith("update");
    // It is the first statement: the lock is taken before the soft-end UPDATE.
    expect(ex.for.mock.invocationCallOrder[0]).toBeLessThan(
      ex.update.mock.invocationCallOrder[0],
    );
    expect(ex.select.mock.invocationCallOrder[0]).toBeLessThan(
      ex.for.mock.invocationCallOrder[0],
    );
    // And the withdraw row records the stamp that read returned.
    expect(recordConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "withdraw",
        consentVersion: "v2-2026-12",
        source: "leave_coach",
      }),
    );
  });

  it("happy path (initiatedBy 'trainer'): soft-ends, deletes both assignment kinds, audits once, returns counts", async () => {
    const { ex, capture } = txDb([
      // 0. pre-update SELECT of the stamped consent_version — deliberately a
      // value != CONSENT_VERSION to prove the withdraw row records the version
      // the client actually granted, not the current constant.
      [{ consentVersion: "v0-legacy" }],
      [{ id: "rel-1" }], // 1. soft-end UPDATE .returning()
      [{ id: "pa-1" }], // 2. delete programAssignments .returning() (1 row)
      [{ id: "wa-1" }, { id: "wa-2" }], // 3. delete workoutAssignments .returning() (2 rows)
      [{ id: "sum-1" }], // 4. delete clientAiSummaries .returning() (1 row)
    ]);
    (getDb as any).mockReturnValue(ex);

    const { endCoachClientRelationship } =
      await import("../endCoachClientRelationship");
    const result = await endCoachClientRelationship({
      trainerId: "trainer-1",
      clientId: "client-1",
      initiatedBy: "trainer",
    });

    expect(result).toEqual({
      ok: true,
      relationshipId: "rel-1",
      programmesRemoved: 1,
      workoutAssignmentsRemoved: 2,
      aiSummariesRemoved: 1,
    });

    // PER-116: the forms teardown runs in the same tx, scoped to this pair.
    expect(closeFormsOnEnd).toHaveBeenCalledWith(ex, {
      trainerId: "trainer-1",
      clientId: "client-1",
      relationshipId: "rel-1",
    });
    // PER-123: this relationship's future bookings are cancelled in the tx.
    expect(cancelBookingsForRelationship).toHaveBeenCalledWith(ex, "rel-1");
    // PER-201: a coach who removed a client gets no "client left" event.
    expect(recordClientLeft).not.toHaveBeenCalled();
    expect(deliverCoachEvents).not.toHaveBeenCalled();

    expect(auditTrainerAction).toHaveBeenCalledTimes(1);
    expect(auditTrainerAction).toHaveBeenCalledWith(
      expect.objectContaining({
        trainerId: "trainer-1",
        clientId: "client-1",
        actionType: "relationship_terminated",
        targetTable: "pt_client_relationships",
        targetRowId: "rel-1",
        payload: expect.objectContaining({
          initiatedBy: "trainer",
          programmesRemoved: 1,
          workoutAssignmentsRemoved: 2,
          aiSummariesRemoved: 1,
        }),
      }),
    );

    // Guard shape: the soft-end SET carries the terminal status + a today
    // end-date marker + a fresh updatedAt.
    // Four SETs: the soft-end, then (PER-108) this coach's invited profile
    // for the relationship → 'ended', then (PER-118) this coach's meal-plan
    // assignments → 'removed', then (PER-122) this coach's resource
    // assignments get removed_at.
    expect(ex.set).toHaveBeenCalledTimes(4);
    expect(ex.set.mock.calls[1][0]).toMatchObject({ status: "ended" });
    expect(ex.set.mock.calls[2][0]).toMatchObject({ status: "removed" });
    expect(ex.set.mock.calls[3][0].removedAt).toBeInstanceOf(Date);
    const setArgs = ex.set.mock.calls[0][0];
    expect(setArgs.status).toBe("terminated");
    expect(setArgs.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(setArgs.updatedAt).toBeInstanceOf(Date);
    // consent-version select + update + 3 deletes + the PER-108 profile update
    // + the PER-212 sharing-areas delete + the PER-118 assignment update + the
    // PER-122 resource update
    expect(ex.where).toHaveBeenCalledTimes(9);

    // 28-coach-data-sharing-consent: withdrawal clears the current-consent
    // stamp on the SAME update, and appends a `withdraw` row — source
    // `coach_removed` for a trainer-initiated end.
    expect(setArgs.consentGivenAt).toBeNull();
    expect(setArgs.consentVersion).toBeNull();
    expect(recordConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        trainerId: "trainer-1",
        clientId: "client-1",
        action: "withdraw",
        source: "coach_removed",
        // The version the client granted under (read pre-update), NOT the
        // current CONSENT_VERSION constant.
        consentVersion: "v0-legacy",
      }),
    );

    // PgDialect render guard: prove the two DELETEs are scoped by the right
    // columns, not merely "some where clause ran" — a mocked builder would
    // pass this test even with clientId/trainerId swapped or dropped.
    const dialect = new PgDialect();
    // wheres order: [0] consent-version select, [1] soft-end update,
    // [2] programmes delete, [3] workout-assignments delete,
    // [4] clientAiSummaries delete.
    const [, , programmesWhere, assignmentsWhere, summariesWhere] =
      capture.wheres.map((c) => dialect.sqlToQuery(c as never).sql);
    expect(programmesWhere).toContain('"client_id"');
    expect(programmesWhere).toContain('"assigned_by"');
    expect(assignmentsWhere).toContain('"client_id"');
    expect(assignmentsWhere).toContain('"trainer_id"');
    // Scoped to BOTH parties: a client_id-only delete would wipe summaries
    // written by every other coach this client has ever had.
    expect(summariesWhere).toContain('"client_id"');
    expect(summariesWhere).toContain('"trainer_id"');
  });

  it("happy path (initiatedBy 'client'): audit payload records the client direction", async () => {
    const { ex } = txDb([
      [{ consentVersion: "v1-2026-07" }], // 0. pre-update consent-version SELECT
      [{ id: "rel-2" }],
      [],
      [],
      [],
    ]);
    (getDb as any).mockReturnValue(ex);

    const { endCoachClientRelationship } =
      await import("../endCoachClientRelationship");
    const result = await endCoachClientRelationship({
      trainerId: "trainer-1",
      clientId: "client-1",
      initiatedBy: "client",
    });

    expect(result).toEqual({
      ok: true,
      relationshipId: "rel-2",
      programmesRemoved: 0,
      workoutAssignmentsRemoved: 0,
      aiSummariesRemoved: 0,
    });
    expect(auditTrainerAction).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ initiatedBy: "client" }),
      }),
    );
    // PER-201: the coach hears the client left; delivered after the commit.
    expect(recordClientLeft).toHaveBeenCalledWith(expect.anything(), {
      trainerId: "trainer-1",
      clientId: "client-1",
      relationshipId: "rel-2",
    });
    expect(deliverCoachEvents).toHaveBeenCalledWith(["evt-left"]);
    // 28-coach-data-sharing-consent: client-initiated end (Leave Coach) records
    // source `leave_coach`, distinct from the trainer-initiated case above.
    expect(recordConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        trainerId: "trainer-1",
        clientId: "client-1",
        action: "withdraw",
        source: "leave_coach",
      }),
    );
  });

  it("404 when the soft-end UPDATE matches no row (not-active / not-yours / AI-trainer) — no deletes, no audit", async () => {
    // 0. pre-update consent-version SELECT (no active row → []), then the
    // soft-end UPDATE .returning() → 0 rows.
    const { ex } = txDb([[], []]);
    (getDb as any).mockReturnValue(ex);

    const { endCoachClientRelationship } =
      await import("../endCoachClientRelationship");
    const result = await endCoachClientRelationship({
      trainerId: "trainer-1",
      clientId: "client-1",
      initiatedBy: "trainer",
    });

    expect(result).toEqual({ ok: false, status: 404 });
    expect(ex.delete).not.toHaveBeenCalled();
    expect(auditTrainerAction).not.toHaveBeenCalled();
    expect(recordConsent).not.toHaveBeenCalled();
  });
});
