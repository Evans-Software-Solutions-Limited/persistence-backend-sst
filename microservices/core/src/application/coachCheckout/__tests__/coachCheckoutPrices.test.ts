import { beforeEach, describe, expect, it, vi } from "vitest";

const retrieve = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<unknown>>(),
);
vi.mock("../../stripe/stripeClient", () => ({
  getStripe: () => ({ prices: { retrieve } }),
}));

import {
  CoachPriceError,
  resolveCoachPrice,
  toMinorUnits,
} from "../coachCheckoutPrices";
import type { CoachTierRow } from "../../repositories/coachCheckoutRepository";

const TIER: CoachTierRow = {
  tierName: "coach_pro",
  displayName: "Coach Pro",
  priceMonthly: "99.99",
  priceYearly: "839.99",
  currency: "GBP",
  stripePriceIdMonthly: "price_m",
  stripePriceIdYearly: "price_y",
};

const price = (over: Record<string, unknown> = {}) => ({
  id: "price_m",
  active: true,
  unit_amount: 9999,
  currency: "gbp",
  recurring: { interval: "month", interval_count: 1 },
  ...over,
});

beforeEach(() => {
  retrieve.mockReset();
});

describe("toMinorUnits", () => {
  it("converts catalogue decimals without float drift", () => {
    expect(toMinorUnits("18.99")).toBe(1899);
    expect(toMinorUnits("289.99")).toBe(28999);
  });
  it.each([null, "0", "-1", "abc"])("rejects %s", (value) => {
    expect(toMinorUnits(value)).toBeNull();
  });
});

describe("resolveCoachPrice", () => {
  it("returns the monthly Price when Stripe matches the catalogue", async () => {
    retrieve.mockResolvedValue(price());
    await expect(resolveCoachPrice(TIER, "monthly")).resolves.toEqual({
      priceId: "price_m",
      amountMinor: 9999,
      currency: "gbp",
    });
    expect(retrieve).toHaveBeenCalledWith("price_m");
  });

  it("uses the yearly column and interval for annual", async () => {
    retrieve.mockResolvedValue(
      price({
        id: "price_y",
        unit_amount: 83999,
        recurring: { interval: "year" },
      }),
    );
    await expect(resolveCoachPrice(TIER, "annual")).resolves.toMatchObject({
      priceId: "price_y",
      amountMinor: 83999,
    });
  });

  it("refuses a tier with no Stripe Price id, without asking Stripe", async () => {
    await expect(
      resolveCoachPrice({ ...TIER, stripePriceIdMonthly: null }, "monthly"),
    ).rejects.toBeInstanceOf(CoachPriceError);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("refuses a tier with no annual price", async () => {
    await expect(
      resolveCoachPrice({ ...TIER, priceYearly: null }, "annual"),
    ).rejects.toThrow("no catalogue price");
  });

  it.each([
    ["an inactive Price", { active: false }],
    ["a different amount", { unit_amount: 7999 }],
    ["another currency", { currency: "usd" }],
    ["the wrong interval", { recurring: { interval: "year" } }],
    ["a one-off Price", { recurring: null }],
    [
      "a three-monthly Price",
      { recurring: { interval: "month", interval_count: 3 } },
    ],
  ])("refuses %s", async (_label, over) => {
    retrieve.mockResolvedValue(price(over));
    await expect(resolveCoachPrice(TIER, "monthly")).rejects.toBeInstanceOf(
      CoachPriceError,
    );
  });

  it("defaults a missing currency to GBP", async () => {
    retrieve.mockResolvedValue(price());
    await expect(
      resolveCoachPrice({ ...TIER, currency: null }, "monthly"),
    ).resolves.toMatchObject({ currency: "gbp" });
  });

  it("lets a Stripe error through", async () => {
    retrieve.mockRejectedValue(new Error("No such price"));
    await expect(resolveCoachPrice(TIER, "monthly")).rejects.toThrow(
      "No such price",
    );
  });
});
