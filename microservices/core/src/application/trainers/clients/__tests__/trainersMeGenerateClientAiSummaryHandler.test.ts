/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * GET + POST /trainers/me/clients/:clientId/ai-summary through
 * `readWeeklySummary` (PER-156), with every edge mocked: the scope gate,
 * entitlement, AI budget, evidence, the AI call, the cache repository and the
 * usage log. The real-SQL behaviour (cache across reads and devices,
 * concurrent reads, the lease, the daily cap) is proven on PGlite in
 * `weeklySummaryCache.integration.test.ts`.
 */

const aiBudget = vi.hoisted(() => ({
  allowed: true,
  calls: [] as unknown[][],
}));
vi.mock("../../../ai/aiBudget", () => ({
  AI_BUDGET_EXHAUSTED_BODY: { error: "ai_budget_exhausted" },
  hasAiBudget: async (...args: unknown[]) => {
    aiBudget.calls.push(args);
    return aiBudget.allowed;
  },
}));

const SCOPE = vi.hoisted(() => ({
  trainerId: "trainer-1",
  clientId: "client-1",
  relationshipId: "rel-1",
  activatedAt: "2026-01-05T09:00:00.000Z" as string | null,
  settings: {} as any,
  sharing: {
    workouts: true,
    food: true,
    body: true,
    habits: true,
    photos: false,
    sleep: false,
  },
}));
// PER-212: the sharing re-read after the claim (own PGlite suite).
const sharingNowMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({ ...SCOPE.sharing })),
);
const lockMock = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
vi.mock("../../../relationships/sharingAreas", async (original) => ({
  ...(await original<object>()),
  sharingForRelationship: sharingNowMock,
  lockRelationshipShared: lockMock,
}));
const gateMock = vi.hoisted(() =>
  vi.fn(async () => ({ allowed: true, scope: SCOPE }) as any),
);
const assertEntitlementMock = vi.hoisted(() =>
  vi.fn(async () => ({ allowed: true }) as any),
);
const WEEKLY = vi.hoisted(() => ({
  headline: "Steady week, one session short.",
  areas: [
    { area: "training", status: "check", text: "3 of 4 sessions." },
    { area: "calories", status: "good", text: "4 of 7 days on target." },
  ],
  ask: "Ask what got in the way of the fourth session.",
}));
const EVIDENCE = vi.hoisted(() => ({
  training: { done: 3, target: 4, state: "behind" },
  calories: {
    daysOnTarget: 4,
    daysCounted: 7,
    daysNotLogged: 1,
    daysOver: 1,
    daysUnder: 1,
  },
  programme: { week: 3, of: 8 },
}));
const generateSummaryMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => WEEKLY as any),
);
const loadEvidenceMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => EVIDENCE as any),
);
const getLatestMock = vi.hoisted(() => vi.fn(async () => null as any));
const insertGeneratedMock = vi.hoisted(() =>
  vi.fn(
    async (..._args: unknown[]) =>
      "inserted" as "inserted" | "conflict" | "withdrawn",
  ),
);
const claimMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => "token-1" as string | null),
);
const releaseMock = vi.hoisted(() => vi.fn(async () => undefined));
const confirmMock = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => undefined),
);
const countForUserTodayMock = vi.hoisted(() => vi.fn(async () => 0));
const recordMock = vi.hoisted(() => vi.fn(async () => undefined));
const auditClientDataReadMock = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return { sub: "trainer-1", iat: 0, exp: 9999999999 };
  }),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx) => ctx.user || { sub: "trainer-1" }),
}));
vi.mock("../../../relationships/resolveCoachScope", () => ({
  resolveCoachScope: gateMock,
}));
vi.mock("../../services/weeklySummaryEvidenceRepository", () => ({
  loadWeeklySummaryEvidence: loadEvidenceMock,
}));
vi.mock("../../../relationships/auditClientDataRead", () => ({
  auditClientDataRead: auditClientDataReadMock,
}));
vi.mock("../../../entitlement/assertEntitlement", async () => {
  const actual = await vi.importActual<
    typeof import("../../../entitlement/assertEntitlement")
  >("../../../entitlement/assertEntitlement");
  return { ...actual, assertEntitlement: assertEntitlementMock };
});
vi.mock("../../services/clientSummaryAi", async () => {
  const actual = await vi.importActual<
    typeof import("../../services/clientSummaryAi")
  >("../../services/clientSummaryAi");
  return {
    ...actual,
    generateClientSummary: generateSummaryMock,
    resolveSummaryModelId: () => "eu.anthropic.test-model",
  };
});
vi.mock("../../../repositories/clientAiSummaryRepository", async () => {
  const actual = await vi.importActual<
    typeof import("../../../repositories/clientAiSummaryRepository")
  >("../../../repositories/clientAiSummaryRepository");
  return {
    ...actual,
    ClientAiSummaryRepository: vi.fn(function () {
      return {
        getLatest: getLatestMock,
        insertGenerated: insertGeneratedMock,
        claim: claimMock,
        release: releaseMock,
        confirm: confirmMock,
      };
    }),
  };
});
vi.mock("../../../repositories/aiUsageLogRepository", () => ({
  AiUsageLogRepository: vi.fn(function () {
    return { countForUserToday: countForUserTodayMock, record: recordMock };
  }),
}));
// getDb serves only resolveClientTz's profiles read here.
vi.mock("@persistence/db/client", () => ({
  getDb: vi.fn(() => ({
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => [{ tz: "Europe/London" }] }),
      }),
    }),
  })),
}));

import { ClientSummaryUnavailableError } from "../../services/clientSummaryAi";
import { evidenceKey } from "../../services/weeklySummaryCache";
import { SUMMARY_READ_TIMING } from "../../services/weeklySummaryRead";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

// Thursday 26 Nov 2026, 10:00 London: today 26th, concluded day 25th.
const NOW = new Date("2026-11-26T10:00:00Z");
const LEGACY =
  "Steady week, one session short. 3 of 4 sessions. 4 of 7 days on target.";
const KEY = evidenceKey(EVIDENCE as any);

const row = (over: Record<string, unknown> = {}) => ({
  id: "sum-1",
  coversDate: "2026-11-23",
  summary: "Cached summary text.",
  model: "eu.anthropic.test-model",
  refreshCount: 0,
  generatedAt: "2026-11-24T08:00:00.000Z", // 50 hours old
  headline: "Cached headline.",
  areas: [{ area: "training", status: "good", text: "4 of 4." }],
  ask: "Cached ask.",
  weekOfProgramme: { week: 2, of: 8 },
  evidenceKey: "v1:older",
  ...over,
});
/** 14 hours old: inside the 24-hour freshness window. */
const FRESH = () =>
  row({ coversDate: "2026-11-24", generatedAt: "2026-11-25T20:00:00.000Z" });
/** Generated today: today's one generation is spent. */
const TODAY = () =>
  row({ coversDate: "2026-11-25", generatedAt: "2026-11-26T07:00:00.000Z" });

const URL_ = "http://localhost/trainers/me/clients/client-1/ai-summary";
function post(body?: unknown, auth = true) {
  return new Request(URL_, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { authorization: "Bearer test-token" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
function get(auth = true) {
  return new Request(URL_, {
    headers: auth ? { authorization: "Bearer test-token" } : {},
  });
}

async function buildApp() {
  const { default: Elysia } = await import("elysia");
  const { coreErrorHandler } = await import("../../../../shared/errorHandler");
  const { trainersMeGenerateClientAiSummaryHandler } =
    await import("../trainersMeGenerateClientAiSummaryHandler");
  return new Elysia()
    .use(coreErrorHandler)
    .use(trainersMeGenerateClientAiSummaryHandler);
}

async function call(req: Request): Promise<{ status: number; body: any }> {
  const app = await buildApp();
  const res = await app.handle(req);
  return { status: res.status, body: await res.json() };
}

const timing = { ...SUMMARY_READ_TIMING };

describe("GET/POST /trainers/me/clients/:clientId/ai-summary (PER-156)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    aiBudget.allowed = true;
    aiBudget.calls = [];
    SCOPE.activatedAt = "2026-01-05T09:00:00.000Z";
    gateMock.mockResolvedValue({ allowed: true, scope: SCOPE });
    assertEntitlementMock.mockResolvedValue({ allowed: true });
    getLatestMock.mockResolvedValue(null);
    insertGeneratedMock.mockResolvedValue("inserted");
    claimMock.mockResolvedValue("token-1");
    releaseMock.mockResolvedValue(undefined);
    sharingNowMock.mockResolvedValue({ ...SCOPE.sharing });
    confirmMock.mockResolvedValue(undefined);
    countForUserTodayMock.mockResolvedValue(0);
    recordMock.mockResolvedValue(undefined);
    generateSummaryMock.mockResolvedValue(WEEKLY);
    loadEvidenceMock.mockResolvedValue(EVIDENCE);
    auditClientDataReadMock.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(SUMMARY_READ_TIMING, timing);
  });

  describe("gates", () => {
    it.each([
      ["GET", get(false)],
      ["POST", post({}, false)],
    ])(
      "%s 401 when unauthenticated — never reaches the gate",
      async (_m, req) => {
        expect((await call(req)).status).toBe(401);
        expect(gateMock).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["GET", () => get()],
      ["POST", () => post({})],
    ])(
      "%s 403 for a coach without an active relationship — nothing read, no AI",
      async (_m, req) => {
        gateMock.mockResolvedValue({
          allowed: false,
          reason: "no_relationship",
          status: 403,
          body: { code: "not_your_client", message: "no" },
        });
        const res = await call(req());
        expect(res.status).toBe(403);
        expect(res.body.code).toBe("not_your_client");
        expect(getLatestMock).not.toHaveBeenCalled();
        expect(loadEvidenceMock).not.toHaveBeenCalled();
        expect(generateSummaryMock).not.toHaveBeenCalled();
        expect(auditClientDataReadMock).not.toHaveBeenCalled();
      },
    );

    it("the read is scoped to the caller: the gate gets the JWT user and the path client", async () => {
      await call(get());
      expect(gateMock).toHaveBeenCalledWith("trainer-1", "client-1");
      expect(getLatestMock).toHaveBeenCalledWith("trainer-1", "client-1");
      expect(claimMock.mock.calls[0]?.slice(0, 2)).toEqual([
        "trainer-1",
        "client-1",
      ]);
    });

    it("402 when the coach lacks ai_access — nothing read", async () => {
      assertEntitlementMock.mockResolvedValue({
        allowed: false,
        reason: "tier",
        currentTier: "free",
        upgradeTo: "premium",
        upgradePriceMonthly: 12.99,
      });
      expect((await call(get())).status).toBe(402);
      expect(getLatestMock).not.toHaveBeenCalled();
      expect(auditClientDataReadMock).not.toHaveBeenCalled();
    });
  });

  describe("first week: 7 days after the client started with this coach", () => {
    it("started 6 days ago → firstWeek with firstSummaryOn, no read, no AI, no quota", async () => {
      SCOPE.activatedAt = "2026-11-20T09:00:00Z";
      const res = await call(get());
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        state: "firstWeek",
        firstSummaryOn: "2026-11-27",
        summary: null,
        coversDate: "2026-11-25",
        generatedAt: null,
        canManualRefresh: false,
        headline: null,
        areas: [],
        ask: null,
        weekOfProgramme: null,
        refreshing: false,
      });
      expect(getLatestMock).not.toHaveBeenCalled();
      expect(loadEvidenceMock).not.toHaveBeenCalled();
      expect(generateSummaryMock).not.toHaveBeenCalled();
      expect(countForUserTodayMock).not.toHaveBeenCalled();
      expect(aiBudget.calls).toHaveLength(0);
      expect(auditClientDataReadMock).not.toHaveBeenCalled();
    });

    it("a manual POST in the first week is still firstWeek", async () => {
      SCOPE.activatedAt = "2026-11-25T09:00:00Z";
      const res = await call(post({ manual: true }));
      expect(res.body.data.state).toBe("firstWeek");
      expect(res.body.data.firstSummaryOn).toBe("2026-12-02");
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("on day 7 the first summary is generated on read", async () => {
      SCOPE.activatedAt = "2026-11-19T09:00:00Z";
      const res = await call(get());
      expect(res.body.data.state).toBe("ready");
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
    });

    it("a relationship with no activated_at has no first-week wait", async () => {
      SCOPE.activatedAt = null;
      expect((await call(get())).body.data.state).toBe("ready");
    });
  });

  describe("generate on read", () => {
    it("no cached summary → generates once, stores it with its evidence key, releases the lease, records usage", async () => {
      const res = await call(get());
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        state: "ready",
        summary: LEGACY,
        coversDate: "2026-11-25",
        headline: WEEKLY.headline,
        areas: WEEKLY.areas,
        ask: WEEKLY.ask,
        weekOfProgramme: { week: 3, of: 8 },
        // Today's one generation is spent.
        canManualRefresh: false,
        refreshing: false,
      });
      expect(insertGeneratedMock).toHaveBeenCalledWith(
        {
          trainerId: "trainer-1",
          clientId: "client-1",
          coversDate: "2026-11-25",
          summary: LEGACY,
          model: "eu.anthropic.test-model",
          headline: WEEKLY.headline,
          areas: WEEKLY.areas,
          ask: WEEKLY.ask,
          weekOfProgramme: { week: 3, of: 8 },
          evidenceKey: KEY,
        },
        // Stored only while this request still holds the lease (PER-212).
        "token-1",
      );
      expect(loadEvidenceMock.mock.calls[0]?.[0]).toBe(SCOPE);
      expect(loadEvidenceMock.mock.calls[0]?.[1]).toBe("Europe/London");
      expect(generateSummaryMock.mock.calls[0]?.[1]).toEqual([
        "training",
        "calories",
      ]);
      expect(claimMock.mock.calls[0]?.[2]).toBe(SUMMARY_READ_TIMING.leaseMs);
      expect(releaseMock).toHaveBeenCalledWith(
        "trainer-1",
        "client-1",
        "token-1",
      );
      expect(recordMock).toHaveBeenCalledTimes(1);
      expect(auditClientDataReadMock).toHaveBeenCalledWith(
        expect.objectContaining({ dataCategory: "ai_summary" }),
      );
    });

    it("POST without a body takes the same read", async () => {
      const res = await call(post());
      expect(res.body.data.summary).toBe(LEGACY);
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
    });

    it("a lost insert (a row for today already exists) serves that row", async () => {
      insertGeneratedMock.mockResolvedValue("conflict");
      // The first read, the re-check after the claim, then the conflict's row.
      getLatestMock
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(TODAY());
      const res = await call(get());
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(res.body.data.canManualRefresh).toBe(false);
    });

    it.each(["workouts", "food"] as const)(
      "%s switched off before the claim: no AI call, lease released, generating",
      async (area) => {
        sharingNowMock.mockResolvedValue({ ...SCOPE.sharing, [area]: false });
        const res = await call(get());
        expect(res.body.data).toMatchObject({
          state: "generating",
          summary: null,
        });
        expect(sharingNowMock.mock.calls[0]?.[1]).toBe("rel-1");
        // The row lock is taken before the re-read, after the claim.
        expect(lockMock.mock.calls[0]?.[1]).toBe("rel-1");
        expect(lockMock.mock.invocationCallOrder[0]).toBeLessThan(
          sharingNowMock.mock.invocationCallOrder[0]!,
        );
        expect(claimMock.mock.invocationCallOrder[0]).toBeLessThan(
          lockMock.mock.invocationCallOrder[0]!,
        );
        expect(generateSummaryMock).not.toHaveBeenCalled();
        expect(insertGeneratedMock).not.toHaveBeenCalled();
        expect(releaseMock).toHaveBeenCalledWith(
          "trainer-1",
          "client-1",
          "token-1",
        );
        expect(recordMock).not.toHaveBeenCalled();
      },
    );

    it("a generation withdrawn mid-flight (an area switched off) is never shown or re-read: generating, lease released, usage recorded", async () => {
      insertGeneratedMock.mockResolvedValue("withdrawn");
      const res = await call(get());
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
      expect(res.body.data).toMatchObject({
        state: "generating",
        summary: null,
        headline: null,
        areas: [],
        canManualRefresh: false,
      });
      // Only the first read and the post-claim re-check: the conflict path's
      // re-read never runs.
      expect(getLatestMock).toHaveBeenCalledTimes(2);
      expect(releaseMock).toHaveBeenCalledWith(
        "trainer-1",
        "client-1",
        "token-1",
      );
      expect(recordMock).toHaveBeenCalledTimes(1);
    });

    it("after winning the lease, a summary a peer stored today is served: lease released, no AI call, no usage", async () => {
      getLatestMock.mockResolvedValueOnce(null).mockResolvedValueOnce(TODAY());
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        summary: "Cached summary text.",
        canManualRefresh: false,
      });
      expect(releaseMock).toHaveBeenCalledWith(
        "trainer-1",
        "client-1",
        "token-1",
      );
      expect(generateSummaryMock).not.toHaveBeenCalled();
      expect(recordMock).not.toHaveBeenCalled();
    });

    it("after winning the lease, a row whose evidence key now matches is kept: released, confirmed, Regenerate still offered", async () => {
      getLatestMock
        .mockResolvedValueOnce(row())
        .mockResolvedValueOnce(row({ evidenceKey: KEY }));
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        summary: "Cached summary text.",
        canManualRefresh: true,
        refreshing: false,
      });
      expect(releaseMock).toHaveBeenCalledTimes(1);
      expect(confirmMock).toHaveBeenCalledWith(
        "trainer-1",
        "client-1",
        "sum-1",
        "2026-11-25",
      );
      expect(generateSummaryMock).not.toHaveBeenCalled();
      expect(recordMock).not.toHaveBeenCalled();
    });

    it("a release failure on the re-check path never fails the response", async () => {
      getLatestMock.mockResolvedValueOnce(null).mockResolvedValueOnce(TODAY());
      releaseMock.mockRejectedValue(new Error("release down"));
      expect((await call(get())).status).toBe(200);
    });

    it("no evidence and no cache → no AI call and no summary (1.2.0 empty state)", async () => {
      loadEvidenceMock.mockResolvedValue({});
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        state: "ready",
        summary: null,
        weekOfProgramme: null,
      });
      expect(claimMock).not.toHaveBeenCalled();
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("no evidence but a programme → the programme week comes back", async () => {
      loadEvidenceMock.mockResolvedValue({ programme: { week: 1, of: 4 } });
      const res = await call(get());
      expect(res.body.data.weekOfProgramme).toEqual({ week: 1, of: 4 });
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });
  });

  describe("the shared cache and the regeneration rule", () => {
    it("a summary under 24 hours old is served without reading evidence", async () => {
      getLatestMock.mockResolvedValue(FRESH());
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        state: "ready",
        summary: "Cached summary text.",
        coversDate: "2026-11-24",
        generatedAt: "2026-11-25T20:00:00.000Z",
        headline: "Cached headline.",
        canManualRefresh: true,
        refreshing: false,
      });
      expect(loadEvidenceMock).not.toHaveBeenCalled();
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("a summary already generated today is served even on a manual refresh (daily cap)", async () => {
      getLatestMock.mockResolvedValue(TODAY());
      const res = await call(post({ manual: true }));
      expect(res.body.data.canManualRefresh).toBe(false);
      expect(loadEvidenceMock).not.toHaveBeenCalled();
      expect(countForUserTodayMock).not.toHaveBeenCalled();
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("an old summary whose evidence still matches is reused — no AI call", async () => {
      getLatestMock.mockResolvedValue(row({ evidenceKey: KEY }));
      const res = await call(get());
      expect(res.body.data.summary).toBe("Cached summary text.");
      // Evidence can still arrive today (a check-in, a late sync), so
      // Regenerate stays offered; with unchanged evidence it spends nothing.
      expect(res.body.data.canManualRefresh).toBe(true);
      expect(loadEvidenceMock).toHaveBeenCalledTimes(1);
      expect(generateSummaryMock).not.toHaveBeenCalled();
      // Kept today: recorded so the aggregate keeps showing it (1.2.0).
      expect(confirmMock).toHaveBeenCalledWith(
        "trainer-1",
        "client-1",
        "sum-1",
        "2026-11-25",
      );
      expect(claimMock).not.toHaveBeenCalled();
    });

    it("a failed keep-confirmation never fails the response", async () => {
      getLatestMock.mockResolvedValue(row({ evidenceKey: KEY }));
      confirmMock.mockRejectedValue(new Error("db down"));
      const res = await call(get());
      expect(res.status).toBe(200);
      expect(res.body.data.summary).toBe("Cached summary text.");
    });

    it("a fresh summary already kept today still offers Regenerate (evidence can arrive later today)", async () => {
      getLatestMock.mockResolvedValue(
        row({ ...FRESH(), confirmedCoversDate: "2026-11-25" }),
      );
      const res = await call(get());
      expect(res.body.data.canManualRefresh).toBe(true);
      countForUserTodayMock.mockResolvedValue(40);
      expect((await call(get())).body.data.canManualRefresh).toBe(false);
    });

    it("an old summary with new evidence is regenerated", async () => {
      getLatestMock.mockResolvedValue(row());
      const res = await call(get());
      expect(res.body.data.summary).toBe(LEGACY);
      expect(res.body.data.refreshing).toBe(false);
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
    });

    it("a row from before PER-156 (no evidence key) counts as stale", async () => {
      getLatestMock.mockResolvedValue(row({ evidenceKey: null }));
      await call(get());
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
    });

    it("a manual refresh skips the 24-hour wait when the evidence changed", async () => {
      getLatestMock.mockResolvedValue(FRESH());
      const res = await call(post({ manual: true }));
      expect(res.body.data.summary).toBe(LEGACY);
      expect(generateSummaryMock).toHaveBeenCalledTimes(1);
    });

    it("a manual refresh with unchanged evidence spends nothing", async () => {
      getLatestMock.mockResolvedValue(row({ ...FRESH(), evidenceKey: KEY }));
      const res = await call(post({ manual: true }));
      expect(generateSummaryMock).not.toHaveBeenCalled();
      expect(recordMock).not.toHaveBeenCalled();
      // …and keeps the button: a later check-in today could still change it.
      expect(res.body.data.canManualRefresh).toBe(true);
    });

    it("an old summary with no evidence left is kept, not blanked", async () => {
      getLatestMock.mockResolvedValue(row());
      loadEvidenceMock.mockResolvedValue({});
      const res = await call(get());
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(res.body.data.canManualRefresh).toBe(true);
      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("a cached row from before PER-115 returns its paragraph with no areas", async () => {
      getLatestMock.mockResolvedValue(
        row({ ...FRESH(), headline: null, areas: null, ask: null }),
      );
      const res = await call(get());
      expect(res.body.data.areas).toEqual([]);
      expect(res.body.data.summary).toBe("Cached summary text.");
    });

    it("canManualRefresh is false when the coach is at the daily ceiling", async () => {
      getLatestMock.mockResolvedValue(FRESH());
      countForUserTodayMock.mockResolvedValue(40);
      expect((await call(get())).body.data.canManualRefresh).toBe(false);
    });
  });

  describe("cost gates", () => {
    it("at the per-coach ceiling with no cache → 429 ai_daily_limit", async () => {
      countForUserTodayMock.mockResolvedValue(40);
      const res = await call(get());
      expect(res.status).toBe(429);
      expect(res.body).toEqual({ error: "ai_daily_limit" });
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("at the ceiling with a cache → the cached summary, recorded as shown today (1.2.0 aggregate)", async () => {
      getLatestMock.mockResolvedValue(row());
      countForUserTodayMock.mockResolvedValue(40);
      const res = await call(get());
      expect(res.status).toBe(200);
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(res.body.data.canManualRefresh).toBe(false);
      expect(confirmMock).toHaveBeenCalledWith(
        "trainer-1",
        "client-1",
        "sum-1",
        "2026-11-25",
      );
    });

    it("AI budget spent with no cache → 429 ai_budget_exhausted (#525)", async () => {
      aiBudget.allowed = false;
      const res = await call(get());
      expect(res.status).toBe(429);
      expect(res.body).toEqual({ error: "ai_budget_exhausted" });
      expect(aiBudget.calls.at(-1)?.[1]).toBe(
        "/trainers/me/clients/:clientId/ai-summary",
      );
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("AI budget spent with a cache → the cached summary", async () => {
      aiBudget.allowed = false;
      getLatestMock.mockResolvedValue(row());
      const res = await call(get());
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("a cache hit is served with the budget spent; only Regenerate is withdrawn", async () => {
      aiBudget.allowed = false;
      getLatestMock.mockResolvedValue(FRESH());
      const res = await call(get());
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(res.body.data.canManualRefresh).toBe(false);
      expect(loadEvidenceMock).not.toHaveBeenCalled();
      expect(claimMock).not.toHaveBeenCalled();
    });
  });

  describe("one AI call at a time (the lease)", () => {
    it("another request holds the lease and there is a cache → serve it, refreshing", async () => {
      claimMock.mockResolvedValue(null);
      getLatestMock.mockResolvedValue(row());
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        summary: "Cached summary text.",
        refreshing: true,
        canManualRefresh: false,
      });
      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("another request holds the lease and there is no cache → wait for its summary", async () => {
      Object.assign(SUMMARY_READ_TIMING, { pollMs: 1, peerWaitMs: 50 });
      claimMock.mockResolvedValue(null);
      getLatestMock
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValue(TODAY());
      const res = await call(get());
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(res.body.data.state).toBe("ready");
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });

    it("…and if it never arrives → state generating", async () => {
      Object.assign(SUMMARY_READ_TIMING, { pollMs: 1, peerWaitMs: 3 });
      claimMock.mockResolvedValue(null);
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        state: "generating",
        summary: null,
        weekOfProgramme: { week: 3, of: 8 },
      });
      expect(generateSummaryMock).not.toHaveBeenCalled();
    });
  });

  describe("failures and the timeout fallback", () => {
    it("AI failure with no cache → 503 ai_unavailable with the facts; usage recorded, lease released, nothing stored", async () => {
      generateSummaryMock.mockRejectedValue(
        new ClientSummaryUnavailableError("down"),
      );
      const res = await call(get());
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: "ai_unavailable", facts: EVIDENCE });
      expect(insertGeneratedMock).not.toHaveBeenCalled();
      expect(recordMock).toHaveBeenCalledTimes(1);
      expect(releaseMock).toHaveBeenCalledTimes(1);
    });

    it("AI failure with a cache → the cached summary", async () => {
      getLatestMock.mockResolvedValue(row());
      generateSummaryMock.mockRejectedValue(
        new ClientSummaryUnavailableError("down"),
      );
      const res = await call(get());
      expect(res.status).toBe(200);
      expect(res.body.data.summary).toBe("Cached summary text.");
      expect(res.body.data.canManualRefresh).toBe(true);
      expect(confirmMock).toHaveBeenCalledTimes(1);
    });

    it("a slow generation with a cache → the cached summary straight away, refreshing; the new one is stored when it lands", async () => {
      Object.assign(SUMMARY_READ_TIMING, { inlineWaitMs: 5 });
      getLatestMock.mockResolvedValue(row());
      let land!: (v: unknown) => void;
      generateSummaryMock.mockImplementation(
        () => new Promise((r) => (land = r)),
      );
      const res = await call(get());
      expect(res.body.data).toMatchObject({
        summary: "Cached summary text.",
        refreshing: true,
      });
      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(insertGeneratedMock).not.toHaveBeenCalled();
      land(WEEKLY);
      await vi.waitFor(() => expect(releaseMock).toHaveBeenCalledTimes(1));
      expect(insertGeneratedMock).toHaveBeenCalledTimes(1);
    });

    it("an unexpected error with no cache → 500", async () => {
      insertGeneratedMock.mockRejectedValue(new Error("db down"));
      expect((await call(get())).status).toBe(500);
      expect(releaseMock).toHaveBeenCalledTimes(1);
    });

    it("an unexpected error with a cache → 500, not hidden", async () => {
      getLatestMock.mockResolvedValue(row());
      insertGeneratedMock.mockRejectedValue(new Error("db down"));
      expect((await call(get())).status).toBe(500);
    });

    it("usage-log, lease-release and read-audit failures never fail the response", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      recordMock.mockRejectedValue(new Error("log down"));
      releaseMock.mockRejectedValue(new Error("release down"));
      auditClientDataReadMock.mockRejectedValue(new Error("audit down"));
      const res = await call(get());
      expect(res.status).toBe(200);
      expect(res.body.data.summary).toBe(LEGACY);
      expect(errorSpy).toHaveBeenCalled();
      recordMock.mockRejectedValue("not an error");
      expect((await call(post({}))).status).toBe(200);
      errorSpy.mockRestore();
    });
  });
});
