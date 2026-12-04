/**
 * The staging demo seed against the repo's REAL schema: every migration in
 * supabase/migrations applied to PGlite (Supabase stubbed by
 * supabaseStubs.ts), so the real CHECKs, foreign keys and triggers run —
 * handle_new_user, the registration analytics event, the PR trigger, the
 * trainer slot limit, the subscription role sync, the target-history
 * trigger, form-version immutability and the push-notification trigger.
 *
 * Proves: seeding twice writes no duplicates; the owner's own rows (records,
 * targets, water, habits, sessions, usage counters) are never left changed; a
 * real non-coach subscription is refused; reset leaves no demo row anywhere
 * and restores the owner's role and subscription.
 */

import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OWNER_SUBSCRIPTION_ID } from "../builder";
import { EXERCISE_SLOTS, SLOTS } from "../catalog";
import { DEMO_ID_LIKE } from "../ids";
import { DemoSeedError, resetDemo, seedDemo, type DemoDb } from "../runner";
import { applyRealMigrations } from "./supabaseStubs";

const extensions = { pg_trgm, pgcrypto, uuid_ossp };
const SYSTEM = "00000000-0000-0000-0000-000000000000";
const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "44444444-4444-4444-8444-444444444444";
const OWNER_EMAIL = "Owner@Example.com";
const NOW = new Date("2026-12-03T10:00:00Z");
const DEMO = `'${DEMO_ID_LIKE}'`;

let migrated: Blob;
let migrationCount = 0;
let pg: PGlite;
let db: DemoDb;

async function count(q: string, params: unknown[] = []): Promise<number> {
  const r = await pg.query<{ n: number }>(
    `select count(*)::int as n from (${q}) x`,
    params,
  );
  return r.rows[0]!.n;
}

const rows = async (q: string, params: unknown[] = []) =>
  (await pg.query(q, params)).rows;

const signUp = (id: string, email: string, name: string) =>
  pg.query(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
     values ($1, $2, 'authenticated', 'authenticated', $3, '', '{}', $4, now(), now(), '', '', '', '')`,
    [SYSTEM, id, email, JSON.stringify({ full_name: name })],
  );

/** The owner's own data, which the seed must never leave changed. */
async function ownerData(): Promise<void> {
  for (const name of new Set(SLOTS.flatMap((s) => [...EXERCISE_SLOTS[s]]))) {
    await pg.query("insert into exercises (name, created_by) values ($1, $2)", [
      name,
      SYSTEM,
    ]);
  }
  await signUp(OWNER, "owner@example.com", "Owner Person");
  // A real bench session: the PR trigger gives the owner real records.
  const bench = (await rows(
    "select id from exercises where name = 'Barbell Bench Press'",
  )) as { id: string }[];
  const session = (await rows(
    "insert into workout_sessions (user_id, name, status, completed_at) values ($1, 'My session', 'completed', now() - interval '30 days') returning id",
    [OWNER],
  )) as { id: string }[];
  const se = (await rows(
    "insert into session_exercises (session_id, exercise_id, sort_order) values ($1, $2, 0) returning id",
    [session[0]!.id, bench[0]!.id],
  )) as { id: string }[];
  await pg.query(
    "insert into exercise_sets (session_exercise_id, set_number, reps, weight_kg, is_completed) values ($1, 1, 5, 100, true)",
    [se[0]!.id],
  );
  await pg.query(
    "insert into nutrition_targets (user_id, daily_kcal, protein_g, carbs_g, fat_g, set_by_user_id) values ($1, 2400, 170, 250, 75, $1)",
    [OWNER],
  );
  await pg.query(
    "insert into water_log (user_id, cups, logged_date) values ($1, 2, '2026-12-03')",
    [OWNER],
  );
  await pg.query(
    "insert into user_goals (user_id, goal_type_id, target_value, unit) select $1, id, 3, 'l' from goal_types where name = 'water'",
    [OWNER],
  );
  await pg.query(
    "insert into user_devices (user_id, device_token, platform) values ($1, 'ExponentPushToken[owner]', 'ios')",
    [OWNER],
  );
  // This month, by the database clock: increment_usage_limit compares the
  // period against the real now(), not the seed's NOW.
  await pg.query(
    `insert into subscription_limits (user_id, limit_type, current_count, limit_value, reset_date)
     values ($1, 'workouts', 2, 3, date_trunc('month', now()))
     on conflict (user_id, limit_type) do update set current_count = 2, limit_value = 3, reset_date = date_trunc('month', now())`,
    [OWNER],
  );
}

/** Fingerprint of everything the owner had before the seed. */
async function ownRows(): Promise<Record<string, unknown>> {
  const q = (text: string) => rows(text, [OWNER]);
  const notDemo = (c: string) => `${c}::text not like ${DEMO}`;
  return {
    profile: await q(
      "select role, subscription_id from profiles where id = $1",
    ),
    records: await q(
      `select id, record_type, value, set_id from personal_records where user_id = $1 and ${notDemo("id")} and (set_id is null or ${notDemo("set_id")}) order by id`,
    ),
    targets: await q(
      "select daily_kcal, set_by_user_id from nutrition_targets where user_id = $1",
    ),
    history: await q(
      `select daily_kcal from nutrition_target_history where user_id = $1 and ${notDemo("id")} and (set_by_user_id is null or ${notDemo("set_by_user_id")})`,
    ),
    water: await q(
      `select cups, logged_date from water_log where user_id = $1 and ${notDemo("id")}`,
    ),
    goals: await q(
      `select target_value from user_goals where user_id = $1 and ${notDemo("id")}`,
    ),
    sessions: await q(
      `select id, name from workout_sessions where user_id = $1 and ${notDemo("id")}`,
    ),
    limits: await q(
      "select limit_type, current_count, limit_value, reset_date from subscription_limits where user_id = $1 order by 1",
    ),
    subscriptions: await q(
      "select id, tier_name, payment_status from user_subscriptions where user_id = $1 order by id",
    ),
  };
}

/** Demo-marked values left in any uuid column of any table. */
async function demoLeftovers(): Promise<string[]> {
  const cols = (await rows(
    "select table_schema, table_name, column_name from information_schema.columns where table_schema in ('public', 'auth') and data_type = 'uuid'",
  )) as { table_schema: string; table_name: string; column_name: string }[];
  const out: string[] = [];
  for (const c of cols) {
    const n = await count(
      `select 1 from "${c.table_schema}"."${c.table_name}" where "${c.column_name}"::text like ${DEMO}`,
    );
    if (n > 0) out.push(`${c.table_name}.${c.column_name}: ${n}`);
  }
  const analytics = await count(
    `select 1 from analytics_events where event_id like 'reg_dec0de00%'`,
  );
  if (analytics > 0) out.push(`analytics_events: ${analytics}`);
  return out;
}

/** Row counts of every public table. */
async function tableCounts(): Promise<Record<string, number>> {
  const tables = (await rows(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
  )) as { table_name: string }[];
  const out: Record<string, number> = {};
  for (const t of tables) {
    out[t.table_name] = await count(`select 1 from "${t.table_name}"`);
  }
  return out;
}

beforeAll(async () => {
  const base = new PGlite({ extensions });
  migrationCount = await applyRealMigrations(base);
  migrated = await base.dumpDataDir("gzip");
  await base.close();
});

beforeEach(async () => {
  pg = new PGlite({ loadDataDir: migrated, extensions });
  db = drizzle(pg) as unknown as DemoDb;
  await ownerData();
});

afterEach(async () => {
  await pg.close();
});

describe("staging demo seed on the real schema", () => {
  it("applies every migration", () => {
    expect(migrationCount).toBeGreaterThan(100);
  });

  it("seeds, re-seeds without duplicates, and resets to exactly what was there", async () => {
    const before = await ownRows();
    const countsBefore = await tableCounts();

    const first = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(first.ownerId).toBe(OWNER);
    expect(first.subscription).toEqual({
      action: "granted",
      tierName: "coach_pro",
    });
    // Nothing planned was refused, apart from the owner's own water log for
    // today and the max-weight records the PR trigger had already written.
    for (const [table, s] of Object.entries(first.steps)) {
      expect(s.missingTable, table).toBeUndefined();
      if (table === "water_log" || table === "personal_records") continue;
      expect(s.skipped, table).toBe(0);
    }
    expect(first.steps.water_log!.skipped).toBe(1);
    expect(first.steps.personal_records!.skipped).toBe(
      first.steps.personal_records!.planned / 3,
    );
    expect(first.steps.workout_sessions!.inserted).toBeGreaterThan(80);
    expect(first.steps.exercise_sets!.inserted).toBeGreaterThan(1000);

    // The owner is a coach now; the demo coach too (the slot trigger let
    // both have active clients).
    expect(
      await rows("select role, subscription_id from profiles where id = $1", [
        OWNER,
      ]),
    ).toEqual([
      { role: "personal_trainer", subscription_id: OWNER_SUBSCRIPTION_ID },
    ]);
    expect(
      await rows(
        "select role from profiles where email = 'demo+coach@persistence.test'",
      ),
    ).toEqual([{ role: "personal_trainer" }]);
    // The owner held a bench record, so their demo training uses another press.
    expect(
      await count(
        `select 1 from session_exercises se join workout_sessions ws on ws.id = se.session_id
         join exercises e on e.id = se.exercise_id
         where ws.user_id = $1 and se.id::text like ${DEMO} and e.name = 'Barbell Bench Press'`,
        [OWNER],
      ),
    ).toBe(0);
    // The owner's own water habit, targets and records were left alone.
    expect(
      await count(
        "select 1 from habit_configs where user_id = $1 and category = 'water'",
        [OWNER],
      ),
    ).toBe(0);
    const during = await ownRows();
    expect({
      ...during,
      profile: null,
      limits: null,
      subscriptions: null,
    }).toEqual({
      ...before,
      profile: null,
      limits: null,
      subscriptions: null,
    });

    const afterFirst = await tableCounts();
    // Same instant again: the same row counts in every table.
    const second = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(second.subscription.action).toBe("kept");
    expect(await tableCounts()).toEqual(afterFirst);

    // A day later: dates roll forward, the demo set doesn't grow sideways.
    await seedDemo(db, {
      email: OWNER_EMAIL,
      now: new Date(NOW.getTime() + 86_400_000),
    });
    const later = await tableCounts();
    for (const t of [
      "profiles",
      "notifications",
      "nutrition_target_history",
      "coach_events",
      "pt_client_relationships",
      "coach_form_requests",
    ]) {
      expect(later[t], t).toBe(afterFirst[t]);
    }

    const reset = await resetDemo(db);
    expect(reset).toEqual({ ownerRestored: OWNER, demoUsersRemoved: 6 });
    expect(await demoLeftovers()).toEqual([]);
    expect(await ownRows()).toEqual(before);
    expect(await tableCounts()).toEqual(countsBefore);

    // Reset again: nothing left to do.
    expect(await resetDemo(db)).toEqual({
      ownerRestored: null,
      demoUsersRemoved: 0,
    });
  });

  it("keeps the owner's own coach subscription", async () => {
    await pg.query(
      "insert into user_subscriptions (user_id, tier_name, payment_status) values ($1, 'individual_trainer', 'active')",
      [OWNER],
    );
    const before = await ownRows();
    const result = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(result.subscription).toEqual({
      action: "existing_coach_subscription",
      tierName: "individual_trainer",
    });
    // The demo workouts don't count as the owner's usage.
    expect(await ownRows()).toEqual(before);
    await resetDemo(db);
    expect(await ownRows()).toEqual(before);
    expect(await demoLeftovers()).toEqual([]);
  });

  it("restores an admin who had no subscription", async () => {
    await pg.query("update profiles set role = 'admin' where id = $1", [OWNER]);
    await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(
      await rows("select role from profiles where id = $1", [OWNER]),
    ).toEqual([{ role: "admin" }]);
    await resetDemo(db);
    expect(
      await rows("select role, subscription_id from profiles where id = $1", [
        OWNER,
      ]),
    ).toEqual([{ role: "admin", subscription_id: null }]);
  });

  it("hands the role to a real subscription bought during the demo", async () => {
    await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    await pg.query(
      "update user_subscriptions set payment_status = 'cancelled' where id = $1",
      [OWNER_SUBSCRIPTION_ID],
    );
    const real = (await rows(
      "insert into user_subscriptions (user_id, tier_name, payment_status) values ($1, 'premium', 'active') returning id",
      [OWNER],
    )) as { id: string }[];
    await resetDemo(db);
    expect(
      await rows("select role, subscription_id from profiles where id = $1", [
        OWNER,
      ]),
    ).toEqual([{ role: "user", subscription_id: real[0]!.id }]);
    expect(await demoLeftovers()).toEqual([]);
  });

  it("refuses to replace a real non-coach subscription, writing nothing", async () => {
    await pg.query(
      "insert into user_subscriptions (user_id, tier_name, payment_status) values ($1, 'premium', 'active')",
      [OWNER],
    );
    const counts = await tableCounts();
    await expect(
      seedDemo(db, { email: OWNER_EMAIL, now: NOW }),
    ).rejects.toThrow(/won't replace a real subscription/);
    expect(await tableCounts()).toEqual(counts);
  });

  // A tier whose slot count the tests set.
  const studioTier = (limit: number) =>
    pg.query(
      `insert into subscription_tiers (tier_name, display_name, price_monthly, is_trainer_tier, trainer_client_limit, is_active)
       values ('studio_test', 'Studio', 99, true, $1, true)
       on conflict (tier_name) do update set trainer_client_limit = $1`,
      [limit],
    );

  it.each([
    ["pending", null],
    ["cancelled", "now() + interval '10 days'"],
  ])(
    "refuses a %s coach subscription the slot check won't honour, writing nothing",
    async (status, expires) => {
      await pg.query(
        `insert into user_subscriptions (user_id, tier_name, payment_status, expires_at) values ($1, 'individual_trainer', $2, ${expires ?? "null"})`,
        [OWNER, status],
      );
      const counts = await tableCounts();
      const run = seedDemo(db, { email: OWNER_EMAIL, now: NOW });
      await expect(run).rejects.toThrow(DemoSeedError);
      await expect(run).rejects.toThrow(
        new RegExp(
          `individual_trainer subscription with payment_status '${status}'`,
        ),
      );
      expect(await tableCounts()).toEqual(counts);
    },
  );

  it("refuses a coach subscription the profile doesn't point at", async () => {
    await pg.query(
      "insert into user_subscriptions (user_id, tier_name, payment_status) values ($1, 'individual_trainer', 'active')",
      [OWNER],
    );
    await pg.query("update profiles set subscription_id = null where id = $1", [
      OWNER,
    ]);
    await expect(
      seedDemo(db, { email: OWNER_EMAIL, now: NOW }),
    ).rejects.toThrow(/subscription_id doesn't point at it/);
  });

  it("refuses a coach subscription without room for the demo clients", async () => {
    await studioTier(1);
    await pg.query(
      "insert into user_subscriptions (user_id, tier_name, payment_status) values ($1, 'studio_test', 'active')",
      [OWNER],
    );
    const counts = await tableCounts();
    const run = seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    await expect(run).rejects.toThrow(DemoSeedError);
    await expect(run).rejects.toThrow(
      /studio_test plan allows 1 active clients; .* has 0 real active clients/,
    );
    expect(await tableCounts()).toEqual(counts);
  });

  it("counts the owner's real active clients against the slots", async () => {
    await studioTier(50);
    await pg.query(
      "insert into user_subscriptions (user_id, tier_name, payment_status) values ($1, 'studio_test', 'active')",
      [OWNER],
    );
    await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    const demoClients = await count(
      "select 1 from pt_client_relationships where trainer_id = $1 and status = 'active'",
      [OWNER],
    );
    expect(demoClients).toBeGreaterThan(0);
    await resetDemo(db);

    // Exactly enough for the demo alone; one real client tips it over.
    await studioTier(demoClients);
    await signUp(OTHER, "other@example.com", "Other Person");
    await pg.query(
      "insert into pt_client_relationships (trainer_id, client_id, status) values ($1, $2, 'active')",
      [OWNER, OTHER],
    );
    await expect(
      seedDemo(db, { email: OWNER_EMAIL, now: NOW }),
    ).rejects.toThrow(
      new RegExp(`has 1 real active clients and the demo adds ${demoClients}`),
    );
    await studioTier(demoClients + 1);
    const ok = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(ok.subscription.action).toBe("existing_coach_subscription");
  });

  it.each([
    ["premium", "active"],
    ["premium", "past_due"],
    ["individual_trainer", "trialing"],
  ])(
    "refuses a lapsed %s %s row the live unique index still counts, writing nothing",
    async (tier, status) => {
      await pg.query(
        "insert into user_subscriptions (user_id, tier_name, payment_status, expires_at) values ($1, $2, $3, now() - interval '5 days')",
        [OWNER, tier, status],
      );
      const counts = await tableCounts();
      const run = seedDemo(db, { email: OWNER_EMAIL, now: NOW });
      await expect(run).rejects.toThrow(DemoSeedError);
      await expect(run).rejects.toThrow(
        new RegExp(
          `${tier} subscription with payment_status '${status}' that expired .* set its payment_status to 'expired'`,
        ),
      );
      expect(await tableCounts()).toEqual(counts);
    },
  );

  it("reset keeps the owner's real usage and restores only the limits", async () => {
    const before = await ownRows();
    await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    // The demo workouts never count as the owner's usage.
    expect(
      await rows(
        "select current_count, reset_date from subscription_limits where user_id = $1 and limit_type = 'workouts'",
        [OWNER],
      ),
    ).toEqual(
      (before.limits as { limit_type: string }[])
        .filter((l) => l.limit_type === "workouts")
        .map(({ current_count, reset_date }: Record<string, unknown>) => ({
          current_count,
          reset_date,
        })),
    );
    // Real use during the demo: the owner builds a workout.
    await pg.query(
      "insert into workouts (name, created_by) values ('Mine', $1)",
      [OWNER],
    );
    const used = (await rows(
      "select current_count from subscription_limits where user_id = $1 and limit_type = 'workouts'",
      [OWNER],
    )) as { current_count: number }[];
    await resetDemo(db);
    // Free-tier limit back, the real workout still counted.
    expect(
      await rows(
        "select limit_type, current_count, limit_value from subscription_limits where user_id = $1 order by 1",
        [OWNER],
      ),
    ).toEqual([
      {
        limit_type: "workouts",
        current_count: used[0]!.current_count,
        limit_value: 3,
      },
    ]);
    expect(used[0]!.current_count).toBe(3);
  });

  it("leaves an owner with no usage rows at zero usage, after seed and reset", async () => {
    await pg.query("delete from subscription_limits where user_id = $1", [
      OWNER,
    ]);
    const usage = () =>
      rows(
        "select limit_type, current_count from subscription_limits where user_id = $1 order by 1",
        [OWNER],
      ) as Promise<{ limit_type: string; current_count: number }[]>;
    await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    const seeded = await usage();
    // The grant's trigger made a workouts row; the demo workouts don't count.
    expect(seeded.map((r) => r.limit_type)).toContain("workouts");
    expect(seeded.every((r) => r.current_count === 0)).toBe(true);
    await resetDemo(db);
    const reset = await usage();
    expect(reset.length).toBeGreaterThan(0);
    expect(reset.every((r) => r.current_count === 0)).toBe(true);
  });

  it("fails clearly when the owner doesn't exist", async () => {
    await expect(
      seedDemo(db, { email: "nobody@example.com", now: NOW }),
    ).rejects.toThrow(DemoSeedError);
    await expect(
      seedDemo(db, { email: "nobody@example.com", now: NOW }),
    ).rejects.toThrow(/No account with email nobody@example.com/);
  });

  it("refuses a deleted owner", async () => {
    await pg.query("update profiles set deleted_at = now() where id = $1", [
      OWNER,
    ]);
    await expect(
      seedDemo(db, { email: OWNER_EMAIL, now: NOW }),
    ).rejects.toThrow(/scheduled for deletion/);
  });

  it("refuses to graft a second owner onto someone else's demo set", async () => {
    await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    await signUp(OTHER, "other@example.com", "Other Person");
    await expect(
      seedDemo(db, { email: "other@example.com", now: NOW }),
    ).rejects.toThrow(/belongs to a different account/);
  });

  it("refuses a missing exercise catalogue", async () => {
    await pg.exec("delete from exercises");
    await expect(
      seedDemo(db, { email: OWNER_EMAIL, now: NOW }),
    ).rejects.toThrow(/dataset=exercises/);
  });

  it("falls back to any trainer tier, and refuses a database with none", async () => {
    await pg.exec(`
      update subscription_tiers set is_trainer_tier = false;
      insert into subscription_tiers (tier_name, display_name, price_monthly, is_trainer_tier, trainer_client_limit, is_active)
      values ('studio_test', 'Studio', 99, true, 50, true);
    `);
    const fallback = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(fallback.subscription).toEqual({
      action: "granted",
      tierName: "studio_test",
    });
    await resetDemo(db);
    await pg.exec("update subscription_tiers set is_trainer_tier = false");
    await expect(
      seedDemo(db, { email: OWNER_EMAIL, now: NOW }),
    ).rejects.toThrow(/trainer subscription tier/);
  });

  it("skips a table the database doesn't have", async () => {
    await pg.exec("drop table client_ai_summaries cascade");
    const result = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(result.steps.client_ai_summaries).toMatchObject({
      inserted: 0,
      missingTable: true,
    });
    await resetDemo(db);
    expect(await demoLeftovers()).toEqual([]);
  });

  it("works on a database without the auth schema or usage counters", async () => {
    await pg.exec(`
      drop schema auth cascade;
      drop trigger update_subscription_limits_trigger on user_subscriptions;
      drop trigger increment_workout_limit_trigger on workouts;
      drop table subscription_limits cascade;
    `);
    const result = await seedDemo(db, { email: OWNER_EMAIL, now: NOW });
    expect(result.users).toBe(6);
    expect((await resetDemo(db)).demoUsersRemoved).toBe(6);
  });
});
