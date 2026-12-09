import { beforeEach, describe, expect, it, vi } from "vitest";

const USER = "00000000-0000-4000-8000-000000000031";

const authMocks = vi.hoisted(() => ({
  user: vi.fn<(...args: unknown[]) => Promise<{ sub: string } | null>>(),
  identity: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: authMocks.user,
}));
vi.mock("../../account/supabaseAdminClient", () => ({
  getAuthUserIdentity: authMocks.identity,
}));

const stripeMocks = vi.hoisted(() => ({
  create: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  retrieve: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("../../stripe/stripeClient", () => ({
  getStripe: () => ({
    checkout: {
      sessions: { create: stripeMocks.create, retrieve: stripeMocks.retrieve },
    },
  }),
}));

const priceMock = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<unknown>>(),
);
vi.mock("../coachCheckoutPrices", () => ({
  resolveCoachPrice: (...args: unknown[]) => priceMock(...args),
}));

const repoMocks = vi.hoisted(() => ({
  eligibility: vi.fn<(...args: unknown[]) => Promise<string | null>>(),
  findCoachTier: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("../../repositories/coachCheckoutRepository", () => ({
  CoachCheckoutRepository: class {
    eligibility = repoMocks.eligibility;
    findCoachTier = repoMocks.findCoachTier;
  },
}));

const coachMock = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<boolean>>(),
);
vi.mock("../../entitlement/coachSubscriptionGuard", () => ({
  hasActiveCoachSubscription: coachMock,
}));

import { resetRateLimits } from "../../leads/rateLimit";
import { coachCheckoutHandler } from "../coachCheckoutHandler";

interface Handler {
  handle: (request: Request) => Promise<Response>;
}
const app = coachCheckoutHandler as unknown as Handler;

const TIER = {
  tierName: "coach",
  displayName: "Coach",
  priceMonthly: "59.99",
  priceYearly: "499.99",
  currency: "GBP",
  stripePriceIdMonthly: "price_coach_m",
  stripePriceIdYearly: "price_coach_y",
};

function checkout(body: unknown, ip = "203.0.113.9") {
  return app.handle(
    new Request("http://localhost/coach-checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
        authorization: "Bearer token",
      },
      body: JSON.stringify(body),
    }),
  );
}

function status(sessionId: string) {
  return app.handle(
    new Request(`http://localhost/coach-checkout/${sessionId}/status`, {
      headers: {
        authorization: "Bearer token",
        "x-forwarded-for": "198.51.100.2",
      },
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimits();
  vi.stubEnv("WEB_ORIGIN", "https://example.test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  authMocks.user.mockResolvedValue({ sub: USER });
  authMocks.identity.mockResolvedValue({
    id: USER,
    email: "coach@example.test",
    emailConfirmedAt: "2026-12-09",
  });
  repoMocks.eligibility.mockResolvedValue(null);
  repoMocks.findCoachTier.mockResolvedValue(TIER);
  priceMock.mockResolvedValue({
    priceId: "price_coach_y",
    amountMinor: 49999,
    currency: "gbp",
  });
  stripeMocks.create.mockResolvedValue({
    id: "cs_1",
    url: "https://checkout.stripe.test/cs_1",
  });
  coachMock.mockResolvedValue(false);
});

describe("POST /coach-checkout", () => {
  it("creates a subscription Session priced from the server catalogue", async () => {
    const res = await checkout({
      tier: "coach",
      cadence: "annual",
      attempt_id: "a-1",
      // Anything else the browser sends is ignored, never priced from.
      price: "price_cheap",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      url: "https://checkout.stripe.test/cs_1",
    });
    expect(repoMocks.findCoachTier).toHaveBeenCalledWith("coach");
    expect(priceMock).toHaveBeenCalledWith(TIER, "annual");
    const [params, options] = stripeMocks.create.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({
      mode: "subscription",
      payment_method_types: ["card"],
      customer_email: "coach@example.test",
      client_reference_id: USER,
      line_items: [{ price: "price_coach_y", quantity: 1 }],
      success_url:
        "https://example.test/coach/join/done?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "https://example.test/coach/join?cancelled=1",
      subscription_data: {
        metadata: {
          supabase_user_id: USER,
          tier_name: "coach",
          billing_cycle: "yearly",
          cadence: "annual",
          channel: "coach_web",
        },
      },
      metadata: { channel: "coach_web", supabase_user_id: USER, tier: "coach" },
    });
    // No trial: pay first.
    expect(params.subscription_data).not.toHaveProperty("trial_period_days");
    expect(options).toEqual({
      idempotencyKey: `coach-checkout:${USER}:coach:annual:a-1`,
    });
  });

  it("writes billing_cycle monthly for a monthly plan", async () => {
    await checkout({ tier: "individual_trainer", cadence: "monthly" });
    const [params] = stripeMocks.create.mock.calls[0] as [
      { subscription_data: { metadata: Record<string, string> } },
    ];
    expect(params.subscription_data.metadata.billing_cycle).toBe("monthly");
  });

  it("refuses without a sign-in", async () => {
    authMocks.user.mockResolvedValue(null);
    const res = await checkout({ tier: "coach", cadence: "monthly" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "auth_required" });
    expect(stripeMocks.create).not.toHaveBeenCalled();
  });

  it("refuses an unverified email", async () => {
    authMocks.identity.mockResolvedValue({
      id: USER,
      email: "coach@example.test",
      emailConfirmedAt: null,
    });
    const res = await checkout({ tier: "coach", cadence: "monthly" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      ok: false,
      error: "email_not_verified",
    });
  });

  it("answers 503 when the identity cannot be read", async () => {
    authMocks.identity.mockRejectedValue(new Error("down"));
    const res = await checkout({ tier: "coach", cadence: "monthly" });
    expect(res.status).toBe(503);
  });

  it.each([
    [{ tier: "premium", cadence: "monthly" }, "invalid_tier"],
    [{ tier: "coach", cadence: "weekly" }, "invalid_cadence"],
  ])("refuses %j with %s", async (body, error) => {
    const res = await checkout(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error });
    expect(repoMocks.eligibility).not.toHaveBeenCalled();
  });

  it.each([
    ["store_subscription", 409],
    ["already_coach", 409],
    ["active_subscription", 409],
    ["account_ineligible", 403],
  ] as const)(
    "refuses %s with %i before Stripe is asked",
    async (code, http) => {
      repoMocks.eligibility.mockResolvedValue(code);
      const res = await checkout({ tier: "coach", cadence: "monthly" });
      expect(res.status).toBe(http);
      expect(await res.json()).toEqual({ ok: false, error: code });
      expect(repoMocks.eligibility).toHaveBeenCalledWith(USER);
      expect(priceMock).not.toHaveBeenCalled();
      expect(stripeMocks.create).not.toHaveBeenCalled();
    },
  );

  it("refuses a coach tier the catalogue does not sell", async () => {
    repoMocks.findCoachTier.mockResolvedValue(null);
    const res = await checkout({ tier: "coach_pro", cadence: "monthly" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid_tier" });
  });

  it("answers plan_unavailable when the Price cannot be verified", async () => {
    priceMock.mockRejectedValue(new Error("no Stripe Price id"));
    const res = await checkout({ tier: "coach", cadence: "monthly" });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "plan_unavailable" });
    expect(stripeMocks.create).not.toHaveBeenCalled();
  });

  it("answers 503 when Stripe fails or returns no url", async () => {
    stripeMocks.create.mockRejectedValueOnce(new Error("boom"));
    expect((await checkout({ tier: "coach", cadence: "monthly" })).status).toBe(
      503,
    );
    stripeMocks.create.mockResolvedValueOnce({ id: "cs_2", url: null });
    expect((await checkout({ tier: "coach", cadence: "monthly" })).status).toBe(
      503,
    );
  });

  it("limits one account to five attempts a minute", async () => {
    for (let i = 0; i < 5; i += 1) {
      // A different IP each time: the account limit still holds.
      expect(
        (await checkout({ tier: "coach", cadence: "monthly" }, `10.0.0.${i}`))
          .status,
      ).toBe(200);
    }
    const res = await checkout(
      { tier: "coach", cadence: "monthly" },
      "10.0.1.1",
    );
    expect(res.status).toBe(429);
  });

  it("limits one IP to ten attempts a minute", async () => {
    authMocks.user.mockImplementation(async () => ({
      sub: `user-${Math.random()}`,
    }));
    for (let i = 0; i < 10; i += 1) {
      await checkout({ tier: "coach", cadence: "monthly" });
    }
    const res = await checkout({ tier: "coach", cadence: "monthly" });
    expect(res.status).toBe(429);
  });
});

describe("GET /coach-checkout/:sessionId/status", () => {
  const session = (over: Record<string, unknown> = {}) => ({
    id: "cs_1",
    status: "complete",
    metadata: {
      channel: "coach_web",
      supabase_user_id: USER,
      tier: "coach",
      cadence: "annual",
    },
    ...over,
  });

  it("reports access ready once the coach plan is live", async () => {
    stripeMocks.retrieve.mockResolvedValue(session());
    coachMock.mockResolvedValue(true);
    const res = await status("cs_1");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      ok: true,
      data: {
        status: "completed",
        tier: "coach",
        cadence: "annual",
        accessReady: true,
      },
    });
    expect(coachMock).toHaveBeenCalledWith(USER);
  });

  it("is completed but not ready before the webhook lands", async () => {
    stripeMocks.retrieve.mockResolvedValue(session());
    const body = (await (await status("cs_1")).json()) as {
      data: { accessReady: boolean };
    };
    expect(body.data.accessReady).toBe(false);
  });

  it.each([
    ["open", "open"],
    ["expired", "expired"],
  ])("maps a %s Session and never checks access", async (stripe, ours) => {
    stripeMocks.retrieve.mockResolvedValue(session({ status: stripe }));
    const body = (await (await status("cs_1")).json()) as {
      data: { status: string; accessReady: boolean };
    };
    expect(body.data).toMatchObject({ status: ours, accessReady: false });
    expect(coachMock).not.toHaveBeenCalled();
  });

  it("hides another rail's or another account's Session", async () => {
    stripeMocks.retrieve.mockResolvedValueOnce(
      session({ metadata: { channel: "blc", supabase_user_id: USER } }),
    );
    expect((await status("cs_1")).status).toBe(404);
    stripeMocks.retrieve.mockResolvedValueOnce(
      session({
        metadata: { channel: "coach_web", supabase_user_id: "someone-else" },
      }),
    );
    expect((await status("cs_1")).status).toBe(404);
  });

  it("answers 404 for an unknown Session and 503 for a Stripe blip", async () => {
    stripeMocks.retrieve.mockRejectedValueOnce({ statusCode: 404 });
    expect((await status("cs_x")).status).toBe(404);
    stripeMocks.retrieve.mockRejectedValueOnce(new Error("timeout"));
    expect((await status("cs_x")).status).toBe(503);
  });

  it("needs a sign-in", async () => {
    authMocks.user.mockResolvedValue(null);
    expect((await status("cs_1")).status).toBe(401);
    expect(stripeMocks.retrieve).not.toHaveBeenCalled();
  });
});
