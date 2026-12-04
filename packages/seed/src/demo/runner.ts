/**
 * Writes (and removes) the staging demo dataset. Pure data lives in
 * builder.ts; this file owns every database read and write.
 *
 * Seed, in ONE transaction (all or nothing):
 *  1. Find the owner by email (fail clearly if they don't exist).
 *  2. Read what the build depends on: catalogue exercises, goal types, a
 *     trainer tier, and which of the owner's own rows must not be shadowed.
 *  3. Upsert the demo users (auth.users → profiles).
 *  4. Delete every previous demo row (demo-marked id, see ids.ts), so dates
 *     roll forward and nothing duplicates. Users and subscriptions are kept.
 *  5. Give the owner a coach-tier subscription unless they have one the
 *     slot check honours (decided, with every refusal, before step 3). The
 *     owner's legacy usage counters are put back afterwards.
 *  6. Insert the plan with ON CONFLICT DO NOTHING: a demo row never
 *     overwrites a real one. A row whose demo parent was skipped is dropped.
 *
 * Reset (`--reset`), in ONE transaction: restore the owner's role and
 * subscription pointer (and the limits their real subscription gives, keeping
 * their real usage), delete every demo-marked row, any row that still
 * references a demo user through a non-cascading foreign key, then the demo
 * users themselves. The owner's own rows are never touched.
 */

import {
  and,
  desc,
  eq,
  getTableName,
  inArray,
  is,
  isNotNull,
  isNull,
  ne,
  not,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  getTableConfig,
  PgTable,
  type PgColumn,
  type PgDatabase,
} from "drizzle-orm/pg-core";
import * as schema from "@persistence/db/schema";
import {
  analyticsEvents,
  exercises,
  goalTypes,
  nutritionTargets,
  personalRecords,
  profiles,
  ptClientRelationships,
  subscriptionLimits,
  subscriptionTiers,
  userGoals,
  userStreaks,
  userSubscriptions,
} from "@persistence/db/schema";
import {
  buildDemoPlan,
  OWNER_SUBSCRIPTION_ID,
  PLAN_ORDER,
  type DemoContext,
  type DemoPlan,
  type DemoUser,
  type HabitKey,
  type Row,
} from "./builder";
import { EXERCISE_SLOTS, SLOTS, type SlotMap } from "./catalog";
import {
  DEMO_ID_LIKE,
  DEMO_ID_MAX,
  DEMO_ID_MIN,
  demoId,
  isDemoId,
} from "./ids";
import { safeTimeZone } from "./time";
import { SYSTEM_USER_ID } from "../lib/ensureSystemUser";

// Both drivers (postgres.js in the workflow, PGlite in tests) satisfy this.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DemoDb = PgDatabase<any, any, any>;

export class DemoSeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoSeedError";
  }
}

/** user_subscriptions_active_unique's predicate (it ignores expiry). */
const LIVE_STATUSES = ["active", "pending", "trialing", "past_due"];
/** What check_trainer_slots accepts as a coach subscription (if unexpired). */
const HONOURED_STATUSES = ["active", "trialing", "past_due"];
/** Coach-audience plans, roomiest first (packages/subscription-catalog). */
export const PREFERRED_COACH_TIERS = [
  "coach_pro",
  "coach",
  "start_up_coach_plus",
  "individual_trainer",
];
const TRAINER_ROLES = new Set(["personal_trainer", "physiotherapist", "admin"]);
const ROLES = new Set(["user", "personal_trainer", "physiotherapist", "admin"]);

/** SQL: the column holds a demo-marked id (see ids.ts). */
export function isDemo(column: PgColumn | SQL): SQL {
  return sql`(${column} between ${DEMO_ID_MIN}::uuid and ${DEMO_ID_MAX}::uuid and ${column}::text like ${DEMO_ID_LIKE})`;
}

async function rows<T>(db: DemoDb, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown;
  return (
    Array.isArray(result) ? result : (result as { rows: T[] }).rows
  ) as T[];
}

/** Public tables that exist on this database (and whether auth.users does). */
async function existingTables(
  db: DemoDb,
): Promise<{ public: Set<string>; authUsers: boolean }> {
  const found = await rows<{ table_schema: string; table_name: string }>(
    db,
    sql`select table_schema, table_name from information_schema.tables where table_schema in ('public', 'auth')`,
  );
  return {
    public: new Set(
      found.filter((r) => r.table_schema === "public").map((r) => r.table_name),
    ),
    authUsers: found.some(
      (r) => r.table_schema === "auth" && r.table_name === "users",
    ),
  };
}

function idColumn(table: PgTable): PgColumn | undefined {
  return (table as unknown as Record<string, PgColumn | undefined>).id;
}

function column(table: PgTable, name: string): PgColumn {
  const col = (table as unknown as Record<string, PgColumn | undefined>)[name];
  if (!col) throw new Error(`${getTableName(table)} has no column ${name}`);
  return col;
}

/**
 * Columns that identify a demo row, per table (default: `id`). Tables
 * without an `id`, and trigger-written rows that point at demo rows.
 */
const DEMO_COLUMNS: Record<string, string[]> = {
  coach_client_settings: ["relationshipId"],
  coach_session_attendees: ["sessionId", "relationshipId"],
  nutrition_targets: ["userId", "setByUserId"],
  // The live trigger re-records history on every insert.
  nutrition_target_history: ["id", "userId", "setByUserId"],
  // The PR trigger writes random-id rows for demo sets.
  personal_records: ["id", "setId"],
  // The relationship trigger notifies about demo relationships.
  notifications: ["id", "relatedEntityId"],
};

function demoRowFilter(name: string, table: PgTable): SQL {
  const cols = (DEMO_COLUMNS[name] ?? ["id"]).map((c) => column(table, c));
  return or(...cols.map((c) => isDemo(c)))!;
}

// ─── Owner + context ─────────────────────────────────────────────────────────

export interface Owner {
  id: string;
  email: string;
  fullName: string | null;
  timezone: string;
  role: string | null;
  subscriptionId: string | null;
}

export async function resolveOwner(db: DemoDb, email: string): Promise<Owner> {
  const found = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      fullName: profiles.fullName,
      timezone: profiles.timezone,
      role: profiles.role,
      subscriptionId: profiles.subscriptionId,
      deletedAt: profiles.deletedAt,
    })
    .from(profiles)
    .where(sql`lower(${profiles.email}) = lower(${email.trim()})`)
    .limit(2);
  const owner = found[0];
  if (!owner) {
    throw new DemoSeedError(
      `No account with email ${email} exists on this database. Sign up in the staging app first, then run the demo seed again.`,
    );
  }
  if (owner.deletedAt) {
    throw new DemoSeedError(
      `The account ${email} is scheduled for deletion; restore it first.`,
    );
  }
  if (isDemoId(owner.id)) {
    throw new DemoSeedError(`${email} is a demo user, not a real account.`);
  }
  return {
    id: owner.id,
    email: owner.email ?? email,
    fullName: owner.fullName,
    timezone: safeTimeZone(owner.timezone),
    role: owner.role,
    subscriptionId: owner.subscriptionId,
  };
}

/** Refuse to graft a second owner onto a demo set that belongs to someone else. */
async function assertDemoBelongsTo(db: DemoDb, owner: Owner): Promise<void> {
  const sub = await db
    .select({ userId: userSubscriptions.userId })
    .from(userSubscriptions)
    .where(eq(userSubscriptions.id, OWNER_SUBSCRIPTION_ID));
  const rel = await db
    .select({ clientId: ptClientRelationships.clientId })
    .from(ptClientRelationships)
    .where(eq(ptClientRelationships.id, demoId("relationship:coach-owner")));
  const other = [
    ...sub.map((r) => r.userId),
    ...rel.map((r) => r.clientId),
  ].find((id) => id !== owner.id);
  if (other) {
    throw new DemoSeedError(
      "The demo data on this database belongs to a different account. Run the demo reset for that account first.",
    );
  }
}

export async function resolveContext(
  db: DemoDb,
  owner: Owner,
  now: Date,
): Promise<DemoContext> {
  const names = [...new Set(SLOTS.flatMap((s) => [...EXERCISE_SLOTS[s]]))];
  const catalogue = await db
    .select({ id: exercises.id, name: exercises.name })
    .from(exercises)
    .where(
      and(
        eq(exercises.createdBy, SYSTEM_USER_ID),
        inArray(exercises.name, names),
      ),
    )
    .orderBy(exercises.createdAt, exercises.id);
  const byName = new Map<string, string>();
  for (const e of catalogue) if (!byName.has(e.name)) byName.set(e.name, e.id);

  // Exercises the owner already holds a real record for are skipped, so the
  // database's PR trigger can never raise (or replace) one of their records.
  const ownRecords = await db
    .selectDistinct({ exerciseId: personalRecords.exerciseId })
    .from(personalRecords)
    .where(
      and(
        eq(personalRecords.userId, owner.id),
        not(isDemo(personalRecords.id)),
        or(isNull(personalRecords.setId), not(isDemo(personalRecords.setId))),
      ),
    );
  const ruledOut = new Set(ownRecords.map((r) => r.exerciseId));

  const athlete: SlotMap = {};
  const clients: SlotMap = {};
  for (const slot of SLOTS) {
    const ids = EXERCISE_SLOTS[slot]
      .map((n) => byName.get(n))
      .filter((id): id is string => !!id);
    if (ids[0]) clients[slot] = ids[0];
    const free = ids.find((id) => !ruledOut.has(id));
    if (free) athlete[slot] = free;
  }
  if (Object.keys(clients).length < Math.ceil(SLOTS.length / 2)) {
    throw new DemoSeedError(
      "The exercise catalogue is missing on this database. Run the seed workflow with dataset=exercises first.",
    );
  }

  const habitTypes = await db
    .select({ id: goalTypes.id, name: goalTypes.name })
    .from(goalTypes)
    .where(inArray(goalTypes.name, ["water", "steps", "sleep"]));
  const ownGoals = await db
    .select({ goalTypeId: userGoals.goalTypeId })
    .from(userGoals)
    .where(and(eq(userGoals.userId, owner.id), not(isDemo(userGoals.id))));
  const taken = new Set(ownGoals.map((g) => g.goalTypeId));
  const habitGoalTypeIds: Partial<Record<HabitKey, string>> = {};
  for (const t of habitTypes) {
    if (!taken.has(t.id)) habitGoalTypeIds[t.name as HabitKey] = t.id;
  }

  const ownTargets = await db
    .select({ userId: nutritionTargets.userId })
    .from(nutritionTargets)
    .where(
      and(
        eq(nutritionTargets.userId, owner.id),
        or(
          isNull(nutritionTargets.setByUserId),
          not(isDemo(nutritionTargets.setByUserId)),
        ),
      ),
    );
  const ownStreaks = await db
    .select({ type: userStreaks.streakType, goal: userStreaks.sourceGoalId })
    .from(userStreaks)
    .where(and(eq(userStreaks.userId, owner.id), not(isDemo(userStreaks.id))));

  const tiers = await db
    .select({
      tierName: subscriptionTiers.tierName,
      limit: subscriptionTiers.trainerClientLimit,
    })
    .from(subscriptionTiers)
    .where(
      and(
        eq(subscriptionTiers.isTrainerTier, true),
        or(
          isNull(subscriptionTiers.isActive),
          eq(subscriptionTiers.isActive, true),
        ),
      ),
    )
    .orderBy(sql`${subscriptionTiers.trainerClientLimit} desc nulls last`);
  // A coach plan, roomy enough for real clients too; any trainer tier else.
  const coachTier =
    PREFERRED_COACH_TIERS.find((name) =>
      tiers.some((t) => t.tierName === name),
    ) ?? tiers[0]?.tierName;
  if (!coachTier) {
    throw new DemoSeedError(
      "No active trainer subscription tier exists on this database.",
    );
  }

  return {
    now,
    owner: { id: owner.id, fullName: owner.fullName, timezone: owner.timezone },
    exercises: { athlete, clients },
    habitGoalTypeIds,
    ownerHasTargets: ownTargets.length > 0,
    ownerHasWorkoutStreak: ownStreaks.some(
      (s) => s.type === "workout_streak" && s.goal === null,
    ),
    ownerHasHabitStreak: ownStreaks.some(
      (s) => s.type === "habit_streak" && s.goal === null,
    ),
    coachTier,
  };
}

// ─── Writes ──────────────────────────────────────────────────────────────────

async function upsertUsers(
  db: DemoDb,
  users: DemoUser[],
  authUsers: boolean,
): Promise<void> {
  for (const u of users) {
    if (authUsers) {
      // GoTrue scans the token columns into non-nullable strings: write ''
      // (see 20260910223211_repair_null_gotrue_token_columns.sql). No
      // password, so nobody can sign in as a demo user.
      await db.execute(sql`
        insert into auth.users
          (instance_id, id, aud, role, email, encrypted_password,
           email_confirmed_at, created_at, updated_at,
           raw_app_meta_data, raw_user_meta_data,
           confirmation_token, recovery_token, email_change,
           email_change_token_new, email_change_token_current,
           phone_change, phone_change_token, reauthentication_token)
        values
          ('00000000-0000-0000-0000-000000000000', ${u.id}, 'authenticated',
           'authenticated', ${u.email}, '', now(), now(), now(),
           ${JSON.stringify({ provider: "email", providers: ["email"], demo_seed: true })}::jsonb,
           ${JSON.stringify({ full_name: u.profile.fullName, username: u.profile.username })}::jsonb,
           '', '', '', '', '', '', '', '')
        on conflict (id) do nothing
      `);
    }
    const set = Object.fromEntries(
      Object.entries(u.profile).filter(([key]) => key !== "id"),
    );
    await db
      .insert(profiles)
      .values(u.profile)
      .onConflictDoUpdate({ target: profiles.id, set });
  }
}

export interface OwnerSubscriptionOutcome {
  action: "existing_coach_subscription" | "granted" | "kept";
  tierName: string;
}

function liveFilter(): SQL {
  return and(
    or(
      inArray(userSubscriptions.paymentStatus, LIVE_STATUSES),
      and(
        eq(userSubscriptions.paymentStatus, "cancelled"),
        isNotNull(userSubscriptions.expiresAt),
        sql`${userSubscriptions.expiresAt} > now()`,
      ),
    ),
    or(
      isNull(userSubscriptions.expiresAt),
      sql`${userSubscriptions.expiresAt} > now()`,
    ),
  )!;
}

/** What the seed will do about the owner's subscription, decided up front. */
type SubscriptionDecision =
  | { action: "existing_coach_subscription"; tierName: string }
  | { action: "grant"; tierName: string };

/** Active, non-AI client relationships the plan gives the owner as coach. */
export function demoOwnerActiveClients(plan: DemoPlan): number {
  return plan.steps
    .filter((s) => s.name === "pt_client_relationships")
    .flatMap((s) => s.rows)
    .filter(
      (r) =>
        r.trainerId === plan.ownerId &&
        r.status === "active" &&
        r.isAiTrainer !== true,
    ).length;
}

function describeSubscription(s: {
  tierName: string;
  paymentStatus: string | null;
  expiresAt: Date | null;
  expired: boolean;
}): string {
  const expiry = s.expiresAt
    ? ` ${s.expired ? "that expired" : "running until"} ${s.expiresAt.toISOString()}`
    : "";
  return `a ${s.tierName} subscription with payment_status '${s.paymentStatus}'${expiry}`;
}

/**
 * The database's slot check (check_trainer_slots) must accept every active
 * client the demo gives the owner, on top of their real ones. Refuse up front
 * rather than fail half way through on the slot trigger.
 */
async function assertClientHeadroom(
  db: DemoDb,
  owner: Owner,
  tierName: string,
  limit: number | null,
  demoClients: number,
): Promise<void> {
  const real = await db
    .select({ id: ptClientRelationships.id })
    .from(ptClientRelationships)
    .where(
      and(
        eq(ptClientRelationships.trainerId, owner.id),
        eq(ptClientRelationships.status, "active"),
        or(
          isNull(ptClientRelationships.isAiTrainer),
          eq(ptClientRelationships.isAiTrainer, false),
        ),
        not(isDemo(ptClientRelationships.id)),
      ),
    );
  const needed = real.length + demoClients;
  if (limit === null || needed > limit) {
    throw new DemoSeedError(
      `The ${tierName} plan allows ${limit ?? 0} active clients; ${owner.email} has ${real.length} real active clients and the demo adds ${demoClients}, so ${needed} slots are needed. On staging, end or pause enough of the account's real client relationships, or move it to a trainer tier with at least ${needed} client slots (subscription_tiers.trainer_client_limit), then run again.`,
    );
  }
}

/**
 * Coach mode needs a trainer-tier subscription that check_trainer_slots
 * honours (active/trialing/past_due, unexpired, the profile's pointer) with
 * room for the demo clients. Keep such a real one; otherwise the seed grants a
 * demo-marked one, which needs no real row in the live unique index
 * (user_subscriptions_active_unique ignores expiry). Read-only: runs before
 * anything is written, and refuses anything else with what to change.
 */
async function decideOwnerSubscription(
  db: DemoDb,
  owner: Owner,
  grantTier: string,
  demoClients: number,
): Promise<SubscriptionDecision> {
  const subs = await db
    .select({
      id: userSubscriptions.id,
      tierName: userSubscriptions.tierName,
      paymentStatus: userSubscriptions.paymentStatus,
      expiresAt: userSubscriptions.expiresAt,
      expired: sql<boolean>`(${userSubscriptions.expiresAt} is not null and ${userSubscriptions.expiresAt} <= now())`,
      isTrainerTier: subscriptionTiers.isTrainerTier,
      limit: subscriptionTiers.trainerClientLimit,
    })
    .from(userSubscriptions)
    .leftJoin(
      subscriptionTiers,
      eq(subscriptionTiers.tierName, userSubscriptions.tierName),
    )
    .where(
      and(
        eq(userSubscriptions.userId, owner.id),
        ne(userSubscriptions.id, OWNER_SUBSCRIPTION_ID),
      ),
    )
    .orderBy(desc(userSubscriptions.createdAt));

  const coach = subs.find(
    (s) =>
      s.isTrainerTier === true &&
      HONOURED_STATUSES.includes(s.paymentStatus ?? "") &&
      !s.expired,
  );
  if (coach) {
    if (owner.subscriptionId !== coach.id) {
      throw new DemoSeedError(
        `${owner.email} has an active ${coach.tierName} subscription, but their profile's subscription_id doesn't point at it, so the database's slot check won't accept clients. Set profiles.subscription_id to ${coach.id} on staging, then run again.`,
      );
    }
    await assertClientHeadroom(
      db,
      owner,
      coach.tierName,
      coach.limit,
      demoClients,
    );
    return { action: "existing_coach_subscription", tierName: coach.tierName };
  }

  // Any of these blocks the demo grant in user_subscriptions_active_unique,
  // whatever its expiry.
  const blocking = subs.find((s) =>
    LIVE_STATUSES.includes(s.paymentStatus ?? ""),
  );
  if (blocking) {
    const coachHint =
      blocking.isTrainerTier === true && !blocking.expired
        ? " (or, to coach on it, make it 'active')"
        : "";
    throw new DemoSeedError(
      `${owner.email} has ${describeSubscription(blocking)} on this database, which the demo seed can't use as a coach subscription, and the database allows only one active/pending/trialing/past_due subscription per account. The demo seed won't replace a real subscription: set its payment_status to 'expired' on staging${coachHint}, then run again.`,
    );
  }
  const stillRunning = subs.find(
    (s) => s.paymentStatus === "cancelled" && s.expiresAt && !s.expired,
  );
  if (stillRunning) {
    throw new DemoSeedError(
      `${owner.email} has ${describeSubscription(stillRunning)} on this database, which the database's slot check doesn't honour. The demo seed won't replace a real subscription: move its expires_at into the past on staging, then run again.`,
    );
  }

  const tier = await db
    .select({ limit: subscriptionTiers.trainerClientLimit })
    .from(subscriptionTiers)
    .where(eq(subscriptionTiers.tierName, grantTier));
  await assertClientHeadroom(
    db,
    owner,
    grantTier,
    tier[0]?.limit ?? null,
    demoClients,
  );
  return { action: "grant", tierName: grantTier };
}

/**
 * Grants the owner a demo-marked coach subscription (decided above), recording
 * the role and pointer it replaces so reset can restore them.
 */
async function grantOwnerSubscription(
  db: DemoDb,
  owner: Owner,
  tierName: string,
): Promise<OwnerSubscriptionOutcome> {
  const ours = await db
    .select({ metadata: userSubscriptions.metadata })
    .from(userSubscriptions)
    .where(eq(userSubscriptions.id, OWNER_SUBSCRIPTION_ID));
  // First grant only: remember what the grant (and its role-sync trigger)
  // will change, so reset can put it back exactly.
  const previous = ours[0]?.metadata ?? {
    demo_seed: true,
    previous_role: owner.role ?? "user",
    previous_subscription_id: owner.subscriptionId,
  };
  await db
    .insert(userSubscriptions)
    .values({
      id: OWNER_SUBSCRIPTION_ID,
      userId: owner.id,
      tierName,
      paymentStatus: "active",
      billingCycle: "monthly",
      metadata: previous,
    })
    .onConflictDoUpdate({
      target: userSubscriptions.id,
      set: {
        tierName,
        paymentStatus: "active",
        expiresAt: null,
        cancelledAt: null,
      },
    });
  // The database's role-sync trigger sets these too; set them explicitly so
  // the result doesn't depend on it, keeping an admin an admin.
  const previousRole =
    typeof previous.previous_role === "string"
      ? previous.previous_role
      : "user";
  await db
    .update(profiles)
    .set({
      role: TRAINER_ROLES.has(previousRole)
        ? (previousRole as "personal_trainer" | "physiotherapist" | "admin")
        : "personal_trainer",
      subscriptionId: OWNER_SUBSCRIPTION_ID,
    })
    .where(eq(profiles.id, owner.id));
  return { action: ours[0] ? "kept" : "granted", tierName };
}

// ─── Legacy usage counters ───────────────────────────────────────────────────

/** The owner's real usage (count + period) per legacy limit type. */
type Usage = {
  limitType: string;
  currentCount: number | null;
  resetDate: Date | null;
}[];

async function readUsage(
  db: DemoDb,
  userId: string,
  tables: Set<string>,
): Promise<Usage> {
  if (!tables.has("subscription_limits")) return [];
  return db
    .select({
      limitType: subscriptionLimits.limitType,
      currentCount: subscriptionLimits.currentCount,
      resetDate: subscriptionLimits.resetDate,
    })
    .from(subscriptionLimits)
    .where(eq(subscriptionLimits.userId, userId));
}

/**
 * Puts usage back on the rows that still exist. The tier fields
 * (limit_value, which rows exist) stay whatever the subscription trigger set
 * for the owner's real subscription; only the demo's own effect on usage is
 * undone (the workouts trigger counts demo workouts, the grant re-dates the
 * AI period). Rows absent from the snapshot go to zero usage.
 */
async function writeUsage(
  db: DemoDb,
  userId: string,
  usage: Usage,
  tables: Set<string>,
): Promise<void> {
  if (!tables.has("subscription_limits")) return;
  // A row that didn't exist before (the grant's trigger made it, then the
  // demo workouts counted on it) holds no real usage.
  const known = usage.map((u) => u.limitType);
  await db
    .update(subscriptionLimits)
    .set({ currentCount: 0 })
    .where(
      and(
        eq(subscriptionLimits.userId, userId),
        known.length > 0
          ? not(inArray(subscriptionLimits.limitType, known))
          : undefined,
      ),
    );
  for (const u of usage) {
    await db
      .update(subscriptionLimits)
      .set({ currentCount: u.currentCount, resetDate: u.resetDate })
      .where(
        and(
          eq(subscriptionLimits.userId, userId),
          eq(subscriptionLimits.limitType, u.limitType),
        ),
      );
  }
}

/** Deletes demo rows of every plan table, children first. */
async function purgeDemoRows(
  db: DemoDb,
  tables: Set<string>,
  keep: ReadonlySet<string>,
): Promise<void> {
  for (const step of [...PLAN_ORDER].reverse()) {
    if (keep.has(step.name) || !tables.has(step.name)) continue;
    await db.delete(step.table).where(demoRowFilter(step.name, step.table));
  }
}

export interface StepSummary {
  planned: number;
  inserted: number;
  /** Rows skipped: a real row already holds the key, or a demo parent was skipped. */
  skipped: number;
  missingTable?: boolean;
}

/** A row can go in only if every demo id it points at went in first. */
function parentsPresent(row: Row, inserted: ReadonlySet<string>): boolean {
  for (const [key, value] of Object.entries(row)) {
    if (key !== "id" && isDemoId(value) && !inserted.has(value)) return false;
  }
  return true;
}

const CHUNK = 200;

async function insertPlan(
  db: DemoDb,
  plan: DemoPlan,
  tables: Set<string>,
): Promise<Record<string, StepSummary>> {
  const inserted = new Set<string>(plan.users.map((u) => u.id));
  const summary: Record<string, StepSummary> = {};
  // Each update runs as soon as every row it touches exists: the demo
  // coach's subscription pointer must be set before the database's slot
  // check sees their first active client.
  let pending = [...plan.updates];
  const applyReady = async () => {
    const waiting: typeof pending = [];
    for (const u of pending) {
      if (!inserted.has(u.id) || !parentsPresent(u.set, inserted)) {
        waiting.push(u);
        continue;
      }
      await db
        .update(u.table)
        .set(u.set)
        .where(eq(column(u.table, "id"), u.id));
    }
    pending = waiting;
  };
  for (const step of plan.steps) {
    await applyReady();
    const planned = step.rows.length;
    if (planned === 0) continue;
    if (!tables.has(step.name)) {
      summary[step.name] = {
        planned,
        inserted: 0,
        skipped: planned,
        missingTable: true,
      };
      continue;
    }
    const ready = step.rows.filter((r) => parentsPresent(r, inserted));
    const pk = idColumn(step.table);
    let count = 0;
    for (let i = 0; i < ready.length; i += CHUNK) {
      const chunk = ready.slice(i, i + CHUNK);
      if (pk) {
        const done = (await db
          .insert(step.table)
          .values(chunk)
          .onConflictDoNothing()
          .returning({ id: pk })) as { id: string }[];
        for (const r of done) inserted.add(r.id);
        count += done.length;
      } else {
        const done = (await db
          .insert(step.table)
          .values(chunk)
          .onConflictDoNothing()
          .returning()) as unknown[];
        count += done.length;
      }
    }
    summary[step.name] = { planned, inserted: count, skipped: planned - count };
  }
  await applyReady();
  return summary;
}

export interface SeedResult {
  ownerId: string;
  users: number;
  subscription: OwnerSubscriptionOutcome;
  steps: Record<string, StepSummary>;
  scenarios: DemoPlan["scenarios"];
}

export async function seedDemo(
  db: DemoDb,
  input: { email: string; now?: Date },
): Promise<SeedResult> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const tables = await existingTables(tx);
    const owner = await resolveOwner(tx, input.email);
    await assertDemoBelongsTo(tx, owner);
    const ctx = await resolveContext(tx, owner, now);
    const plan = buildDemoPlan(ctx);
    // Every subscription refusal happens here, before anything is written.
    const decision = await decideOwnerSubscription(
      tx,
      owner,
      ctx.coachTier,
      demoOwnerActiveClients(plan),
    );
    await upsertUsers(tx, plan.users, tables.authUsers);
    await purgeDemoRows(tx, tables.public, new Set(["user_subscriptions"]));
    // Real usage, before the grant's trigger and the demo workouts move it.
    const usage = await readUsage(tx, owner.id, tables.public);
    const subscription: OwnerSubscriptionOutcome =
      decision.action === "grant"
        ? await grantOwnerSubscription(tx, owner, decision.tierName)
        : decision;
    const steps = await insertPlan(tx, plan, tables.public);
    await writeUsage(tx, owner.id, usage, tables.public);
    return {
      ownerId: owner.id,
      users: plan.users.length,
      subscription,
      steps,
      scenarios: plan.scenarios,
    };
  });
}

// ─── Reset ───────────────────────────────────────────────────────────────────

/** Puts the owner's role and subscription pointer back, then drops ours. */
async function restoreOwner(
  db: DemoDb,
  tables: Set<string>,
): Promise<string | null> {
  const ours = await db
    .select({
      userId: userSubscriptions.userId,
      metadata: userSubscriptions.metadata,
    })
    .from(userSubscriptions)
    .where(eq(userSubscriptions.id, OWNER_SUBSCRIPTION_ID));
  const row = ours[0];
  if (!row) return null;
  const meta = row.metadata ?? {};
  // Real usage now (the seed never moved it); the limits are recomputed below.
  const usage = await readUsage(db, row.userId, tables);
  await db
    .update(profiles)
    .set({ subscriptionId: null })
    .where(
      and(
        eq(profiles.id, row.userId),
        eq(profiles.subscriptionId, OWNER_SUBSCRIPTION_ID),
      ),
    );
  await db
    .delete(userSubscriptions)
    .where(eq(userSubscriptions.id, OWNER_SUBSCRIPTION_ID));
  // Recompute the trigger-maintained limits; a database without the legacy
  // function just skips this (savepoint).
  try {
    await db.transaction(async (sp) => {
      await sp.execute(
        sql`select update_subscription_limits(${row.userId}::uuid)`,
      );
    });
  } catch {
    // Not present on this database.
  }
  // That recompute keeps the tier fields only: usage stays the owner's own.
  await writeUsage(db, row.userId, usage, tables);
  const stillLive = await db
    .select({ id: userSubscriptions.id })
    .from(userSubscriptions)
    .where(and(eq(userSubscriptions.userId, row.userId), liveFilter()))
    .orderBy(desc(userSubscriptions.createdAt))
    .limit(1);
  if (stillLive[0]) {
    // They subscribed for real since: that subscription decides their role.
    await db
      .update(profiles)
      .set({ subscriptionId: stillLive[0].id })
      .where(and(eq(profiles.id, row.userId), isNull(profiles.subscriptionId)));
    return row.userId;
  }
  const previousRole =
    typeof meta.previous_role === "string" ? meta.previous_role : "user";
  const previousSub =
    typeof meta.previous_subscription_id === "string"
      ? meta.previous_subscription_id
      : null;
  const subExists = previousSub
    ? (
        await db
          .select({ id: userSubscriptions.id })
          .from(userSubscriptions)
          .where(eq(userSubscriptions.id, previousSub))
      ).length > 0
    : false;
  await db
    .update(profiles)
    .set({
      role: (ROLES.has(previousRole) ? previousRole : "user") as "user",
      subscriptionId: subExists ? previousSub : null,
    })
    .where(eq(profiles.id, row.userId));
  return row.userId;
}

/** Every table in the Drizzle schema, with FKs to profiles that don't cascade. */
function blockingProfileReferences(): {
  table: PgTable;
  name: string;
  column: PgColumn;
}[] {
  const out: { table: PgTable; name: string; column: PgColumn }[] = [];
  for (const value of Object.values(schema)) {
    if (!is(value, PgTable)) continue;
    const cfg = getTableConfig(value);
    for (const fk of cfg.foreignKeys) {
      const ref = fk.reference();
      if (getTableName(ref.foreignTable) !== "profiles") continue;
      if (fk.onDelete === "cascade" || fk.onDelete === "set null") continue;
      if (cfg.name === "profiles") continue;
      out.push({ table: value, name: cfg.name, column: ref.columns[0]! });
    }
  }
  return out;
}

export interface ResetResult {
  ownerRestored: string | null;
  demoUsersRemoved: number;
}

export async function resetDemo(db: DemoDb): Promise<ResetResult> {
  return db.transaction(async (tx) => {
    const tables = await existingTables(tx);
    const ownerRestored = await restoreOwner(tx, tables.public);
    // Demo profiles point at demo subscriptions (no-action FK): unhook first.
    await tx
      .update(profiles)
      .set({ subscriptionId: null })
      .where(isDemo(profiles.id));
    await purgeDemoRows(tx, tables.public, new Set());
    // Rows the app created about demo users that would block their delete.
    for (const ref of blockingProfileReferences()) {
      if (!tables.public.has(ref.name)) continue;
      await tx.delete(ref.table).where(isDemo(ref.column));
    }
    // The signup trigger logged a `registration_completed` event per demo
    // user; its FK is SET NULL, so remove them rather than orphan them.
    if (tables.public.has("analytics_events")) {
      await tx.delete(analyticsEvents).where(isDemo(analyticsEvents.userId));
    }
    const removed = await tx
      .delete(profiles)
      .where(isDemo(profiles.id))
      .returning({ id: profiles.id });
    if (tables.authUsers) {
      await tx.execute(sql`delete from auth.users where ${isDemo(sql`id`)}`);
    }
    return { ownerRestored, demoUsersRemoved: removed.length };
  });
}
