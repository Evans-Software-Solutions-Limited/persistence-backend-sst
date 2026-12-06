/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Row mapping and write shapes. The SQL itself (the cycle join, the lease
 * take-over, the once-a-day conflict) runs on PGlite in
 * `trainers/services/__tests__/weeklySummaryCache.integration.test.ts`.
 */

vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));
import { getDb } from "@persistence/db/client";
import {
  AI_COACH_SUMMARY_DAILY_LIMIT,
  AI_COACH_SUMMARY_ENDPOINT,
  ClientAiSummaryRepository,
} from "../clientAiSummaryRepository";

const AREAS = [
  { area: "training" as const, status: "good" as const, text: "3 of 4." },
];

function selectReturning(rows: unknown[]) {
  const limit = vi.fn().mockResolvedValue(rows);
  const orderBy = vi.fn().mockReturnValue({ limit });
  const where = vi.fn().mockReturnValue({ orderBy });
  const innerJoin = vi.fn().mockReturnValue({ where });
  const from = vi.fn().mockReturnValue({ innerJoin });
  (getDb as any).mockReturnValue({ select: () => ({ from }) });
  return { innerJoin, where };
}

const CONTENT = {
  summary: "Auto summary.",
  model: "model-x",
  headline: "Solid week.",
  areas: AREAS,
  ask: "Ask about sleep.",
  weekOfProgramme: { week: 3, of: 8 },
  evidenceKey: "v1:abc",
};

describe("ClientAiSummaryRepository", () => {
  beforeEach(() => vi.clearAllMocks());

  it("exposes the shared endpoint key + a fail-safe positive daily limit", () => {
    expect(AI_COACH_SUMMARY_ENDPOINT).toBe(
      "/trainers/me/clients/:clientId/ai-summary",
    );
    expect(Number.isFinite(AI_COACH_SUMMARY_DAILY_LIMIT)).toBe(true);
    expect(AI_COACH_SUMMARY_DAILY_LIMIT).toBeGreaterThan(0);
  });

  it("getLatest maps a pre-PER-115 row: ISO generatedAt, null areas and key", async () => {
    const { innerJoin, where } = selectReturning([
      {
        id: "sum-1",
        coversDate: "2026-07-07",
        summary: "Solid week.",
        model: "m",
        refreshCount: 0,
        generatedAt: new Date("2026-07-08T06:00:00.000Z"),
      },
    ]);
    const row = await new ClientAiSummaryRepository().getLatest(
      "trainer-1",
      "client-1",
    );
    expect(row).toEqual({
      id: "sum-1",
      coversDate: "2026-07-07",
      summary: "Solid week.",
      model: "m",
      refreshCount: 0,
      generatedAt: "2026-07-08T06:00:00.000Z",
      headline: null,
      areas: null,
      ask: null,
      weekOfProgramme: null,
      evidenceKey: null,
      confirmedCoversDate: null,
    });
    expect(innerJoin).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("getLatest keeps the summary by area and the evidence key; coerces a text generatedAt", async () => {
    selectReturning([
      {
        id: "sum-2",
        coversDate: "2026-07-07",
        summary: "x",
        model: "m",
        refreshCount: 1,
        generatedAt: "2026-07-08T06:00:00.000Z",
        headline: "Solid week.",
        areas: AREAS,
        ask: "Ask about sleep.",
        weekOfProgramme: { week: 3, of: 8 },
        evidenceKey: "v1:abc",
        confirmedCoversDate: "2026-07-07",
      },
    ]);
    const row = await new ClientAiSummaryRepository().getLatest("t", "c");
    expect(row?.generatedAt).toBe("2026-07-08T06:00:00.000Z");
    expect(row?.areas).toEqual(AREAS);
    expect(row?.evidenceKey).toBe("v1:abc");
    expect(row?.confirmedCoversDate).toBe("2026-07-07");
  });

  it("confirm records the kept day on that row only, scoped to the coach and client", async () => {
    const where = vi.fn().mockResolvedValue(undefined);
    const set = vi.fn().mockReturnValue({ where });
    (getDb as any).mockReturnValue({ update: () => ({ set }) });
    await new ClientAiSummaryRepository().confirm(
      "trainer-1",
      "client-1",
      "sum-1",
      "2026-07-07",
    );
    expect(set).toHaveBeenCalledWith({ confirmedCoversDate: "2026-07-07" });
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("getLatest returns null with no row", async () => {
    selectReturning([]);
    expect(
      await new ClientAiSummaryRepository().getLatest("t", "c"),
    ).toBeNull();
  });

  it.each([
    [[{ id: "sum-new" }], "inserted"],
    [[], "conflict"],
  ])(
    "insertGenerated writes refresh_count 0 with the evidence key, conflict-tolerant (%j → %s)",
    async (returned, expected) => {
      const returning = vi.fn().mockResolvedValue(returned);
      const onConflictDoNothing = vi.fn().mockReturnValue({ returning });
      const values = vi.fn().mockReturnValue({ onConflictDoNothing });
      (getDb as any).mockReturnValue({ insert: () => ({ values }) });
      const wrote = await new ClientAiSummaryRepository().insertGenerated({
        trainerId: "trainer-1",
        clientId: "client-1",
        coversDate: "2026-07-07",
        ...CONTENT,
      });
      expect(wrote).toBe(expected);
      expect(values).toHaveBeenCalledWith({
        trainerId: "trainer-1",
        clientId: "client-1",
        coversDate: "2026-07-07",
        ...CONTENT,
        refreshCount: 0,
      });
      expect(onConflictDoNothing).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [[{ token: "token-1" }], "inserted"],
    [[], "withdrawn"],
  ])(
    "insertGenerated with a claim token writes only while the lease is held, under a share lock (%j → %s)",
    async (held, expected) => {
      const forLock = vi.fn().mockResolvedValue(held);
      const where = vi.fn().mockReturnValue({ for: forLock });
      const from = vi.fn().mockReturnValue({ where });
      const returning = vi.fn().mockResolvedValue([{ id: "sum-new" }]);
      const onConflictDoNothing = vi.fn().mockReturnValue({ returning });
      const values = vi.fn().mockReturnValue({ onConflictDoNothing });
      const tx = { select: () => ({ from }), insert: () => ({ values }) };
      (getDb as any).mockReturnValue({
        transaction: async (fn: (t: unknown) => unknown) => fn(tx),
      });
      const outcome = await new ClientAiSummaryRepository().insertGenerated(
        {
          trainerId: "trainer-1",
          clientId: "client-1",
          coversDate: "2026-07-07",
          ...CONTENT,
        },
        "token-1",
      );
      expect(outcome).toBe(expected);
      expect(forLock).toHaveBeenCalledWith("share");
      expect(values).toHaveBeenCalledTimes(expected === "inserted" ? 1 : 0);
    },
  );

  it("claim returns its token when the upsert took the lease, null otherwise", async () => {
    let returned: unknown[] = [];
    const onConflictDoUpdate = vi.fn(() => ({
      returning: async () => returned,
    }));
    const values = vi.fn((v: any) => {
      returned = [{ claimToken: v.claimToken }];
      return { onConflictDoUpdate };
    });
    (getDb as any).mockReturnValue({ insert: () => ({ values }) });
    const repo = new ClientAiSummaryRepository();
    const now = new Date("2026-11-26T10:00:00Z");
    const token = await repo.claim("t", "c", 60_000, now);
    expect(token).toBe((values.mock.calls[0]![0] as any).claimToken);
    expect((values.mock.calls[0]![0] as any).claimedUntil).toEqual(
      new Date("2026-11-26T10:01:00Z"),
    );

    values.mockImplementationOnce(() => {
      returned = [];
      return { onConflictDoUpdate };
    });
    expect(await repo.claim("t", "c", 60_000)).toBeNull();
  });

  it("release deletes only this caller's lease", async () => {
    const where = vi.fn().mockResolvedValue(undefined);
    (getDb as any).mockReturnValue({ delete: () => ({ where }) });
    await new ClientAiSummaryRepository().release("t", "c", "token-1");
    expect(where).toHaveBeenCalledTimes(1);
  });
});
