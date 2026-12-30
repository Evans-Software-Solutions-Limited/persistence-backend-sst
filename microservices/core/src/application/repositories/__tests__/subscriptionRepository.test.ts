/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@persistence/db/client", () => ({
  getDb: vi.fn(),
}));

import { getDb } from "@persistence/db/client";

function makeSelectChain(resolvedValue: unknown) {
  // Two shapes: select().from().where().limit() (findByExternalId)
  // and select().from().where().orderBy().limit() (findMostRecentForUser).
  // Both terminal `limit()` calls resolve to the same array of rows, so
  // we wire one chain that returns itself for non-terminal links.
  const chain: any = {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(resolvedValue),
        orderBy: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue(resolvedValue),
        }),
      }),
    }),
  };
  return chain;
}

function makeInsertChain(resolvedValue: unknown) {
  return {
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue(resolvedValue),
    }),
  };
}

function makeUpdateChain(resolvedValue: unknown) {
  return {
    set: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(resolvedValue),
      }),
    }),
  };
}

const fakeRow = {
  id: "00000000-0000-0000-0000-000000000001",
  userId: "user-1",
  tierName: "premium",
  currency: "GBP",
  paymentStatus: "active",
  startsAt: new Date("2026-01-01T00:00:00Z"),
  expiresAt: new Date("2026-02-01T00:00:00Z"),
  cancelledAt: null,
  trialEndsAt: null,
  billingCycle: "monthly",
  nextBillingDate: new Date("2026-02-01T00:00:00Z"),
  externalSubscriptionId: "sub_test_123",
  metadata: { stripe_customer_id: "cus_test" },
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};

describe("SubscriptionRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("findLivePlanSource", () => {
    it("returns the latest live plan row and where it came from", async () => {
      const row = {
        id: "row-1",
        tierName: "coach_pro",
        externalSubscriptionId: "rc_user-1",
        paymentStatus: "active",
        expiresAt: null,
        cancelledAt: null,
      };
      const limit = vi.fn().mockResolvedValue([row]);
      const orderBy = vi.fn().mockReturnValue({ limit });
      const where = vi.fn().mockReturnValue({ orderBy });
      const select = vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({ where }),
      });
      (getDb as any).mockReturnValue({ select });

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      expect(
        await new SubscriptionRepository().findLivePlanSource("user-1"),
      ).toEqual(row);
      expect(Object.keys(select.mock.calls[0][0])).toEqual([
        "id",
        "tierName",
        "externalSubscriptionId",
        "paymentStatus",
        "expiresAt",
        "cancelledAt",
      ]);
      expect(limit).toHaveBeenCalledWith(1);

      // Scoped to the user, and only a live row (any source).
      const rendered = new PgDialect()
        .sqlToQuery(where.mock.calls[0][0])
        .sql.toLowerCase();
      expect(rendered).toContain('"user_id" = $1');
      expect(rendered).toContain('"payment_status" in');
      expect(rendered).toContain('"expires_at" > now()');
      expect(rendered).not.toContain("left(");
    });

    it("returns null with no live plan", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      });
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      expect(
        await new SubscriptionRepository().findLivePlanSource("user-1"),
      ).toBeNull();
    });
  });

  describe("findLiveStoreSubscription", () => {
    it("returns the latest live rc_ row and renders the store/live predicates", async () => {
      const row = {
        id: "store-1",
        tierName: "premium",
        expiresAt: new Date("2026-10-01T00:00:00Z"),
      };
      const where = vi.fn().mockReturnValue({
        orderBy: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([row]),
        }),
      });
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({ where }),
        }),
      });

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      expect(
        await new SubscriptionRepository().findLiveStoreSubscription("user-1"),
      ).toEqual(row);

      const rendered = new PgDialect()
        .sqlToQuery(where.mock.calls[0][0])
        .sql.toLowerCase();
      expect(rendered).toContain('"user_id" = $1');
      expect(rendered).toContain('"payment_status" in');
      expect(rendered).toContain('"expires_at" > now()');
      expect(rendered).toContain(
        'left("user_subscriptions"."external_subscription_id", 3) = \'rc_\'',
      );
    });

    it("uses the shared live predicate so an expired rc_ row is excluded", async () => {
      const where = vi.fn().mockReturnValue({
        orderBy: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      });
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({ where }),
        }),
      });

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      await expect(
        new SubscriptionRepository().findLiveStoreSubscription("user-1"),
      ).resolves.toBeNull();
      const rendered = new PgDialect()
        .sqlToQuery(where.mock.calls[0][0])
        .sql.toLowerCase();
      expect(rendered).toContain('"expires_at" is null');
      expect(rendered).toContain('"expires_at" > now()');
    });

    it("returns null when there is no live store row", async () => {
      (getDb as any).mockReturnValue({
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      });
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      expect(
        await new SubscriptionRepository().findLiveStoreSubscription("user-1"),
      ).toBeNull();
    });
  });

  describe("userExists", () => {
    it("returns true when a profile row matches the id", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([{ id: "user-1" }])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      expect(await repo.userExists("user-1")).toBe(true);
    });

    it("returns false when no profile matches", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      expect(await repo.userExists("nobody")).toBe(false);
    });

    function mockRejectingSelect(err: unknown) {
      return {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockRejectedValue(err),
            }),
          }),
        }),
      };
    }

    it("returns false (not throw) for an invalid-uuid cast error (22P02)", async () => {
      (getDb as any).mockReturnValue(
        mockRejectingSelect(
          Object.assign(new Error("invalid input syntax for type uuid"), {
            code: "22P02",
          }),
        ),
      );

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      expect(await repo.userExists("not-a-uuid")).toBe(false);
    });

    it("returns false for an invalid-uuid error surfaced by message only (driver dropped the code)", async () => {
      (getDb as any).mockReturnValue(
        // No `code` — force the message-regex fallback branch.
        mockRejectingSelect(new Error("invalid input syntax for type uuid: x")),
      );

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      expect(await repo.userExists("not-a-uuid")).toBe(false);
    });

    it("RETHROWS a transient DB error (so the webhook 500s and RevenueCat retries — not silent entitlement loss)", async () => {
      (getDb as any).mockReturnValue(
        mockRejectingSelect(
          Object.assign(new Error("connection terminated"), {
            code: "ETIMEDOUT",
          }),
        ),
      );

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      await expect(repo.userExists("real-user")).rejects.toThrow(
        "connection terminated",
      );
    });
  });

  describe("findByExternalId", () => {
    it("returns the row when an external_subscription_id matches", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([fakeRow])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findByExternalId("sub_test_123");
      expect(result).toEqual(fakeRow);
    });

    it("returns null when no row matches", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findByExternalId("sub_missing");
      expect(result).toBeNull();
    });
  });

  describe("findByIdForUser", () => {
    it("returns the row when both id AND userId match", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([fakeRow])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findByIdForUser(
        "00000000-0000-0000-0000-000000000001",
        "user-1",
      );
      expect(result).toEqual(fakeRow);
    });

    it("returns null when no row matches the (id, userId) pair", async () => {
      // covers BOTH the "id doesn't exist" case AND the "id exists but
      // belongs to a different user" case — the row scope is enforced
      // at the SQL layer via the AND clause.
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findByIdForUser(
        "00000000-0000-0000-0000-000000000999",
        "user-other",
      );
      expect(result).toBeNull();
    });
  });

  describe("findMostRecentForUser", () => {
    it("returns the most recent row for a user", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([fakeRow])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findMostRecentForUser("user-1");
      expect(result).toEqual(fakeRow);
    });

    it("returns null when the user has no subscriptions", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findMostRecentForUser("user-fresh");
      expect(result).toBeNull();
    });
  });

  describe("insert", () => {
    it("returns the inserted row", async () => {
      const mockDb = {
        insert: vi.fn().mockReturnValue(makeInsertChain([fakeRow])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.insert({
        userId: "user-1",
        tierName: "premium",
        externalSubscriptionId: "sub_test_123",
      });
      expect(result).toEqual(fakeRow);
    });

    it("throws when the insert returns no rows (sanity guard)", async () => {
      const mockDb = {
        insert: vi.fn().mockReturnValue(makeInsertChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      await expect(
        repo.insert({
          userId: "user-1",
          tierName: "premium",
        }),
      ).rejects.toThrow(/no rows for user user-1/);
    });
  });

  describe("updateById", () => {
    it("returns the updated row, with updatedAt bumped", async () => {
      const updated = { ...fakeRow, paymentStatus: "cancelled" };
      const mockDb = {
        update: vi.fn().mockReturnValue(makeUpdateChain([updated])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.updateById(fakeRow.id, {
        paymentStatus: "cancelled",
      });
      expect(result?.paymentStatus).toBe("cancelled");
      // The `set()` call should include an `updatedAt` Date — verify via
      // the mock's call args. set is the first link in the update chain.
      const updateMock = mockDb.update.mock.results[0]?.value as {
        set: ReturnType<typeof vi.fn>;
      };
      expect(updateMock.set).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentStatus: "cancelled",
          updatedAt: expect.any(Date),
        }),
      );
    });

    it("returns null when no row matched the id", async () => {
      const mockDb = {
        update: vi.fn().mockReturnValue(makeUpdateChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);

      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.updateById("missing-id", {
        paymentStatus: "cancelled",
      });
      expect(result).toBeNull();
    });
  });

  // ─── findForUser + pure helpers (slice 2 — GET /subscriptions/me) ──

  describe("normaliseRole", () => {
    it("passes through the three trainer/admin enum values", async () => {
      const { normaliseRole } = await import("../subscriptionRepository");
      expect(normaliseRole("personal_trainer")).toBe("personal_trainer");
      expect(normaliseRole("physiotherapist")).toBe("physiotherapist");
      expect(normaliseRole("admin")).toBe("admin");
    });

    it("defaults to 'user' for null / unknown roles", async () => {
      const { normaliseRole } = await import("../subscriptionRepository");
      expect(normaliseRole(null)).toBe("user");
      expect(normaliseRole(undefined)).toBe("user");
      expect(normaliseRole("user")).toBe("user");
      expect(normaliseRole("something_else")).toBe("user");
    });
  });

  describe("normaliseBillingCycle", () => {
    it("passes through monthly/yearly, returns null for anything else", async () => {
      const { normaliseBillingCycle } =
        await import("../subscriptionRepository");
      expect(normaliseBillingCycle("monthly")).toBe("monthly");
      expect(normaliseBillingCycle("yearly")).toBe("yearly");
      expect(normaliseBillingCycle(null)).toBeNull();
      expect(normaliseBillingCycle(undefined)).toBeNull();
      expect(normaliseBillingCycle("weird")).toBeNull();
    });
  });

  describe("resolveScheduledChange", () => {
    it("returns null when metadata is null or missing the marker", async () => {
      const { resolveScheduledChange } =
        await import("../subscriptionRepository");
      expect(await resolveScheduledChange(null)).toBeNull();
      expect(await resolveScheduledChange({})).toBeNull();
      expect(await resolveScheduledChange({ other: "field" })).toBeNull();
    });

    it("returns null when the marker shape is malformed", async () => {
      const { resolveScheduledChange } =
        await import("../subscriptionRepository");
      expect(
        await resolveScheduledChange({ scheduled_change: null }),
      ).toBeNull();
      expect(
        await resolveScheduledChange({
          scheduled_change: { next_tier_name: 123, effective_at: "x" },
        }),
      ).toBeNull();
      expect(
        await resolveScheduledChange({
          scheduled_change: { next_tier_name: "premium", effective_at: "" },
        }),
      ).toBeNull();
      expect(
        await resolveScheduledChange({
          scheduled_change: { next_tier_name: "", effective_at: "2026-01-01" },
        }),
      ).toBeNull();
      // also covers the "scheduled_change is a string, not object" path
      expect(
        await resolveScheduledChange({
          scheduled_change: "not-an-object",
        }),
      ).toBeNull();
    });

    it("resolves the next display name from subscription_tiers when the marker is well-formed", async () => {
      const mockDb = {
        select: vi
          .fn()
          .mockReturnValue(makeSelectChain([{ displayName: "Basic" }])),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { resolveScheduledChange } =
        await import("../subscriptionRepository");
      const result = await resolveScheduledChange({
        scheduled_change: {
          next_tier_name: "premium",
          effective_at: "2026-03-01T00:00:00Z",
        },
      });
      expect(result).toEqual({
        nextTierName: "premium",
        nextDisplayName: "Basic",
        effectiveAt: "2026-03-01T00:00:00Z",
      });
    });

    it("returns null when the referenced tier doesn't exist in the catalog", async () => {
      const mockDb = {
        select: vi.fn().mockReturnValue(makeSelectChain([])),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { resolveScheduledChange } =
        await import("../subscriptionRepository");
      const result = await resolveScheduledChange({
        scheduled_change: {
          next_tier_name: "ghost_tier",
          effective_at: "2026-03-01T00:00:00Z",
        },
      });
      expect(result).toBeNull();
    });
  });

  describe("findForUser", () => {
    // Helper: a programmable mock that returns different query results
    // in sequence. findForUser issues 2–3 SELECTs (profile, sub+tier,
    // optional free-tier fallback or scheduled-change resolver lookup).
    function makeSequentialSelectMock(responses: unknown[][]) {
      const select = vi.fn();
      for (const response of responses) {
        select.mockImplementationOnce(() => ({
          from: () => ({
            where: () => ({
              limit: async () => response,
              orderBy: () => ({
                limit: async () => response,
              }),
            }),
            innerJoin: () => ({
              where: () => ({
                orderBy: () => ({
                  limit: async () => response,
                }),
              }),
            }),
          }),
        }));
      }
      return select;
    }

    it("returns null when the profile row doesn't exist (schema corruption)", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          [], // profile lookup → empty
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-missing");
      expect(result).toBeNull();
    });

    it("returns the joined shape when a sub row exists (paid tier, no scheduled change)", async () => {
      const subStartsAt = new Date("2026-01-01T00:00:00Z");
      const subExpiresAt = new Date("2026-02-01T00:00:00Z");
      const mockDb = {
        select: makeSequentialSelectMock([
          // profile slice
          [
            {
              role: "user",
              hasUsedUserTrial: true,
              hasUsedTrainerTrial: false,
            },
          ],
          // sub join
          [
            {
              subscriptionId: "us_uuid",
              tierName: "premium",
              paymentStatus: "active",
              billingCycle: "monthly",
              startsAt: subStartsAt,
              expiresAt: subExpiresAt,
              cancelledAt: null,
              trialEndsAt: null,
              externalSubscriptionId: "sub_test",
              metadata: null,
              tierDisplayName: "Premium",
              tierDescription: "Unlimited",
              workoutLimit: null,
              aiAccess: true,
              aiWorkoutLimit: 6,
              gymBuddyAccess: true,
              trainerClientLimit: null,
              isTrainerTier: false,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-1");
      expect(result).toMatchObject({
        subscriptionId: "us_uuid",
        tierName: "premium",
        paymentStatus: "active",
        billingCycle: "monthly",
        startsAt: subStartsAt.toISOString(),
        expiresAt: subExpiresAt.toISOString(),
        cancelledAt: null,
        trialEndsAt: null,
        externalSubscriptionId: "sub_test",
        tierDisplayName: "Premium",
        aiAccess: true,
        gymBuddyAccess: true,
        isTrainerTier: false,
        role: "user",
        hasUsedUserTrial: true,
        hasUsedTrainerTrial: false,
        isEligibleForUserTrial: false,
        isEligibleForTrainerTrial: true,
        scheduledChange: null,
      });
    });

    it("synthesises the free-tier shape when no sub row exists", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          // profile
          [
            {
              role: "user",
              hasUsedUserTrial: false,
              hasUsedTrainerTrial: false,
            },
          ],
          // sub join → empty
          [],
          // free-tier fallback
          [
            {
              id: "tier-uuid",
              tierName: "free",
              displayName: "Free",
              description: null,
              workoutLimit: 5,
              aiAccess: false,
              aiWorkoutLimit: 0,
              gymBuddyAccess: false,
              trainerClientLimit: null,
              isTrainerTier: false,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-fresh");
      expect(result).toMatchObject({
        subscriptionId: null,
        tierName: "free",
        paymentStatus: "active",
        billingCycle: null,
        expiresAt: null,
        cancelledAt: null,
        trialEndsAt: null,
        externalSubscriptionId: null,
        tierDisplayName: "Free",
        tierDescription: null,
        workoutLimit: 5,
        aiAccess: false,
        aiWorkoutLimit: 0,
        gymBuddyAccess: false,
        isTrainerTier: false,
        role: "user",
        hasUsedUserTrial: false,
        hasUsedTrainerTrial: false,
        isEligibleForUserTrial: true,
        isEligibleForTrainerTrial: true,
        scheduledChange: null,
      });
      // startsAt is synthesised — accept any valid ISO string
      expect(typeof result?.startsAt).toBe("string");
      expect(Date.parse(result!.startsAt)).not.toBeNaN();
    });

    it("treats a lapsed (cancelled + expired) trainer as free — no stale entitlement", async () => {
      // The liveSubscriptionFilter on the sub-join means a trainer whose
      // most-recent row is cancelled-AND-past-expiry (or expired-trialing)
      // matches NO live row, so the join returns empty and we synthesise free.
      // (A cancelled row still inside its grace window WOULD match — that's the
      // cancelled-grace branch, covered by the liveSubscriptionFilter SQL
      // tests.) Without the filter this would return the stale trainer tier
      // (isTrainerTier: true) and keep coach mode enabled after the lapse.
      const mockDb = {
        select: makeSequentialSelectMock([
          // profile slice — note the user's role is still personal_trainer
          [
            {
              role: "personal_trainer",
              hasUsedUserTrial: true,
              hasUsedTrainerTrial: true,
            },
          ],
          // sub join → empty: the cancelled row is filtered out by the
          // live-status WHERE clause.
          [],
          // free-tier fallback
          [
            {
              id: "tier-uuid",
              tierName: "free",
              displayName: "Free",
              description: null,
              workoutLimit: 5,
              aiAccess: false,
              aiWorkoutLimit: 0,
              gymBuddyAccess: false,
              trainerClientLimit: null,
              isTrainerTier: false,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("lapsed-trainer");
      expect(result).toMatchObject({
        subscriptionId: null,
        tierName: "free",
        isTrainerTier: false,
        trainerClientLimit: null,
        // role still reflects profiles.role — entitlement is what changes
        role: "personal_trainer",
      });
    });

    it("throws when the free tier is missing from the catalog (deploy misconfig)", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          [
            {
              role: "user",
              hasUsedUserTrial: false,
              hasUsedTrainerTrial: false,
            },
          ],
          [],
          [], // free-tier fallback → empty
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      await expect(repo.findForUser("user-fresh")).rejects.toThrow(
        /free.*not found/i,
      );
    });

    it("resolves a scheduled-change marker to its joined display name", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          // profile
          [
            {
              role: "user",
              hasUsedUserTrial: true,
              hasUsedTrainerTrial: false,
            },
          ],
          // sub with scheduled_change in metadata
          [
            {
              subscriptionId: "us_uuid",
              tierName: "premium",
              paymentStatus: "active",
              billingCycle: "monthly",
              startsAt: new Date("2026-01-01"),
              expiresAt: new Date("2026-02-01"),
              cancelledAt: null,
              trialEndsAt: null,
              externalSubscriptionId: "sub_X",
              metadata: {
                scheduled_change: {
                  next_tier_name: "premium",
                  effective_at: "2026-02-01T00:00:00.000Z",
                },
              },
              tierDisplayName: "Premium",
              tierDescription: null,
              workoutLimit: null,
              aiAccess: true,
              aiWorkoutLimit: 6,
              gymBuddyAccess: true,
              trainerClientLimit: null,
              isTrainerTier: false,
            },
          ],
          // scheduled-change lookup
          [{ displayName: "Basic" }],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-1");
      expect(result?.scheduledChange).toEqual({
        nextTierName: "premium",
        nextDisplayName: "Basic",
        effectiveAt: "2026-02-01T00:00:00.000Z",
      });
    });

    it("defensively coerces null/unknown role to 'user'", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          [
            {
              role: null,
              hasUsedUserTrial: null,
              hasUsedTrainerTrial: null,
            },
          ],
          [
            {
              subscriptionId: "us_uuid",
              tierName: "premium",
              paymentStatus: "trialing",
              billingCycle: "monthly",
              startsAt: new Date("2026-01-01"),
              expiresAt: null,
              cancelledAt: null,
              trialEndsAt: new Date("2026-01-08"),
              externalSubscriptionId: "sub_X",
              metadata: {},
              tierDisplayName: "Premium",
              tierDescription: null,
              workoutLimit: null,
              aiAccess: null,
              aiWorkoutLimit: null,
              gymBuddyAccess: null,
              trainerClientLimit: null,
              isTrainerTier: null,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-1");
      expect(result?.role).toBe("user");
      expect(result?.aiAccess).toBe(false);
      expect(result?.gymBuddyAccess).toBe(false);
      expect(result?.aiWorkoutLimit).toBe(0);
      expect(result?.isTrainerTier).toBe(false);
      expect(result?.hasUsedUserTrial).toBe(false);
      expect(result?.hasUsedTrainerTrial).toBe(false);
      expect(result?.isEligibleForUserTrial).toBe(true);
      expect(result?.isEligibleForTrainerTrial).toBe(true);
    });

    it("round-trips string-typed timestamps through `new Date(value)` (Drizzle pre-parse paths)", async () => {
      // Drizzle normally hands back Date instances for `timestamp` columns,
      // but reflection through Postgres connection-string adapters / Neon
      // serverless responses can yield ISO strings. The toIsoString helper
      // has a string-input branch (`new Date(value)`) that this exercises.
      const mockDb = {
        select: makeSequentialSelectMock([
          [
            {
              role: "user",
              hasUsedUserTrial: false,
              hasUsedTrainerTrial: false,
            },
          ],
          [
            {
              subscriptionId: "us_uuid",
              tierName: "premium",
              paymentStatus: "active",
              billingCycle: "monthly",
              startsAt: "2026-01-01T00:00:00.000Z", // STRING
              expiresAt: "2026-02-01T00:00:00.000Z", // STRING
              cancelledAt: null,
              trialEndsAt: null,
              externalSubscriptionId: "sub_X",
              metadata: null,
              tierDisplayName: "Premium",
              tierDescription: null,
              workoutLimit: null,
              aiAccess: true,
              aiWorkoutLimit: 6,
              gymBuddyAccess: true,
              trainerClientLimit: null,
              isTrainerTier: false,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-1");
      expect(result?.startsAt).toBe("2026-01-01T00:00:00.000Z");
      expect(result?.expiresAt).toBe("2026-02-01T00:00:00.000Z");
    });

    it("collapses unparseable string timestamps to empty/null on the wire", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          [
            {
              role: "user",
              hasUsedUserTrial: false,
              hasUsedTrainerTrial: false,
            },
          ],
          [
            {
              subscriptionId: "us_uuid",
              tierName: "premium",
              paymentStatus: "active",
              billingCycle: "monthly",
              startsAt: "garbage", // unparseable string
              expiresAt: "also garbage",
              cancelledAt: null,
              trialEndsAt: null,
              externalSubscriptionId: null,
              metadata: null,
              tierDisplayName: "Premium",
              tierDescription: null,
              workoutLimit: null,
              aiAccess: true,
              aiWorkoutLimit: 6,
              gymBuddyAccess: true,
              trainerClientLimit: null,
              isTrainerTier: false,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-1");
      // toIsoString returns "" for unparseable → toOptionalIsoString
      // converts "" to null for expiresAt; startsAt stays as "".
      expect(result?.startsAt).toBe("");
      expect(result?.expiresAt).toBeNull();
    });

    it("falls back to 'pending' paymentStatus when the column is null", async () => {
      const mockDb = {
        select: makeSequentialSelectMock([
          [
            {
              role: "personal_trainer",
              hasUsedUserTrial: false,
              hasUsedTrainerTrial: true,
            },
          ],
          [
            {
              subscriptionId: "us_uuid",
              tierName: "individual_trainer",
              paymentStatus: null,
              billingCycle: "monthly",
              startsAt: new Date("2026-01-01"),
              expiresAt: null,
              cancelledAt: null,
              trialEndsAt: null,
              externalSubscriptionId: null,
              metadata: null,
              tierDisplayName: "Individual Trainer (Pro)",
              tierDescription: null,
              workoutLimit: null,
              aiAccess: true,
              aiWorkoutLimit: 6,
              gymBuddyAccess: true,
              trainerClientLimit: 10,
              isTrainerTier: true,
            },
          ],
        ]),
      };
      (getDb as any).mockReturnValue(mockDb);
      const { SubscriptionRepository } =
        await import("../subscriptionRepository");
      const repo = new SubscriptionRepository();
      const result = await repo.findForUser("user-trainer");
      expect(result?.paymentStatus).toBe("pending");
      expect(result?.role).toBe("personal_trainer");
      expect(result?.isTrainerTier).toBe(true);
      expect(result?.isEligibleForTrainerTrial).toBe(false);
    });
  });

  // The mocked getDb chain ignores the WHERE, so behavioural tests above can't
  // prove the resolver excludes expired rows. Render the predicate's SQL to
  // guard it directly (cf. the PgDialect pattern in streakRepository.test).
  describe("liveSubscriptionFilter", () => {
    it("requires a live payment status AND a non-expired (or null) expiry", async () => {
      const { liveSubscriptionFilter } =
        await import("../subscriptionRepository");
      const { sql, params } = new PgDialect().sqlToQuery(
        liveSubscriptionFilter() as never,
      );
      const normalised = sql.toLowerCase();
      // Live-status set is still applied…
      expect(normalised).toContain("payment_status");
      expect(params).toEqual(
        expect.arrayContaining(["active", "pending", "trialing", "past_due"]),
      );
      // …AND the expiry guard mirrors the DB get_user_subscription() filter,
      // so an expired-but-still-'trialing' row no longer reads as live.
      expect(normalised).toContain("expires_at");
      expect(normalised).toContain("is null");
      expect(normalised).toContain("now()");
    });

    it("includes cancelled subscriptions inside their grace window (not-yet-expired)", async () => {
      const { liveSubscriptionFilter } =
        await import("../subscriptionRepository");
      const { sql, params } = new PgDialect().sqlToQuery(
        liveSubscriptionFilter() as never,
      );
      // The cancelled-grace branch: a `cancelled` row with a future expiry is
      // still live (mirrors the DB's cancelled-but-not-yet-expired clause), so
      // a user keeps their tier until the period they paid for lapses.
      expect(params).toContain("cancelled");
      // `is not null` guards the grace branch — a cancelled row with no expiry
      // gets no open-ended grace.
      expect(sql.toLowerCase()).toContain("is not null");
    });
  });
});

describe("findStripeSubscriptionIdsForUser", () => {
  beforeEach(() => vi.clearAllMocks());

  function makeWhereResolvingChain(rows: unknown) {
    // select().from().where() resolves directly (no limit/orderBy).
    return {
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(rows),
      }),
    };
  }

  it("returns every non-empty external id for the user", async () => {
    const mockDb = {
      select: vi
        .fn()
        .mockReturnValue(
          makeWhereResolvingChain([
            { externalId: "sub_a" },
            { externalId: "sub_b" },
            { externalId: "rc_user-1" },
          ]),
        ),
    };
    (getDb as any).mockReturnValue(mockDb);

    const { SubscriptionRepository } =
      await import("../subscriptionRepository");
    const ids =
      await new SubscriptionRepository().findStripeSubscriptionIdsForUser(
        "user-1",
      );
    expect(ids).toEqual(["sub_a", "sub_b", "rc_user-1"]);
  });

  it("filters out null / empty external ids", async () => {
    const mockDb = {
      select: vi
        .fn()
        .mockReturnValue(
          makeWhereResolvingChain([
            { externalId: "sub_a" },
            { externalId: null },
            { externalId: "" },
          ]),
        ),
    };
    (getDb as any).mockReturnValue(mockDb);

    const { SubscriptionRepository } =
      await import("../subscriptionRepository");
    const ids =
      await new SubscriptionRepository().findStripeSubscriptionIdsForUser(
        "user-1",
      );
    expect(ids).toEqual(["sub_a"]);
  });
});

it("takes the shared user lock before retiring expired voucher rows", async () => {
  const where = vi.fn().mockResolvedValue(undefined);
  const update = vi
    .fn()
    .mockReturnValue({ set: vi.fn().mockReturnValue({ where }) });
  const execute = vi.fn().mockResolvedValue(undefined);
  const transaction = { execute, update };
  vi.mocked(getDb).mockReturnValue({
    transaction: async (run: (tx: unknown) => Promise<void>) =>
      run(transaction),
  } as any);
  const { SubscriptionRepository } = await import("../subscriptionRepository");
  await new SubscriptionRepository().expireLapsedBusinessVouchers("user-1");
  const lock = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
  expect(lock.sql).toContain("pg_advisory_xact_lock");
  expect(lock.params).toEqual(["subscription_user_user-1"]);
  expect(execute.mock.invocationCallOrder[0]).toBeLessThan(
    update.mock.invocationCallOrder[0],
  );
  expect(where).toHaveBeenCalledTimes(1);
});
