import { readFileSync } from "node:fs";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type Stripe from "stripe";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@persistence/db/schema";

vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));

import { getDb } from "@persistence/db/client";
import { handleSubscriptionCreated } from "../../stripe/eventHandlers/subscriptionCreated";
import { hasActiveCoachSubscription } from "../../entitlement/coachSubscriptionGuard";
import { CoachCheckoutRepository } from "../../repositories/coachCheckoutRepository";

/**
 * The web coach checkout against a real Postgres, with the PRODUCTION
 * `get_user_subscription` / `update_subscription_limits` functions and trigger
 * read from the migrations (not reimplemented):
 *
 *  - the webhook turns a paid coach checkout into a live `user_subscriptions`
 *    row, the role trigger makes the account `personal_trainer`, and the
 *    workspace check (`hasActiveCoachSubscription`) lets it in;
 *  - a replayed event changes nothing;
 *  - the checkout's refusals are real WHERE clauses.
 */

const migration = (name: string) =>
  readFileSync(
    new URL(`../../../../../../supabase/migrations/${name}`, import.meta.url),
    "utf8",
  );
const fn = (source: string, name: string) => {
  const start = source.indexOf(`CREATE OR REPLACE FUNCTION ${name}(`);
  const end = source.indexOf("$$ LANGUAGE plpgsql", start);
  return source.slice(start, source.indexOf(";", end) + 1);
};

const COACH = "00000000-0000-4000-8000-0000000000c1";
const OTHER = "00000000-0000-4000-8000-0000000000c2";

let pg: PGlite;
beforeAll(async () => {
  pg = await PGlite.create();
});
afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  vi.mocked(getDb).mockReturnValue(drizzle(pg, { schema }) as never);
  await pg.exec(`
    CREATE TYPE user_role AS ENUM ('user','personal_trainer','physiotherapist','admin');
    CREATE TABLE profiles (
      id uuid PRIMARY KEY, email text, role text, deleted_at timestamptz,
      subscription_id uuid
    );
    CREATE TABLE subscription_tiers (
      id uuid DEFAULT gen_random_uuid(),
      tier_name text PRIMARY KEY, display_name text NOT NULL, description text,
      price_monthly numeric(10,2) NOT NULL, price_yearly numeric(10,2),
      currency text DEFAULT 'GBP', features jsonb DEFAULT '{}',
      workout_limit integer, ai_access boolean DEFAULT false,
      ai_workout_limit integer DEFAULT 0, gym_buddy_access boolean DEFAULT false,
      gym_buddy_can_create_workouts boolean DEFAULT false,
      gym_buddy_can_suggest_workouts boolean DEFAULT false,
      trainer_client_limit integer, is_trainer_tier boolean DEFAULT false,
      analytics_access boolean DEFAULT false, export_access boolean DEFAULT false,
      is_active boolean DEFAULT true,
      stripe_price_id_monthly text, stripe_price_id_yearly text
    );
    CREATE TABLE user_subscriptions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL, tier_name text NOT NULL, currency text,
      payment_status text NOT NULL, starts_at timestamptz, expires_at timestamptz,
      cancelled_at timestamptz, trial_ends_at timestamptz, billing_cycle text,
      next_billing_date timestamptz, external_subscription_id text,
      metadata jsonb, created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );
    CREATE UNIQUE INDEX user_subscriptions_active_unique ON user_subscriptions (user_id)
      WHERE payment_status IN ('active', 'pending', 'trialing', 'past_due');
    CREATE UNIQUE INDEX user_subscriptions_external_id_unique
      ON user_subscriptions (external_subscription_id)
      WHERE external_subscription_id IS NOT NULL;
    CREATE TABLE subscription_limits (
      user_id uuid, limit_type text, limit_value integer,
      current_count integer DEFAULT 0, reset_date timestamptz,
      updated_at timestamptz, PRIMARY KEY (user_id, limit_type)
    );
    INSERT INTO subscription_tiers
      (tier_name, display_name, price_monthly, price_yearly, workout_limit,
       trainer_client_limit, is_trainer_tier, is_active,
       stripe_price_id_monthly, stripe_price_id_yearly) VALUES
      ('free', 'Free', 0, NULL, 3, NULL, false, true, NULL, NULL),
      ('premium', 'Premium', 4.99, 39.99, NULL, NULL, false, true, 'price_p_m', 'price_p_y'),
      ('coach', 'Coach', 59.99, 499.99, NULL, 15, true, true, 'price_c_m', 'price_c_y'),
      ('coach_pro', 'Coach Pro', 99.99, 839.99, NULL, 30, true, false, NULL, NULL);
    INSERT INTO profiles (id, email, role) VALUES
      ('${COACH}', 'coach@example.test', 'user'),
      ('${OTHER}', 'other@example.test', 'user');
  `);
  const core = migration("002_functions_and_triggers.sql");
  const subs = migration("004_subscriptions_and_roles.sql");
  await pg.exec(fn(core, "get_user_subscription"));
  await pg.exec(fn(subs, "update_subscription_limits"));
  await pg.exec(fn(subs, "trigger_update_subscription_limits"));
  await pg.exec(
    "CREATE TRIGGER update_subscription_limits_trigger AFTER INSERT OR UPDATE ON user_subscriptions FOR EACH ROW EXECUTE FUNCTION trigger_update_subscription_limits()",
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const now = () => Math.floor(Date.now() / 1000);

/** The `customer.subscription.created` a paid coach checkout produces. */
function coachSubscriptionCreated(
  userId = COACH,
  tier = "coach",
  id = "sub_coach_1",
): Stripe.Event {
  return {
    id: `evt_${id}`,
    type: "customer.subscription.created",
    data: {
      object: {
        id,
        customer: "cus_1",
        status: "active",
        created: now(),
        trial_end: null,
        items: { data: [{ current_period_end: now() + 365 * 86_400 }] },
        // Exactly what coachCheckoutHandler stamps in subscription_data.
        metadata: {
          supabase_user_id: userId,
          tier_name: tier,
          billing_cycle: "yearly",
          cadence: "annual",
          channel: "coach_web",
        },
      },
    },
  } as unknown as Stripe.Event;
}

const role = async (id: string) =>
  (
    await pg.query<{ role: string }>(
      "SELECT role FROM profiles WHERE id = $1",
      [id],
    )
  ).rows[0]?.role;

const rows = async (id: string) =>
  (
    await pg.query<{
      tier_name: string;
      billing_cycle: string;
      payment_status: string;
    }>(
      "SELECT tier_name, billing_cycle, payment_status FROM user_subscriptions WHERE user_id = $1",
      [id],
    )
  ).rows;

describe("webhook grant", () => {
  it("writes the coach row, makes the account a coach and opens the workspace", async () => {
    expect(await hasActiveCoachSubscription(COACH)).toBe(false);
    await handleSubscriptionCreated(coachSubscriptionCreated());
    expect(await rows(COACH)).toEqual([
      { tier_name: "coach", billing_cycle: "yearly", payment_status: "active" },
    ]);
    expect(await role(COACH)).toBe("personal_trainer");
    expect(await hasActiveCoachSubscription(COACH)).toBe(true);
    // Nobody else is touched.
    expect(await role(OTHER)).toBe("user");
    expect(await hasActiveCoachSubscription(OTHER)).toBe(false);
  });

  it("is idempotent when Stripe replays the event", async () => {
    await handleSubscriptionCreated(coachSubscriptionCreated());
    await handleSubscriptionCreated(coachSubscriptionCreated());
    expect(await rows(COACH)).toHaveLength(1);
    expect(await role(COACH)).toBe("personal_trainer");
  });
});

describe("CoachCheckoutRepository.eligibility", () => {
  const repo = new CoachCheckoutRepository();
  const insert = (
    tier: string,
    status: string,
    external: string,
    expires = "now() + interval '20 days'",
    source: string | null = null,
  ) =>
    pg.exec(`INSERT INTO user_subscriptions
      (user_id, tier_name, payment_status, expires_at, external_subscription_id, metadata)
      VALUES ('${COACH}', '${tier}', '${status}', ${expires}, '${external}',
        ${source ? `'{"source":"${source}"}'` : "NULL"})`);
  const status = async (external: string) =>
    (
      await pg.query<{ payment_status: string }>(
        "SELECT payment_status FROM user_subscriptions WHERE external_subscription_id = $1",
        [external],
      )
    ).rows[0]?.payment_status;
  const LAPSED = "now() - interval '1 day'";

  it("lets an ordinary account buy", async () => {
    expect(await repo.eligibility(COACH)).toBeNull();
  });

  it("refuses a missing, deleted or admin account", async () => {
    expect(await repo.eligibility("00000000-0000-4000-8000-0000000000ff")).toBe(
      "account_ineligible",
    );
    await pg.exec(
      `UPDATE profiles SET deleted_at = now() WHERE id = '${COACH}'`,
    );
    expect(await repo.eligibility(COACH)).toBe("account_ineligible");
    await pg.exec(
      `UPDATE profiles SET deleted_at = NULL, role = 'admin' WHERE id = '${COACH}'`,
    );
    expect(await repo.eligibility(COACH)).toBe("account_ineligible");
  });

  it("refuses a live store subscription, even a coach one", async () => {
    await insert("coach", "active", `rc_${COACH}`);
    expect(await repo.eligibility(COACH)).toBe("store_subscription");
  });

  it("refuses an account already on a web coach plan", async () => {
    await handleSubscriptionCreated(coachSubscriptionCreated());
    expect(await repo.eligibility(COACH)).toBe("already_coach");
  });

  it("refuses another live paid plan", async () => {
    await insert("premium", "active", "sub_premium");
    expect(await repo.eligibility(COACH)).toBe("active_subscription");
  });

  it.each(["administrative_grant", "business_voucher"])(
    "releases a lapsed %s still marked live, then lets them buy and be granted",
    async (source) => {
      await insert("premium", "active", "founding_1", LAPSED, source);
      expect(await repo.eligibility(COACH)).toBeNull();
      expect(await status("founding_1")).toBe("expired");
      // The slot is free: the webhook can now write the coach row.
      await handleSubscriptionCreated(coachSubscriptionCreated());
      expect(await role(COACH)).toBe("personal_trainer");
      expect(await hasActiveCoachSubscription(COACH)).toBe(true);
    },
  );

  it("never touches a grant that is still running", async () => {
    await insert(
      "premium",
      "active",
      "founding_2",
      undefined,
      "administrative_grant",
    );
    expect(await repo.eligibility(COACH)).toBe("active_subscription");
    expect(await status("founding_2")).toBe("active");
  });

  it("refuses a lapsed Stripe row (its renewal may be late) and leaves it alone", async () => {
    await insert("premium", "active", "sub_late", LAPSED);
    expect(await repo.eligibility(COACH)).toBe("active_subscription");
    expect(await status("sub_late")).toBe("active");
  });

  it("refuses a lapsed store row as a store subscription", async () => {
    await insert("premium", "active", `rc_${COACH}`, LAPSED, "revenuecat");
    expect(await repo.eligibility(COACH)).toBe("store_subscription");
    expect(await status(`rc_${COACH}`)).toBe("active");
  });

  it("refuses a live free row, which would also hold the slot", async () => {
    await insert("free", "active", "free_1", "NULL");
    expect(await repo.eligibility(COACH)).toBe("active_subscription");
  });

  it("only releases this account's rows", async () => {
    await pg.exec(`INSERT INTO user_subscriptions
      (user_id, tier_name, payment_status, expires_at, external_subscription_id, metadata)
      VALUES ('${OTHER}', 'premium', 'active', ${LAPSED}, 'founding_other', '{"source":"administrative_grant"}')`);
    expect(await repo.eligibility(COACH)).toBeNull();
    expect(await status("founding_other")).toBe("active");
  });

  it("lets a lapsed plan buy again", async () => {
    await insert("premium", "cancelled", "sub_old", "now() - interval '1 day'");
    await pg.exec(
      `INSERT INTO user_subscriptions (user_id, tier_name, payment_status, expires_at, external_subscription_id)
       VALUES ('${COACH}', 'coach', 'expired', now() - interval '1 day', 'rc_old')`,
    );
    expect(await repo.eligibility(COACH)).toBeNull();
  });
});

describe("CoachCheckoutRepository.findCoachTier", () => {
  const repo = new CoachCheckoutRepository();

  it("reads an active coach tier from the catalogue", async () => {
    expect(await repo.findCoachTier("coach")).toEqual({
      tierName: "coach",
      displayName: "Coach",
      priceMonthly: "59.99",
      priceYearly: "499.99",
      currency: "GBP",
      stripePriceIdMonthly: "price_c_m",
      stripePriceIdYearly: "price_c_y",
    });
  });

  it.each(["premium", "coach_pro", "nope"])(
    "answers null for %s (consumer, inactive or unknown)",
    async (tier) => {
      expect(await repo.findCoachTier(tier)).toBeNull();
    },
  );
});
