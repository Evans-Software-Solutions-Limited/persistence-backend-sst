/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /subscriptions/me/management through the real handler and the real
 * RevenueCat client, with `fetch` stubbed: never live RevenueCat or Stripe.
 * The live plan row (what the page's Subscription row shows) is stubbed.
 */

type PlanSource = {
  id: string;
  tierName: string;
  externalSubscriptionId: string | null;
  paymentStatus: string | null;
  expiresAt: Date | null;
  cancelledAt: Date | null;
};
const planSource = vi.hoisted(() => ({
  // Default: a RevenueCat-mirrored Coach Pro plan for whoever asks.
  find: vi.fn(
    async (userId: string): Promise<PlanSource | null> => ({
      id: "row-1",
      tierName: "coach_pro",
      externalSubscriptionId: `rc_${userId}`,
      paymentStatus: "active",
      expiresAt: null,
      cancelledAt: null,
    }),
  ),
}));
vi.mock("../../../repositories/subscriptionRepository", () => ({
  SubscriptionRepository: vi.fn().mockImplementation(function () {
    return { findLivePlanSource: planSource.find };
  }),
}));

vi.mock("@persistence/api-utils/env", () => ({
  getEnv: vi.fn((name: string) => {
    const map: Record<string, string> = {
      REVENUECAT_API_KEY: "sk_test_key",
      REVENUECAT_PROJECT_ID: "proj_123",
    };
    if (!(name in map)) throw new Error(`Missing env ${name}`);
    return map[name];
  }),
}));

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  // The bearer token is the user id, so tests can sign in as anyone.
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader?.startsWith("Bearer ")) return null;
    return { sub: authHeader.slice(7), iat: 0, exp: 9999999999 };
  }),
  requireAuth: (ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  },
  getUser: vi.fn((ctx: any) => ctx.user),
}));

import { subscriptionsManagementHandler } from "../subscriptionsManagementHandler";

const DAY_MS = 86_400_000;

function item(over: Record<string, unknown> = {}) {
  return {
    gives_access: true,
    auto_renewal_status: "will_renew",
    current_period_starts_at: Date.now() - DAY_MS,
    current_period_ends_at: Date.now() + 29 * DAY_MS,
    store: "app_store",
    management_url: "https://apps.apple.com/account/subscriptions",
    entitlements: { items: [{ lookup_key: "coach_pro" }] },
    ...over,
  };
}

function stubRevenueCat(body: unknown, status = 200) {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function get(
  token: string | null = "coach-1",
  path = "/subscriptions/me/management",
) {
  const res = await subscriptionsManagementHandler.handle(
    new Request(`http://localhost${path}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );
  return { status: res.status, body: (await res.json()) as { data: unknown } };
}

describe("GET /subscriptions/me/management", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    planSource.find.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it("needs a signed-in user", async () => {
    const fetchMock = stubRevenueCat({ items: [item()] });
    expect((await get(null)).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the caller's own management link and store", async () => {
    const fetchMock = stubRevenueCat({ items: [item()] });
    expect(await get()).toEqual({
      status: 200,
      body: {
        data: {
          managementUrl: "https://apps.apple.com/account/subscriptions",
          store: "app_store",
        },
        webPlan: null,
      },
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://api.revenuecat.com/v2/projects/proj_123/customers/coach-1/subscriptions",
    );
    expect(init?.headers).toEqual({ Authorization: "Bearer sk_test_key" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("only ever reads the token's user, never one named in the request", async () => {
    const fetchMock = stubRevenueCat({ items: [item()] });
    await get("coach-1", "/subscriptions/me/management?userId=coach-2");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/customers/coach-1/");
    expect(fetchMock.mock.calls[0][0]).not.toContain("coach-2");
    expect(planSource.find).toHaveBeenCalledWith("coach-1");
  });

  it("links the subscription that matches the coach plan the row shows", async () => {
    stubRevenueCat({
      items: [
        item({
          store: "play_store",
          management_url: "https://play.google.com/store/account/subscriptions",
          entitlements: { items: [{ lookup_key: "coach_pro" }] },
        }),
      ],
    });
    expect((await get()).body.data).toEqual({
      managementUrl: "https://play.google.com/store/account/subscriptions",
      store: "play_store",
    });
  });

  it("a granted coach plan beside an athlete subscription is null", async () => {
    // Voucher (or founding grant) coach plan; the athlete pays for Premium.
    for (const externalSubscriptionId of [
      "business_voucher_v1",
      "founding_g1",
      null,
    ]) {
      planSource.find.mockResolvedValueOnce({
        id: "row-1",
        tierName: "coach_pro",
        externalSubscriptionId,
        paymentStatus: "active",
        expiresAt: null,
        cancelledAt: null,
      });
      const fetchMock = stubRevenueCat({
        items: [
          item({
            management_url: "https://apps.apple.com/account/subscriptions",
            entitlements: { items: [{ lookup_key: "premium" }] },
          }),
        ],
      });
      expect((await get()).body).toEqual({ data: null, webPlan: null });
      // Not a RevenueCat plan: RevenueCat isn't even asked.
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it("a RevenueCat plan with only an athlete subscription is null", async () => {
    stubRevenueCat({
      items: [item({ entitlements: { items: [{ lookup_key: "premium" }] } })],
    });
    expect((await get()).body).toEqual({ data: null, webPlan: null });
  });

  it("with both subscriptions, the coach plan's one is picked", async () => {
    stubRevenueCat({
      items: [
        item({
          store: "app_store",
          management_url: "https://apps.apple.com/account/subscriptions",
          entitlements: { items: [{ lookup_key: "premium_plus" }] },
        }),
        item({
          store: "rc_billing",
          management_url: "https://pay.rev.cat/manage/coach",
          entitlements: { items: [{ lookup_key: "coach_pro" }] },
        }),
      ],
    });
    expect((await get()).body.data).toEqual({
      managementUrl: "https://pay.rev.cat/manage/coach",
      store: "rc_billing",
    });
  });

  it("another user's rc_ mirror never counts as the caller's", async () => {
    planSource.find.mockResolvedValueOnce({
      id: "row-1",
      tierName: "coach_pro",
      externalSubscriptionId: "rc_coach-2",
      paymentStatus: "active",
      expiresAt: null,
      cancelledAt: null,
    });
    const fetchMock = stubRevenueCat({ items: [item()] });
    expect((await get("coach-1")).body).toEqual({ data: null, webPlan: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a plan bought by card on the website is described, not linked", async () => {
    const fetchMock = stubRevenueCat({ items: [item()] });
    const plan = {
      id: "row-1",
      tierName: "coach_pro",
      externalSubscriptionId: "sub_123",
      paymentStatus: "active",
      expiresAt: new Date("2027-03-03T12:00:00Z"),
      cancelledAt: null,
    };
    planSource.find.mockResolvedValueOnce(plan);
    expect((await get()).body).toEqual({
      data: null,
      webPlan: {
        id: "row-1",
        periodEndsAt: "2027-03-03T12:00:00.000Z",
        cancelled: false,
        pastDue: false,
      },
    });

    planSource.find.mockResolvedValueOnce({
      ...plan,
      paymentStatus: "past_due",
      expiresAt: null,
      cancelledAt: new Date("2027-02-01T12:00:00Z"),
    });
    expect((await get()).body).toEqual({
      data: null,
      webPlan: {
        id: "row-1",
        periodEndsAt: null,
        cancelled: true,
        pastDue: true,
      },
    });
    expect(planSource.find).toHaveBeenCalledWith("coach-1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("no live plan is null", async () => {
    planSource.find.mockResolvedValueOnce(null);
    const fetchMock = stubRevenueCat({ items: [item()] });
    expect((await get()).body).toEqual({ data: null, webPlan: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips subscriptions without access, and malformed entitlements", async () => {
    stubRevenueCat({
      items: [
        item({
          entitlements: {
            items: [{}, { lookup_key: 7 }, { lookup_key: "premium" }],
          },
        }),
        item({
          gives_access: false,
          store: "stripe",
          management_url: "https://billing.stripe.com/p/session/old",
        }),
        item({
          store: "rc_billing",
          management_url: "https://pay.rev.cat/manage/abc",
        }),
      ],
    });
    expect((await get()).body.data).toEqual({
      managementUrl: "https://pay.rev.cat/manage/abc",
      store: "rc_billing",
    });
  });

  it("is null with no active subscription, or no usable link", async () => {
    stubRevenueCat({ items: [] });
    expect((await get()).body).toEqual({ data: null, webPlan: null });

    stubRevenueCat({
      items: [
        item({ management_url: null }),
        item({ management_url: "javascript:alert(1)" }),
        item({ management_url: "not a url" }),
        item({ management_url: "http://apps.apple.com/account/subscriptions" }),
        item({ entitlements: { items: [{ lookup_key: "unknown" }] } }),
      ],
    });
    expect((await get()).body).toEqual({ data: null, webPlan: null });

    stubRevenueCat({ nothing: true });
    expect((await get()).body).toEqual({ data: null, webPlan: null });
  });

  it('a failed plan read is an error, never "no plan"', async () => {
    planSource.find.mockRejectedValueOnce(new Error("db down"));
    const { status, body } = await get();
    expect(status).toBe(500);
    expect(body).not.toHaveProperty("webPlan");
    expect(JSON.stringify(body)).not.toContain("db down");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("db down"));
  });

  it("a RevenueCat failure returns null, not an error", async () => {
    stubRevenueCat({ message: "down" }, 503);
    expect(await get()).toEqual({
      status: 200,
      body: { data: null, webPlan: null },
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("503"));

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      }),
    );
    expect(await get()).toEqual({
      status: 200,
      body: { data: null, webPlan: null },
    });
    expect(warn).toHaveBeenLastCalledWith(expect.stringContaining("timed out"));
  });
});
