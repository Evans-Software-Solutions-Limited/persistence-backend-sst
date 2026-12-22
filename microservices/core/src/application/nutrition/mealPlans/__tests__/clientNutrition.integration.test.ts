import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { PgDialect, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is, SQL } from "drizzle-orm";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as schema from "@persistence/db/schema";

/**
 * PER-205 (canvas C3.2a): per-plan targets and "What Sam ate · 7 days" on
 * the coach's client Nutrition tab. The real migrations run on PGlite and
 * requests go through the real handlers; only the JWT (bearer token = user
 * id) and push delivery are stubbed.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@persistence/db/client", () => ({
  getDb: () => holder.db,
  createDb: () => holder.db,
}));
vi.mock("@persistence/db", async (original) => ({
  ...(await original<object>()),
  getDb: () => holder.db,
}));
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (original) => ({
  ...(await original<object>()),
  getAuthUser: async (header?: string) =>
    header?.startsWith("Bearer ") ? { sub: header.slice(7) } : null,
}));
vi.mock("../../../notifications/push/notificationDispatcher", () => ({
  NotificationDispatcher: class {
    dispatchExisting = vi.fn(async () => {});
    createAndDispatch = vi.fn(async () => ({}));
  },
}));

import Elysia from "elysia";
import { coreErrorHandler } from "../../../../shared/errorHandler";
import { mealPlanRoutes } from "../mealPlanRoutes";
import { nutritionEntriesBatchHandler } from "../../entries/batch/nutritionEntriesBatchHandler";

const MIGRATIONS = "../../../../../../../supabase/migrations/";
const ROLLBACKS = "../../../../../../../supabase/rollbacks/";
const read = (dir: string, file: string) =>
  readFile(new URL(`${dir}${file}`, import.meta.url), "utf8");
const MIGRATION = "20261207120000_meal_plan_assignment_targets.sql";
const BEFORE = [
  "20260621120000_m9_nutrition_schema.sql",
  "20260708120000_nutrition_entries_custom_name.sql",
  "20260714120000_foods_serving_quantity.sql",
  "20260803120000_foods_mealprint_tags.sql",
  "20260807185359_off_energy_trust_boundary.sql",
  // PER-246: ingredients_analysis_tags and the nutrition market.
  "20261222150000_food_markets.sql",
  "20261120143109_your_meals_entry_idempotency.sql",
  "20261121000100_nutrition_target_history.sql",
  "20261121000118_meal_plans_coach_assignments.sql",
  "20261206120100_meal_plan_assignment_opened_at.sql",
];

const dialect = new PgDialect();

const BASE_TABLES = [
  schema.profiles,
  schema.ptClientRelationships,
  schema.coachDataSharingAreas,
  schema.coachClientSettings,
  schema.notifications,
  schema.trainerActionsAudit,
  schema.subscriptionTiers,
  schema.userSubscriptions,
  schema.mealPlans,
  schema.mealPlanMeals,
];

function ddl(table: PgTable): string {
  const cfg = getTableConfig(table);
  const columns = cfg.columns.map((c) => {
    let type = c.getSQLType();
    if (c.enumValues?.length) type = "text";
    let def = "";
    if (c.default !== undefined) {
      def =
        " default " +
        (is(c.default, SQL)
          ? dialect.sqlToQuery(c.default).sql
          : typeof c.default === "string"
            ? `'${c.default.replaceAll("'", "''")}'`
            : Array.isArray(c.default) && type.endsWith("[]")
              ? "'{}'"
              : typeof c.default === "object"
                ? `'${JSON.stringify(c.default)}'`
                : String(c.default as number | boolean | bigint));
    }
    return `"${c.name}" ${type}${c.notNull ? " not null" : ""}${c.primary ? " primary key" : ""}${def}`;
  });
  return `create table "${cfg.name}" (${columns.join(",")});`;
}

const enumSql = (name: string, values: readonly string[], skip: string[]) =>
  `create type ${name} as enum (${values
    .filter((v) => !skip.includes(v))
    .map((v) => `'${v}'`)
    .join(",")});`;

/** The database just before this migration. */
async function baseDatabase(): Promise<PGlite> {
  const pg = await PGlite.create();
  await pg.exec(
    enumSql("notification_type", schema.notificationTypeEnum.enumValues, [
      "meal_plan_assigned",
    ]),
  );
  await pg.exec(
    enumSql("action_type_enum", schema.actionTypeEnum.enumValues, [
      "meal_plan_assigned",
      "recipe_shared",
    ]),
  );
  for (const table of BASE_TABLES) await pg.exec(ddl(table));
  for (const file of BEFORE) await pg.exec(await read(MIGRATIONS, file));
  return pg;
}

const COACH_A = randomUUID();
const COACH_B = randomUUID();
const CLIENT_C = randomUUID();
const OATS = randomUUID();
let REL_AC = "";

let pg: PGlite;

const app = new Elysia()
  .use(coreErrorHandler)
  .use(mealPlanRoutes)
  .use(nutritionEntriesBatchHandler);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function http(
  method: string,
  path: string,
  actor: string,
  body?: unknown,
): Promise<{ status: number; json: Json }> {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        authorization: `Bearer ${actor}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const PLAN = (name: string) => ({
  name,
  meals: [
    {
      name: "Breakfast",
      logSlot: "breakfast",
      items: [{ foodId: OATS, servings: 2 }],
    },
  ],
});

const TARGETS = { dailyKcal: 2500, proteinG: 180, carbsG: 300, fatG: 70 };
const DAY = 24 * 60 * 60 * 1000;

async function sendPlan(coach: string, name: string): Promise<Json> {
  const plan = await http("POST", "/trainers/me/meal-plans", coach, PLAN(name));
  expect(plan.status).toBe(201);
  const sent = await http(
    "POST",
    `/trainers/me/clients/${CLIENT_C}/meal-plans`,
    coach,
    { planId: plan.json.data.id },
  );
  expect(sent.status).toBe(201);
  return { plan: plan.json.data, assignment: sent.json.data };
}

const view = (coach = COACH_A) =>
  http("GET", `/trainers/me/clients/${CLIENT_C}/meal-plans`, coach);

const putTargets = (assignmentId: string, targets: unknown, coach = COACH_A) =>
  http(
    "PUT",
    `/trainers/me/clients/${CLIENT_C}/meal-plans/${assignmentId}/targets`,
    coach,
    { targets },
  );

/** The client logs from a plan (or not) at `at`, as the phone does. */
async function log(
  at: Date,
  kcal: number,
  proteinG: number,
  planId: string | null,
  tag: string,
) {
  const res = await http("POST", "/nutrition/entries/batch", CLIENT_C, {
    entries: [
      {
        customName: "Food",
        kcal,
        proteinG,
        carbsG: 0,
        fatG: 0,
        servings: 1,
        mealSlot: "breakfast",
        loggedAt: at.toISOString(),
        clientRequestId: tag,
        ...(planId ? { sourcePlanId: planId } : {}),
      },
    ],
  });
  expect(res.status).toBe(200);
}

beforeAll(async () => {
  pg = await baseDatabase();
  await pg.exec(await read(MIGRATIONS, MIGRATION));
  holder.db = drizzle(pg, { schema });
});

afterAll(async () => {
  await pg.close();
});

beforeEach(async () => {
  await pg.exec(`
    truncate nutrition_plan_assignment_targets, nutrition_plan_assignments,
      nutrition_plan_items, nutrition_plan_meals, nutrition_plans,
      nutrition_entries, nutrition_target_history, nutrition_targets, foods,
      notifications, trainer_actions_audit, coach_data_sharing_areas,
      coach_client_settings, pt_client_relationships, profiles cascade;
    insert into profiles (id, full_name, role) values
      ('${COACH_A}', 'Ellie', 'personal_trainer'),
      ('${COACH_B}', 'Marco', 'personal_trainer'),
      ('${CLIENT_C}', 'Sam', 'user');
    insert into foods (id, name, kcal, protein_g, carbs_g, fat_g, serving_size, serving_unit, source)
      values ('${OATS}', 'Oats', 380, 13, 60, 7, 100, 'g', 'openfoodfacts');
  `);
  const rels = await pg.query<{ id: string; trainer_id: string }>(`
    insert into pt_client_relationships (id, trainer_id, client_id, status, is_ai_trainer, activated_at)
    values (gen_random_uuid(), '${COACH_A}', '${CLIENT_C}', 'active', false, now() - interval '60 days'),
           (gen_random_uuid(), '${COACH_B}', '${CLIENT_C}', 'active', false, now() - interval '60 days')
    returning id, trainer_id`);
  REL_AC = rels.rows.find((r) => r.trainer_id === COACH_A)!.id;
  await pg.exec(`
    insert into coach_client_settings (relationship_id, trainer_id, client_id, track_calories)
      values ('${REL_AC}', '${COACH_A}', '${CLIENT_C}', true);
    insert into nutrition_targets (user_id, daily_kcal, protein_g, carbs_g, fat_g, water_cups)
      values ('${CLIENT_C}', 2400, 170, 270, 75, 10);
    update nutrition_target_history set effective_at = now() - interval '30 days';
  `);
});

describe("per-plan targets (PER-205)", () => {
  it("lets the coach set, read and clear targets for a plan they sent, and nobody else", async () => {
    const { assignment } = await sendPlan(COACH_A, "Training day");

    let res = await view();
    expect(res.status).toBe(200);
    expect(res.json.data.assignments[0].targets).toBeNull();
    // The own target carries its water, so an edit from the tab keeps it.
    expect(res.json.data.target).toMatchObject({
      dailyKcal: 2400,
      waterCups: 10,
    });

    res = await putTargets(assignment.id, TARGETS);
    expect(res.status).toBe(200);
    expect(res.json.data.targets).toEqual(TARGETS);
    res = await putTargets(assignment.id, { ...TARGETS, dailyKcal: 2600 });
    expect(res.status).toBe(200);
    expect((await view()).json.data.assignments[0].targets).toEqual({
      ...TARGETS,
      dailyKcal: 2600,
    });

    // Another coach of the same client can't touch or see it.
    expect((await putTargets(assignment.id, TARGETS, COACH_B)).status).toBe(
      404,
    );
    expect((await view(COACH_B)).json.data.assignments).toEqual([]);
    // A coach with no relationship is refused outright.
    expect(
      (await putTargets(assignment.id, TARGETS, randomUUID())).status,
    ).toBe(403);
    // Not an assignment id.
    expect((await putTargets("nope", TARGETS)).status).toBe(404);

    // Out of range is refused by the schema.
    expect(
      (await putTargets(assignment.id, { ...TARGETS, dailyKcal: 20_001 }))
        .status,
    ).toBe(422);
    expect(
      (await putTargets(assignment.id, { ...TARGETS, proteinG: -1 })).status,
    ).toBe(422);

    // null clears them.
    res = await putTargets(assignment.id, null);
    expect(res.status).toBe(200);
    expect(res.json.data.targets).toBeNull();
    expect((await view()).json.data.assignments[0].targets).toBeNull();

    // A removed plan has no targets to set.
    await putTargets(assignment.id, TARGETS);
    const removed = await http(
      "DELETE",
      `/trainers/me/clients/${CLIENT_C}/meal-plans/${assignment.id}`,
      COACH_A,
    );
    expect(removed.status).toBe(204);
    expect((await putTargets(assignment.id, TARGETS)).status).toBe(404);
  });
});

describe("What Sam ate · 7 days (PER-205)", () => {
  it("shows the plan followed each day, measured against its targets or the client's own", async () => {
    const training = await sendPlan(COACH_A, "Training day");
    const rest = await sendPlan(COACH_A, "Rest day");
    await putTargets(training.assignment.id, TARGETS);
    const other = await sendPlan(COACH_B, "Marco's plan");

    const now = Date.now();
    // Yesterday: the training plan, 2,480 kcal (on against its 2,500) and
    // 186 g protein (hit against 180).
    await log(new Date(now - DAY), 2480, 186, training.plan.id, "y");
    // Two days ago: the rest plan, no targets of its own → own 2,400 target.
    await log(new Date(now - 2 * DAY), 1650, 120, rest.plan.id, "r");
    // Three days ago: only from another coach's plan → no plan for coach A.
    await log(new Date(now - 3 * DAY), 2400, 170, other.plan.id, "o");

    const res = await view();
    expect(res.status).toBe(200);
    const week = res.json.data.week;
    expect(week.days).toHaveLength(7);
    const [d3, d2, d1] = week.days.slice(-3);
    expect(d1).toMatchObject({
      followedAssignmentId: training.assignment.id,
      kcal: 2480,
      proteinG: 186,
      targetKcal: 2500,
      targetProteinG: 180,
      targetSource: "plan",
      result: "on",
      proteinHit: true,
    });
    expect(d2).toMatchObject({
      followedAssignmentId: rest.assignment.id,
      targetKcal: 2400,
      targetSource: "own",
      result: "under",
      proteinHit: false,
    });
    expect(d3).toMatchObject({
      followedAssignmentId: null,
      targetSource: "own",
      result: "on",
    });
    expect(week).toMatchObject({
      daysOnTarget: 2,
      daysCounted: 7,
      daysNotLogged: 4,
      proteinHitDays: 2,
      proteinCounted: 7,
    });

    // Coach B doesn't track calories: no week for them.
    expect((await view(COACH_B)).json.data.week).toBeUndefined();
  });

  it("leaves days uncounted when the client has no target, and has no coaching start without an activation date", async () => {
    const rest = await sendPlan(COACH_A, "Rest day");
    await pg.exec(`
      delete from nutrition_target_history;
      delete from nutrition_targets;
      update pt_client_relationships set activated_at = null where id = '${REL_AC}';
    `);
    await log(new Date(Date.now() - DAY), 1800, 100, rest.plan.id, "n");

    const res = await view();
    expect(res.status).toBe(200);
    expect(res.json.data.target).toBeNull();
    const week = res.json.data.week;
    expect(week.days.at(-1)).toMatchObject({
      followedAssignmentId: rest.assignment.id,
      kcal: 1800,
      targetKcal: null,
      targetSource: null,
      result: "noTarget",
      proteinHit: null,
    });
    // No activation date: nothing is "before coaching".
    expect(week.days.some((d: Json) => d.result === "beforeCoaching")).toBe(
      false,
    );
    expect(week).toMatchObject({ daysCounted: 0, proteinCounted: 0 });
  });

  it("reads nothing from the food log when the client doesn't share Food with this coach", async () => {
    const training = await sendPlan(COACH_A, "Training day");
    await putTargets(training.assignment.id, TARGETS);
    await log(new Date(Date.now() - 60_000), 2480, 186, training.plan.id, "t");
    expect((await view()).json.data.assignments[0].mealsThisWeek).toEqual({
      logged: 1,
      expected: 1,
    });

    await pg.exec(`
      insert into coach_data_sharing_areas
        (relationship_id, trainer_id, client_id, workouts, food, body, habits, photos, sleep, source)
      values ('${REL_AC}', '${COACH_A}', '${CLIENT_C}', true, false, true, true, false, false, 'client_update');
    `);
    const res = await view();
    expect(res.status).toBe(200);
    expect(res.json.data.foodShared).toBe(false);
    expect(res.json.data.week).toBeUndefined();
    expect(res.json.data.assignments[0]).toMatchObject({
      usedDays: 0,
      loggedThisWeek: 0,
      mealsThisWeek: { logged: 0, expected: 0 },
      // The coach's own plan targets are theirs, not the client's food log.
      targets: TARGETS,
    });
  });
});

describe("migration (forward twice, down, up)", () => {
  it("is idempotent and reversible, and its CHECKs and cascade hold", async () => {
    const fresh = await baseDatabase();
    const forward = await read(MIGRATIONS, MIGRATION);
    await fresh.exec(forward);
    await fresh.exec(forward);
    const plan = randomUUID();
    const assignment = randomUUID();
    const rel = randomUUID();
    await fresh.exec(`
      insert into profiles (id) values ('${COACH_A}'), ('${CLIENT_C}');
      insert into pt_client_relationships (id, trainer_id, client_id, status)
        values ('${rel}', '${COACH_A}', '${CLIENT_C}', 'active');
      insert into nutrition_plans (id, owner_id, name) values ('${plan}', '${COACH_A}', 'P');
      insert into nutrition_plan_assignments (id, plan_id, trainer_id, client_id, relationship_id)
        values ('${assignment}', '${plan}', '${COACH_A}', '${CLIENT_C}', '${rel}');
    `);
    const insert = (kcal: number, protein: number) =>
      fresh.exec(`
        insert into nutrition_plan_assignment_targets
          (assignment_id, trainer_id, daily_kcal, protein_g, carbs_g, fat_g)
        values ('${assignment}', '${COACH_A}', ${kcal}, ${protein}, 0, 0)`);
    await expect(insert(20_001, 0)).rejects.toThrow();
    await expect(insert(2000, 2001)).rejects.toThrow();
    await insert(2500, 180);
    await fresh.exec(
      `delete from nutrition_plan_assignments where id = '${assignment}'`,
    );
    const left = await fresh.query<{ n: number }>(
      "select count(*)::int as n from nutrition_plan_assignment_targets",
    );
    expect(left.rows[0]!.n).toBe(0);

    await fresh.exec(await read(ROLLBACKS, MIGRATION));
    const tables = await fresh.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_name = 'nutrition_plan_assignment_targets'",
    );
    expect(tables.rows[0]!.n).toBe(0);
    await fresh.exec(forward);
    await fresh.close();
  });
});
