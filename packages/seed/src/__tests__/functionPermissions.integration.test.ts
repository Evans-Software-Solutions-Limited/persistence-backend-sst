/**
 * Who may run the app's functions in `public`, on every real migration.
 *
 * The guard: a migration that leaves one open to PUBLIC, anon or authenticated
 * fails here. If you need a function for a row level security policy, see
 * "Authoring rules" in supabase/README.md.
 */

import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyRealMigrations } from "../demo/__tests__/supabaseStubs";

const extensions = { pg_trgm, pgcrypto, uuid_ossp };
const LOCK_DOWN = "20261225150000_lock_down_public_functions";
const REMOVE = "20261225150100_remove_unused_supabase_objects";
const ATHLETE = "11111111-1111-4111-8111-111111111111";
const COACH = "22222222-2222-4222-8222-222222222222";
const DENIED = "42501";

const sqlFile = (kind: "migrations" | "rollbacks", name: string) =>
  readFileSync(
    new URL(`../../../../supabase/${kind}/${name}.sql`, import.meta.url),
    "utf8",
  );

/** The app's functions in `public`: not the ones an extension brought. */
const APP_FUNCTIONS = `
  select p.oid, p.oid::regprocedure::text as name, p.proconfig, p.prosecdef
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and not exists (select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')`;

let before: Blob;
let after: Blob;
let pg: PGlite;

const rows = async <T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
) => (await pg.query<T>(sql, params)).rows;

const names = async (sql: string) =>
  (await rows<{ name: string }>(sql)).map((r) => r.name);

/** anon holds only what PUBLIC holds, plus its own grants. */
const openFunctions = () =>
  names(`select name from (${APP_FUNCTIONS}) f
    where has_function_privilege('anon', oid, 'execute')
       or has_function_privilege('authenticated', oid, 'execute') order by 1`);

/** Runs as a Supabase role, with that person's token. */
async function as<T>(role: string, user: string | null, run: () => Promise<T>) {
  await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [
    user ?? "",
  ]);
  await pg.exec(`set role ${role}`);
  try {
    return await run();
  } finally {
    await pg.exec("reset role");
  }
}

const signUp = (id: string, name: string) =>
  as("supabase_auth_admin", null, () =>
    pg.query(
      "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@example.com`, JSON.stringify({ full_name: name })],
    ),
  );

const subscribe = (user: string, tier: string) =>
  pg.query(
    `insert into user_subscriptions (user_id, tier_name, payment_status, starts_at)
     values ($1, $2, 'active', now())`,
    [user, tier],
  );

const addWorkout = (visibility = "private") =>
  pg.query(
    "insert into workouts (name, created_by, visibility) values ('Legs', $1, $2)",
    [ATHLETE, visibility],
  );

beforeAll(async () => {
  const old = new PGlite({ extensions });
  await applyRealMigrations(old, LOCK_DOWN.slice(0, 14));
  before = await old.dumpDataDir("gzip");
  await old.close();
  const base = new PGlite({ extensions });
  await applyRealMigrations(base);
  after = await base.dumpDataDir("gzip");
  await base.close();
});

beforeEach(() => {
  pg = new PGlite({ loadDataDir: after, extensions });
});

afterEach(async () => {
  await pg.close();
});

describe("functions in public, after every migration", () => {
  it("none can be run by PUBLIC, anon or authenticated", async () => {
    expect(await openFunctions()).toEqual([]);
    expect((await rows(APP_FUNCTIONS)).length).toBeGreaterThan(50);
  });

  it("all can still be run by the server's roles", async () => {
    expect(
      await names(`select name from (${APP_FUNCTIONS}) f
        where not has_function_privilege('service_role', oid, 'execute')
           or not has_function_privilege('postgres', oid, 'execute')`),
    ).toEqual([]);
  });

  it("all have a pinned search_path", async () => {
    expect(
      await names(`select name from (${APP_FUNCTIONS}) f
        where not exists (select 1 from unnest(proconfig) c where c like 'search_path=%')`),
    ).toEqual([]);
  });

  it.each(["anon", "authenticated"])("%s is refused a real call", async (r) => {
    await expect(
      as(r, ATHLETE, () =>
        pg.query("select setup_subscription($1, 'premium', 'monthly')", [
          ATHLETE,
        ]),
      ),
    ).rejects.toMatchObject({ code: DENIED });
  });

  it("leaves extension functions open, so search works", async () => {
    const [found] = await as("anon", null, () =>
      rows<{ s: number }>("select similarity('squat', 'squats') as s"),
    );
    expect(found!.s).toBeGreaterThan(0.5);
  });

  it("closes a function created later, and catches one opened by hand", async () => {
    await pg.exec(
      "create function public.later() returns int language sql set search_path = '' as 'select 1'",
    );
    expect(await openFunctions()).toEqual([]);
    for (const role of ["anon", "authenticated"]) {
      await expect(
        as(role, null, () => pg.query("select public.later()")),
      ).rejects.toMatchObject({ code: DENIED });
    }
    await as("service_role", null, () => pg.query("select public.later()"));
    for (const role of ["public", "anon", "authenticated"]) {
      await pg.exec(`grant execute on function public.later() to ${role}`);
      expect(await openFunctions(), role).toEqual(["later()"]);
      await pg.exec(`revoke execute on function public.later() from ${role}`);
    }
  });

  it("no policy, view, default or constraint calls one", async () => {
    // They run as whoever sent the query, who is refused.
    const users = () =>
      names(`select pg_describe_object(d.classid, d.objid, 0) as name
        from pg_depend d join (${APP_FUNCTIONS}) f
          on d.refclassid = 'pg_proc'::regclass and d.refobjid = f.oid
        where d.classid in ('pg_policy'::regclass, 'pg_rewrite'::regclass,
          'pg_attrdef'::regclass, 'pg_constraint'::regclass)`);
    expect(await users()).toEqual([]);
    await pg.exec(
      "create policy wrong on workouts for select to authenticated using (public.can_user_create_workout(auth.uid()))",
    );
    expect(await users()).toEqual(["policy wrong on table workouts"]);
  });

  it("no trigger calls an app function as whoever wrote the row", async () => {
    // A closed function called from a SECURITY INVOKER trigger would make
    // that person's write fail.
    const triggers = await rows<{ name: string; src: string }>(`
      select distinct f.name, p.prosrc as src from (${APP_FUNCTIONS}) f
      join pg_trigger t on t.tgfoid = f.oid join pg_proc p on p.oid = f.oid
      where not f.prosecdef`);
    const called = (await names(APP_FUNCTIONS)).map((n) => n.split("(")[0]!);
    expect(triggers.length).toBeGreaterThan(0);
    for (const { name, src } of triggers) {
      const calls = called.filter((c) =>
        new RegExp(`\\b${c}\\s*\\(`).test(src),
      );
      expect(calls, name).toEqual([]);
    }
  });
});

describe("accounts, as Supabase Auth's own role", () => {
  it("signup creates the profile and the registration event; deletion removes them", async () => {
    await signUp(ATHLETE, "Ada");
    expect(
      await rows("select email, username from profiles where id = $1", [
        ATHLETE,
      ]),
    ).toEqual([{ email: "Ada@example.com", username: "ada" }]);
    expect(
      await rows("select event_name from analytics_events where user_id = $1", [
        ATHLETE,
      ]),
    ).toEqual([{ event_name: "registration_completed" }]);

    await as("supabase_auth_admin", null, () =>
      pg.query("delete from auth.users where id = $1", [ATHLETE]),
    );
    expect(
      await rows("select 1 from profiles where id = $1", [ATHLETE]),
    ).toEqual([]);
  });
});

// The same answers before and after, except where a trigger or the tidy-up
// changed: the policies must not have moved.
describe.each([
  ["before the migrations", () => before],
  ["after the migrations", () => after],
])("policies that ask about a subscription, %s", (_label, data) => {
  beforeEach(async () => {
    await pg.close();
    pg = new PGlite({ loadDataDir: data(), extensions });
    await signUp(ATHLETE, "Ada");
    await signUp(COACH, "Bea");
  });

  it("a free athlete can add three workouts, not a fourth", async () => {
    await as("authenticated", ATHLETE, async () => {
      for (let i = 0; i < 3; i++) await addWorkout();
      await expect(addWorkout()).rejects.toThrow(/row-level security/);
    });
    expect(
      await rows(
        "select current_count from subscription_limits where user_id = $1 and limit_type = 'workouts'",
        [ATHLETE],
      ),
    ).toEqual([{ current_count: 3 }]);
  });

  it("nobody can add a workout for someone else", async () => {
    await expect(
      as("authenticated", COACH, () => addWorkout()),
    ).rejects.toThrow(/row-level security/);
  });

  it("a shared workout can be changed on Premium only", async () => {
    await addWorkout("public");
    const rename = () =>
      as("authenticated", ATHLETE, () =>
        rows("update workouts set name = 'Push' returning name"),
      );
    expect(await rename()).toEqual([]);
    await subscribe(ATHLETE, "premium");
    expect(await rename()).toEqual([{ name: "Push" }]);
  });

  it("an AI conversation needs AI access", async () => {
    const talk = () =>
      as("authenticated", ATHLETE, () =>
        pg.query(
          `insert into ai_conversations (user_id, role, content, context)
           values ($1, 'assistant', 'Hi', '{"workout_id":"x"}')`,
          [ATHLETE],
        ),
      );
    await expect(talk()).rejects.toThrow(/row-level security/);
    await pg.exec(
      "update subscription_tiers set ai_access = true where tier_name = 'premium'",
    );
    await subscribe(ATHLETE, "premium");
    await talk();
  });

  it("a coach needs a free client slot", async () => {
    const request = () =>
      as("authenticated", COACH, () =>
        pg.query(
          "insert into pt_client_relationships (trainer_id, client_id) values ($1, $2)",
          [COACH, ATHLETE],
        ),
      );
    await expect(request()).rejects.toThrow(/row-level security/);
    await subscribe(COACH, "coach_pro");
    await request();
  });
});

// From the schema they were written for, never the full one: a later migration
// may add to it, or change what these two touched.
describe("the lock-down and the tidy-up", () => {
  const migrate = async () => {
    for (const name of [LOCK_DOWN, REMOVE]) {
      await pg.exec(sqlFile("migrations", name));
    }
  };

  beforeEach(async () => {
    await pg.close();
    pg = new PGlite({ loadDataDir: before, extensions });
  });

  const LEFTOVERS = `
    select 'function ' || proname as name from pg_proc where proname in
      ('create_test_user_direct', 'delete_auth_user', 'trigger_push_notification', 'sync_exercise_to_algolia')
    union all select 'trigger ' || tgname from pg_trigger where tgname in
      ('notification_push_trigger', 'exercise_algolia_sync')
    union all select 'policy ' || policyname from pg_policies where schemaname = 'storage'
    union all select 'index ' || indexname from pg_indexes where indexname = 'idx_workout_exercises_workout'
    order by 1`;
  /** Everything the two migrations touch, for a before/after comparison. */
  const state = async () => ({
    functions: await rows(`
      select f.name, f.prosecdef, f.proconfig, md5(regexp_replace(p.prosrc, '[ \\t]+$', '', 'gn')) as body,
        has_function_privilege('anon', f.oid, 'execute') as anon,
        has_function_privilege('authenticated', f.oid, 'execute') as authenticated
      from (${APP_FUNCTIONS}) f join pg_proc p on p.oid = f.oid order by 1`),
    policies: await rows(
      "select schemaname, tablename, policyname, cmd, roles::text, qual, with_check from pg_policies order by 1, 2, 3",
    ),
    triggers: await rows(
      "select pg_get_triggerdef(oid) as def from pg_trigger where not tgisinternal order by 1",
    ),
    indexes: await rows(
      "select indexdef from pg_indexes where schemaname = 'public' order by 1",
    ),
  });

  it("removes the leftovers, and keeps the other workout_id index", async () => {
    expect(await rows(LEFTOVERS)).toHaveLength(11);
    await migrate();
    expect(await rows(LEFTOVERS)).toEqual([]);
    expect(
      await names(
        "select indexname as name from pg_indexes where indexname = 'idx_workout_exercises_workout_id'",
      ),
    ).toHaveLength(1);
  });

  it("can run twice", async () => {
    await migrate();
    const once = await state();
    await migrate();
    expect(await state()).toEqual(once);
  });

  it("won't drop the index unless its twin is the same", async () => {
    await pg.exec(`
      drop index idx_workout_exercises_workout_id;
      create index idx_workout_exercises_workout_id on workout_exercises (exercise_id);`);
    await expect(pg.exec(sqlFile("migrations", REMOVE))).rejects.toThrow(
      /no identical twin/,
    );
  });

  it("goes back to what it was, and forward again", async () => {
    const open = await state();
    expect(await openFunctions()).toContain("delete_auth_user(uuid)");
    await migrate();
    const locked = await state();
    expect(await openFunctions()).toEqual([]);
    expect(await rows(LEFTOVERS)).toEqual([]);

    // Twice, because a rollback can be cut off too.
    for (const name of [REMOVE, LOCK_DOWN, REMOVE, LOCK_DOWN]) {
      await pg.exec(sqlFile("rollbacks", name));
    }
    const back = await state();
    expect(back.functions).toEqual(open.functions);
    expect(back.triggers).toEqual(open.triggers);
    expect(back.indexes).toEqual(open.indexes);
    expect(back.policies).toEqual(open.policies);

    await migrate();
    expect(await state()).toEqual(locked);
  });

  it("undone, leaves a function newer than the lock-down closed", async () => {
    await migrate();
    await pg.exec(
      "create function public.later() returns int language sql as 'select 1'",
    );
    await pg.exec(sqlFile("rollbacks", LOCK_DOWN));
    const opened = await openFunctions();
    expect(opened).toContain("get_user_stats(uuid)");
    expect(opened).not.toContain("later()");
  });
});
