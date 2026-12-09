import { afterEach, describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() => vi.fn());
vi.mock("../api/coachApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/coachApi")>()),
  coachFetch: (...a: unknown[]) => coachFetch(...a),
}));

const { coachCheckoutStatus, startCoachCheckout } =
  await import("../api/coachCheckout");
const { fetchLiveTierPricing } = await import("@/lib/tierPricing");

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("coach checkout client", () => {
  it("sends only the tier, cadence and attempt id", async () => {
    coachFetch.mockResolvedValue({ ok: true, url: "https://stripe.test/cs" });
    await expect(
      startCoachCheckout({ tier: "coach", cadence: "annual", attemptId: "a1" }),
    ).resolves.toBe("https://stripe.test/cs");
    expect(coachFetch).toHaveBeenCalledWith("/coach-checkout", {
      method: "POST",
      body: JSON.stringify({
        tier: "coach",
        cadence: "annual",
        attempt_id: "a1",
      }),
    });
  });

  it("reads the status of the caller's Session", async () => {
    const data = {
      status: "completed",
      tier: "coach",
      cadence: "annual",
      accessReady: true,
    };
    coachFetch.mockResolvedValue({ ok: true, data });
    await expect(coachCheckoutStatus("cs/1")).resolves.toEqual(data);
    expect(coachFetch).toHaveBeenCalledWith("/coach-checkout/cs%2F1/status");
  });
});

describe("fetchLiveTierPricing", () => {
  it("keys valid rows by tier and drops malformed ones", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [
                { tierName: "coach", priceMonthly: 59.99, priceYearly: 499.99 },
                { tierName: "broken", priceMonthly: "x", priceYearly: null },
              ],
            }),
          ),
      ),
    );
    await expect(fetchLiveTierPricing()).resolves.toEqual({
      coach: {
        monthly: 59.99,
        annual: 499.99,
        monthlySource: "api",
        annualSource: "api",
      },
    });
  });

  it("throws when the catalogue cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    await expect(fetchLiveTierPricing()).rejects.toThrow();
  });
});
