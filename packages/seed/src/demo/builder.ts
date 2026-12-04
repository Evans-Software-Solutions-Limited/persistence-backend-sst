/**
 * Builds the staging demo dataset as plain rows (no database access), so it
 * can be tested on its own and replayed idempotently by runner.ts.
 *
 * Every row has a deterministic demo id (ids.ts) derived from a stable key,
 * so two builds from the same context produce byte-identical rows and the
 * runner can re-insert them without duplicates. Rows that belong to the
 * owner (their workout history, nutrition, habits…) carry demo ids too; the
 * owner's own rows are never written, updated or deleted.
 *
 * What it builds, screen by screen, is listed in packages/seed/README.md.
 */

import type { PgTable } from "drizzle-orm/pg-core";
import {
  bodyMeasurements,
  clientAiSummaries,
  coachClientProfiles,
  coachClientSettings,
  coachClientSetupItems,
  coachEvents,
  coachFormRequests,
  coachFormResponses,
  coachForms,
  coachFormSchedules,
  coachFormVersions,
  coachResourceAssignments,
  coachResources,
  coachSessionAttendees,
  coachSessions,
  dataSharingConsents,
  exerciseSets,
  habitCompletions,
  habitConfigs,
  mealItems,
  meals,
  notifications,
  nutritionEntries,
  nutritionPlanAssignments,
  nutritionPlanItems,
  nutritionPlanMeals,
  nutritionPlans,
  nutritionTargetHistory,
  nutritionTargets,
  personalRecords,
  profiles,
  programAssignments,
  programWorkouts,
  progressPhotoSets,
  progressPhotos,
  ptClientRelationships,
  recipeIngredients,
  recipes,
  sessionExercises,
  shoppingListPlans,
  trainerClientNotes,
  trainerInviteCodes,
  userGoals,
  userMeals,
  userStreaks,
  userSubscriptions,
  waterLog,
  workoutAssignments,
  workoutExercises,
  workoutPrograms,
  workouts,
  workoutSessions,
} from "@persistence/db";
import {
  CLIENT_SCENARIOS,
  DEMO_CLIENTS,
  DEMO_COACH,
  FOODS,
  MEAL_SLOTS,
  RESOURCE_LINKS,
  STARTER_FORM,
  WEEKLY_CHECK_IN,
  WORKOUTS,
  demoEmail,
  demoUsername,
  type ClientScenario,
  type DemoPerson,
  type FoodLine,
  type MealSlot,
  type SlotMap,
  type WorkoutKey,
  type WorkoutSpec,
} from "./catalog";
import { demoId, hashUnit, stableUuid } from "./ids";
import {
  addDays,
  addMinutes,
  isoWeekKey,
  isoWeekday,
  localDate,
  mondayOf,
  zonedInstant,
} from "./time";

// ─── Public types ─────────────────────────────────────────────────────────────

export type HabitKey = "water" | "steps" | "sleep";

export interface DemoContext {
  now: Date;
  owner: { id: string; fullName: string | null; timezone: string };
  /** Catalogue exercise ids per slot: the owner's (some ruled out) and clients'. */
  exercises: { athlete: SlotMap; clients: SlotMap };
  /** goal_types ids for the habits the owner does NOT already have. */
  habitGoalTypeIds: Partial<Record<HabitKey, string>>;
  ownerHasTargets: boolean;
  ownerHasWorkoutStreak: boolean;
  ownerHasHabitStreak: boolean;
  /** A trainer tier for the demo coach's subscription (slot check). */
  coachTier: string;
}

export type Row = Record<string, unknown>;

export interface PlanStep {
  /** The table's SQL name (for logs and filters). */
  name: string;
  table: PgTable;
  rows: Row[];
}

export interface PlanUpdate {
  name: string;
  table: PgTable;
  id: string;
  set: Row;
}

export interface DemoUser {
  key: string;
  id: string;
  email: string;
  profile: typeof profiles.$inferInsert;
}

export interface DemoPlan {
  ownerId: string;
  users: DemoUser[];
  steps: PlanStep[];
  /** Applied after every insert (circular references). */
  updates: PlanUpdate[];
  /** Which client user / profile id plays each coach-side scenario. */
  scenarios: Record<
    ClientScenario,
    { userId: string | null; profileId: string }
  >;
}

// ─── Builder internals ────────────────────────────────────────────────────────

type Insert<T extends PgTable> = T["$inferInsert"];

const num = (n: number, dp = 2) =>
  (Math.round(n * 10 ** dp) / 10 ** dp).toString();

/** Rounds a weight to the nearest plate step. */
const plate = (kg: number) => Math.max(2, Math.round(kg / 1.25) * 1.25);

interface TrainingSession {
  key: string;
  day: string;
  time: string;
  workoutId: string;
  spec: WorkoutSpec;
  /** Weeks of training before this session (drives progression). */
  week: number;
  rating?: number;
  note?: string;
}

class Plan {
  readonly steps = new Map<string, { table: PgTable; rows: Row[] }>();
  readonly updates: PlanUpdate[] = [];
  /** Best set per (user, exercise) for each record type. */
  private records = new Map<
    string,
    {
      userId: string;
      exerciseId: string;
      type: string;
      value: number;
      setId: string;
      at: Date;
    }
  >();

  private readonly order: { name: string; table: PgTable }[];

  constructor(order: { name: string; table: PgTable }[]) {
    this.order = order;
    for (const s of order) this.steps.set(s.name, { table: s.table, rows: [] });
  }

  add<T extends PgTable>(name: string, row: Insert<T>): void {
    const step = this.steps.get(name);
    if (!step) throw new Error(`unknown plan step ${name}`);
    step.rows.push(row as Row);
  }

  update(name: string, table: PgTable, id: string, set: Row): void {
    this.updates.push({ name, table, id, set });
  }

  record(
    userId: string,
    exerciseId: string,
    type: string,
    value: number,
    setId: string,
    at: Date,
  ): boolean {
    const key = `${userId}:${exerciseId}:${type}`;
    const best = this.records.get(key);
    if (best && best.value >= value) return false;
    this.records.set(key, { userId, exerciseId, type, value, setId, at });
    return true;
  }

  flushRecords(): void {
    for (const [key, r] of this.records) {
      this.add<typeof personalRecords>("personal_records", {
        id: demoId(`pr:${key}`),
        userId: r.userId,
        exerciseId: r.exerciseId,
        recordType: r.type as Insert<typeof personalRecords>["recordType"],
        value: num(r.value),
        setId: r.setId,
        achievedAt: r.at,
      });
    }
  }

  toSteps(): PlanStep[] {
    return this.order.map((s) => ({
      name: s.name,
      table: s.table,
      rows: this.steps.get(s.name)!.rows,
    }));
  }
}

/**
 * Insert order: parents before children. The runner deletes in the reverse
 * order. Every table the demo writes is listed here, except auth.users and
 * profiles (users are upserted first) and the owner's subscription (runner).
 */
export const PLAN_ORDER: { name: string; table: PgTable }[] = [
  { name: "user_subscriptions", table: userSubscriptions },
  { name: "workouts", table: workouts },
  { name: "workout_exercises", table: workoutExercises },
  { name: "workout_programs", table: workoutPrograms },
  { name: "program_workouts", table: programWorkouts },
  { name: "pt_client_relationships", table: ptClientRelationships },
  { name: "coach_client_profiles", table: coachClientProfiles },
  { name: "coach_client_settings", table: coachClientSettings },
  { name: "data_sharing_consents", table: dataSharingConsents },
  { name: "trainer_invite_codes", table: trainerInviteCodes },
  { name: "program_assignments", table: programAssignments },
  { name: "workout_sessions", table: workoutSessions },
  { name: "session_exercises", table: sessionExercises },
  { name: "exercise_sets", table: exerciseSets },
  { name: "personal_records", table: personalRecords },
  { name: "workout_assignments", table: workoutAssignments },
  { name: "body_measurements", table: bodyMeasurements },
  { name: "user_goals", table: userGoals },
  { name: "habit_configs", table: habitConfigs },
  { name: "habit_completions", table: habitCompletions },
  { name: "user_streaks", table: userStreaks },
  { name: "nutrition_targets", table: nutritionTargets },
  { name: "nutrition_target_history", table: nutritionTargetHistory },
  { name: "recipes", table: recipes },
  { name: "recipe_ingredients", table: recipeIngredients },
  { name: "meals", table: meals },
  { name: "meal_items", table: mealItems },
  { name: "user_meals", table: userMeals },
  { name: "nutrition_entries", table: nutritionEntries },
  { name: "water_log", table: waterLog },
  { name: "nutrition_plans", table: nutritionPlans },
  { name: "nutrition_plan_meals", table: nutritionPlanMeals },
  { name: "nutrition_plan_items", table: nutritionPlanItems },
  { name: "nutrition_plan_assignments", table: nutritionPlanAssignments },
  { name: "shopping_list_plans", table: shoppingListPlans },
  { name: "coach_forms", table: coachForms },
  { name: "coach_form_versions", table: coachFormVersions },
  { name: "coach_form_schedules", table: coachFormSchedules },
  { name: "coach_form_requests", table: coachFormRequests },
  { name: "coach_form_responses", table: coachFormResponses },
  { name: "progress_photo_sets", table: progressPhotoSets },
  { name: "progress_photos", table: progressPhotos },
  { name: "coach_resources", table: coachResources },
  { name: "coach_resource_assignments", table: coachResourceAssignments },
  // After forms, programmes and resources: its ref_id points at them.
  { name: "coach_client_setup_items", table: coachClientSetupItems },
  { name: "coach_sessions", table: coachSessions },
  { name: "coach_session_attendees", table: coachSessionAttendees },
  { name: "trainer_client_notes", table: trainerClientNotes },
  { name: "client_ai_summaries", table: clientAiSummaries },
  { name: "coach_events", table: coachEvents },
  { name: "notifications", table: notifications },
];

// ─── The build ────────────────────────────────────────────────────────────────

const COACH_ID = demoId("user:coach");
const OWNER_SUBSCRIPTION_KEY = "owner-subscription";
const CONSENT_VERSION = "v1-2026-07";

/** The id of the owner's demo coach-tier subscription (managed by runner). */
export const OWNER_SUBSCRIPTION_ID = demoId(OWNER_SUBSCRIPTION_KEY);
/** The demo coach's user id. */
export const DEMO_COACH_ID = COACH_ID;

export function buildDemoPlan(ctx: DemoContext): DemoPlan {
  const p = new Plan(PLAN_ORDER);
  const tz = ctx.owner.timezone;
  const now = ctx.now;
  const today = localDate(now, tz);
  const monday = mondayOf(today);
  const yesterday = addDays(today, -1);
  const at = (day: string, hhmm: string) => zonedInstant(day, hhmm, tz);
  const isPast = (d: Date) => d.getTime() < now.getTime();
  const ownerId = ctx.owner.id;
  /** An instant no later than a minute ago (nothing is logged in the future). */
  const past = (d: Date) => (isPast(d) ? d : addMinutes(now, -1));

  // ── Users ──────────────────────────────────────────────────────────────────
  const users: DemoUser[] = [];
  const personUser = (
    person: DemoPerson,
    role: "user" | "personal_trainer",
    joinedDaysAgo: number,
  ): string => {
    const id = demoId(`user:${person.key}`);
    users.push({
      key: person.key,
      id,
      email: demoEmail(person.key),
      profile: {
        id,
        email: demoEmail(person.key),
        fullName: person.fullName,
        username: demoUsername(person.key),
        role,
        fitnessLevel: person.fitnessLevel,
        gender: person.gender,
        heightCm: num(person.heightCm),
        weightKg: num(person.startWeightKg),
        dateOfBirth: person.dateOfBirth,
        timezone: tz,
        createdAt: at(addDays(today, -joinedDaysAgo), "09:00"),
      },
    });
    return id;
  };
  personUser(DEMO_COACH, "personal_trainer", 400);
  const clientIds = {} as Record<ClientScenario, string | null>;
  const joinedDaysAgo: Record<ClientScenario, number> = {
    on_track: 84,
    behind_training: 45,
    over_calories: 30,
    check_in_review: 52,
    first_week: 3,
    invited: 0,
  };
  for (const scenario of CLIENT_SCENARIOS) {
    clientIds[scenario] =
      scenario === "invited"
        ? null
        : personUser(
            DEMO_CLIENTS[scenario],
            "user",
            joinedDaysAgo[scenario] + 2,
          );
  }

  // The demo coach needs a live trainer subscription: the database refuses an
  // active coaching relationship for a trainer without client slots.
  const coachSubId = demoId("subscription:coach");
  p.add<typeof userSubscriptions>("user_subscriptions", {
    id: coachSubId,
    userId: COACH_ID,
    tierName: ctx.coachTier,
    paymentStatus: "active",
    billingCycle: "monthly",
    startsAt: at(addDays(today, -400), "09:00"),
    metadata: { demo_seed: true },
  });
  p.update("profiles", profiles, COACH_ID, {
    subscriptionId: coachSubId,
    role: "personal_trainer",
  });

  // ── Workouts (the owner's coach library, and the demo coach's) ─────────────
  const workoutIds = (owner: "owner" | "coach") => {
    const out = {} as Record<WorkoutKey, string>;
    for (const key of Object.keys(WORKOUTS) as WorkoutKey[]) {
      out[key] = demoId(`workout:${owner}:${key}`);
    }
    return out;
  };
  const ownerWorkouts = workoutIds("owner");
  const coachWorkouts = workoutIds("coach");
  const addWorkout = (
    id: string,
    spec: WorkoutSpec,
    createdBy: string,
    slots: SlotMap,
    createdAt: Date,
  ) => {
    p.add<typeof workouts>("workouts", {
      id,
      name: spec.name,
      description: spec.description,
      createdBy,
      visibility: "private",
      estimatedDurationMinutes: spec.minutes,
      createdAt,
      updatedAt: createdAt,
    });
    let order = 0;
    for (const e of spec.exercises) {
      const exerciseId = slots[e.slot];
      if (!exerciseId) continue;
      p.add<typeof workoutExercises>("workout_exercises", {
        id: demoId(`workout-exercise:${id}:${order}`),
        workoutId: id,
        exerciseId,
        sortOrder: order++,
        targetSets: e.sets,
        targetRepsMin: Math.max(1, e.reps - 2),
        targetRepsMax: e.reps,
        restSeconds: e.rest,
      });
    }
  };
  // The owner's library: used by their clients' programmes AND by the
  // owner's own pre-programme training (so it shows in their workout list).
  for (const key of ["fullA", "fullB", "upperA", "lowerA"] as WorkoutKey[]) {
    addWorkout(
      ownerWorkouts[key],
      WORKOUTS[key],
      ownerId,
      ctx.exercises.clients,
      at(addDays(today, -120), "20:00"),
    );
  }
  // The owner trains on the athlete slot map (their PRs rule some exercises
  // out), so their own-training sessions use separate athlete workouts.
  const ownerTrainingWorkouts = {
    upperA: demoId("workout:owner-training:upperA"),
    lowerA: demoId("workout:owner-training:lowerA"),
  };
  addWorkout(
    ownerTrainingWorkouts.upperA,
    { ...WORKOUTS.upperA, name: "Push Pull Upper" },
    ownerId,
    ctx.exercises.athlete,
    at(addDays(today, -70), "20:00"),
  );
  addWorkout(
    ownerTrainingWorkouts.lowerA,
    { ...WORKOUTS.lowerA, name: "Leg Day" },
    ownerId,
    ctx.exercises.athlete,
    at(addDays(today, -70), "20:05"),
  );
  for (const key of ["upperA", "lowerA", "upperB", "lowerB"] as WorkoutKey[]) {
    addWorkout(
      coachWorkouts[key],
      WORKOUTS[key],
      COACH_ID,
      ctx.exercises.athlete,
      at(addDays(today, -60), "08:00"),
    );
  }

  // ── Programmes ─────────────────────────────────────────────────────────────
  const addProgramme = (
    key: string,
    createdBy: string,
    name: string,
    description: string,
    durationWeeks: number,
    daysPerWeek: number,
    cycle: string[],
  ) => {
    const id = demoId(`programme:${key}`);
    const createdAt = at(addDays(today, -100), "21:00");
    p.add<typeof workoutPrograms>("workout_programs", {
      id,
      name,
      description,
      durationWeeks,
      daysPerWeek,
      createdBy,
      isPublic: false,
      createdAt,
      updatedAt: createdAt,
    });
    cycle.forEach((workoutId, position) =>
      p.add<typeof programWorkouts>("program_workouts", {
        id: demoId(`programme-workout:${key}:${position}`),
        programId: id,
        workoutId,
        position,
      }),
    );
    return { id, cycle, durationWeeks, daysPerWeek };
  };
  const foundations = addProgramme(
    "owner-foundations",
    ownerId,
    "12-week Foundations",
    "Three full-body sessions a week. Add weight when every set hits the top of the range.",
    12,
    3,
    [ownerWorkouts.fullA, ownerWorkouts.fullB, ownerWorkouts.fullA],
  );
  const strengthBlock = addProgramme(
    "owner-strength",
    ownerId,
    "Strength Block — Upper/Lower",
    "Four days a week: two upper, two lower. Eight weeks.",
    8,
    4,
    [
      ownerWorkouts.upperA,
      ownerWorkouts.lowerA,
      ownerWorkouts.fullB,
      ownerWorkouts.lowerA,
    ],
  );
  const coachBlock = addProgramme(
    "coach-hypertrophy",
    COACH_ID,
    "Strength & Size — Block 2",
    "Upper/lower split, four days a week. Log every set so I can adjust your loads.",
    8,
    4,
    [
      coachWorkouts.upperA,
      coachWorkouts.lowerA,
      coachWorkouts.upperB,
      coachWorkouts.lowerB,
    ],
  );

  // ── Training history ───────────────────────────────────────────────────────
  const training = (
    userKey: string,
    userId: string,
    slots: SlotMap,
    strength: number,
    sessions: TrainingSession[],
  ): Map<string, string> => {
    const ids = new Map<string, string>();
    for (const s of sessions) {
      const startedAt = at(s.day, s.time);
      const completedAt = addMinutes(
        startedAt,
        s.spec.minutes + Math.round(hashUnit(`dur:${s.key}`) * 12) - 6,
      );
      if (!isPast(completedAt)) continue;
      const sessionId = demoId(`session:${userKey}:${s.key}`);
      ids.set(s.key, sessionId);
      p.add<typeof workoutSessions>("workout_sessions", {
        id: sessionId,
        userId,
        workoutId: s.workoutId,
        name: s.spec.name,
        status: "completed",
        startedAt,
        completedAt,
        totalDurationSeconds: Math.round(
          (completedAt.getTime() - startedAt.getTime()) / 1000,
        ),
        activityEnvironment: "indoor",
        userNotes: s.note ?? null,
        sessionRating: s.rating ?? 4,
        overallRpe: 7 + Math.round(hashUnit(`rpe:${s.key}`) * 2),
        difficultyRanking: 6 + Math.round(hashUnit(`diff:${s.key}`) * 3),
        createdAt: startedAt,
        updatedAt: completedAt,
      });
      let order = 0;
      let clock = startedAt;
      for (const e of s.spec.exercises) {
        const exerciseId = slots[e.slot];
        if (!exerciseId) continue;
        const sessionExerciseId = demoId(
          `session-exercise:${sessionId}:${order}`,
        );
        p.add<typeof sessionExercises>("session_exercises", {
          id: sessionExerciseId,
          sessionId,
          exerciseId,
          exerciseCategory: "strength",
          sortOrder: order++,
          createdAt: startedAt,
        });
        const working = plate((e.kg + e.incKg * s.week) * strength);
        for (let n = 1; n <= e.sets; n++) {
          const dip =
            n === e.sets && hashUnit(`dip:${s.key}:${e.slot}`) < 0.5 ? 1 : 0;
          const reps = Math.max(1, e.reps - dip);
          clock = addMinutes(clock, 2 + Math.round(e.rest / 60));
          const setId = demoId(`set:${sessionExerciseId}:${n}`);
          const pr = p.record(
            userId,
            exerciseId,
            "max_weight",
            working,
            setId,
            clock,
          );
          p.record(
            userId,
            exerciseId,
            "1rm",
            working * (1 + reps / 30),
            setId,
            clock,
          );
          p.record(
            userId,
            exerciseId,
            "max_volume",
            working * reps,
            setId,
            clock,
          );
          p.add<typeof exerciseSets>("exercise_sets", {
            id: setId,
            sessionExerciseId,
            setNumber: n,
            reps,
            weightKg: num(working),
            rpe: 7 + Math.min(2, n - 1),
            restAfterSeconds: e.rest,
            isPersonalRecord: pr,
            isCompleted: true,
            completedAt: clock,
            createdAt: clock,
          });
        }
      }
    }
    return ids;
  };

  /** `weeks` weeks of a weekly pattern ending this week, oldest first. */
  const weeklyPattern = (
    key: string,
    weeks: number,
    days: {
      offset: number;
      workout: { id: string; spec: WorkoutSpec };
      time: string;
    }[],
    opts: {
      skip?: (week: number, slot: number) => boolean;
      fromDay?: string;
      weekOffset?: number;
    } = {},
  ): TrainingSession[] => {
    const out: TrainingSession[] = [];
    for (let w = weeks - 1; w >= 0; w--) {
      const weekStart = addDays(monday, -7 * w);
      days.forEach((d, slot) => {
        const day = addDays(weekStart, d.offset);
        if (day >= today) return;
        if (opts.fromDay && day < opts.fromDay) return;
        if (opts.skip?.(w, slot)) return;
        const week = weeks - 1 - w + (opts.weekOffset ?? 0);
        out.push({
          key: `${key}:${day}:${slot}`,
          day,
          time: d.time,
          workoutId: d.workout.id,
          spec: d.workout.spec,
          week,
          rating: 3 + Math.round(hashUnit(`rating:${key}:${day}`) * 2),
        });
      });
    }
    return out;
  };

  // The owner as an athlete: 8 weeks. Weeks 8–6 are their own training; from
  // 5 weeks ago they follow the demo coach's programme in sequence.
  const programmeStart = addDays(monday, -7 * 4);
  const ownTraining = weeklyPattern(
    "owner-own",
    8,
    [
      {
        offset: 0,
        time: "18:30",
        workout: { id: ownerTrainingWorkouts.upperA, spec: WORKOUTS.upperA },
      },
      {
        offset: 2,
        time: "18:30",
        workout: { id: ownerTrainingWorkouts.lowerA, spec: WORKOUTS.lowerA },
      },
      {
        offset: 4,
        time: "07:15",
        workout: { id: ownerTrainingWorkouts.upperA, spec: WORKOUTS.upperA },
      },
    ],
    { skip: (w, slot) => w < 5 || (w === 6 && slot === 2) },
  );
  const programmeTraining = weeklyPattern(
    "owner-programme",
    5,
    [
      {
        offset: 0,
        time: "18:30",
        workout: { id: coachWorkouts.upperA, spec: WORKOUTS.upperA },
      },
      {
        offset: 1,
        time: "18:30",
        workout: { id: coachWorkouts.lowerA, spec: WORKOUTS.lowerA },
      },
      {
        offset: 3,
        time: "18:30",
        workout: { id: coachWorkouts.upperB, spec: WORKOUTS.upperB },
      },
      {
        offset: 5,
        time: "10:00",
        workout: { id: coachWorkouts.lowerB, spec: WORKOUTS.lowerB },
      },
    ],
    { skip: (w, slot) => w === 2 && slot === 3, weekOffset: 3 },
  );
  programmeTraining.forEach((s, i) => {
    if (i === programmeTraining.length - 1) {
      s.note = "Squats felt strong, new top set!";
      s.rating = 5;
    }
  });
  const ownerSessionIds = training("owner", ownerId, ctx.exercises.athlete, 1, [
    ...ownTraining,
    ...programmeTraining,
  ]);

  // ── The demo coach ↔ owner relationship ────────────────────────────────────
  const ownerRelId = demoId("relationship:coach-owner");
  const ownerActivated = at(addDays(programmeStart, -2), "12:00");
  p.add<typeof ptClientRelationships>("pt_client_relationships", {
    id: ownerRelId,
    trainerId: COACH_ID,
    clientId: ownerId,
    status: "active",
    initiatedBy: "trainer",
    relationshipReason: "Strength and body composition",
    startDate: localDate(ownerActivated, tz),
    consentGivenAt: ownerActivated,
    consentVersion: CONSENT_VERSION,
    activatedAt: ownerActivated,
    createdAt: addMinutes(ownerActivated, -60 * 24),
    updatedAt: ownerActivated,
  });
  p.add<typeof coachClientSettings>("coach_client_settings", {
    relationshipId: ownerRelId,
    trainerId: COACH_ID,
    clientId: ownerId,
    trackTraining: true,
    trackCalories: true,
    sessionsPerWeek: 4,
  });
  p.add<typeof dataSharingConsents>("data_sharing_consents", {
    id: demoId("consent:coach-owner"),
    trainerId: COACH_ID,
    clientId: ownerId,
    action: "grant",
    consentVersion: CONSENT_VERSION,
    source: "personal_invite_redeem",
    createdAt: ownerActivated,
  });

  // The coach's programme, assigned to the owner in sequence mode. Workouts
  // done so far are completed against the owner's sessions; Next is the first
  // open one.
  const ownerAssignmentId = demoId("programme-assignment:coach-owner");
  p.add<typeof programAssignments>("program_assignments", {
    id: ownerAssignmentId,
    programId: coachBlock.id,
    clientId: ownerId,
    assignedBy: COACH_ID,
    startDate: programmeStart,
    endDate: null,
    status: "started",
    scheduleMode: "sequence",
    createdAt: ownerActivated,
    updatedAt: ownerActivated,
  });
  const doneProgramme = programmeTraining.filter((s) =>
    ownerSessionIds.has(s.key),
  );
  for (let k = 0; k < coachBlock.durationWeeks * coachBlock.daysPerWeek; k++) {
    const done = doneProgramme[k];
    p.add<typeof workoutAssignments>("workout_assignments", {
      id: demoId(`workout-assignment:coach-owner:${k}`),
      trainerId: COACH_ID,
      clientId: ownerId,
      workoutId: coachBlock.cycle[k % coachBlock.cycle.length]!,
      assignedDate: programmeStart,
      dueDate: null,
      status: done ? "completed" : "assigned",
      completedSessionId: done ? ownerSessionIds.get(done.key)! : null,
      programAssignmentId: ownerAssignmentId,
      occurrenceIndex: k,
      sequenceIndex: k,
      createdAt: ownerActivated,
    });
  }

  // ── Owner: weight, measurements, habits, streaks ───────────────────────────
  const weights = (
    userKey: string,
    userId: string,
    start: number,
    perWeek: number,
    weeks: number,
    withTape: boolean,
  ) => {
    for (let w = weeks; w >= 0; w--) {
      for (const offset of w <= 1 ? [0, 3] : [0]) {
        const day = addDays(monday, -7 * w + offset);
        if (day > today) continue;
        const measuredAt = at(day, "07:30");
        if (!isPast(measuredAt)) continue;
        const elapsed = weeks - w + offset / 7;
        const noise = (hashUnit(`weight:${userKey}:${day}`) - 0.5) * 0.6;
        const tape = withTape && offset === 0 && w % 2 === 0;
        p.add<typeof bodyMeasurements>("body_measurements", {
          id: demoId(`measurement:${userKey}:${day}`),
          userId,
          weightKg: num(start + perWeek * elapsed + noise, 1),
          bodyFatPercentage: tape ? num(19 - elapsed * 0.25, 1) : null,
          waistCm: tape ? num(88 - elapsed * 0.4, 1) : null,
          chestCm: tape ? num(104 + elapsed * 0.1, 1) : null,
          leftArmCm: tape ? num(36.5 + elapsed * 0.05, 1) : null,
          rightArmCm: tape ? num(36.8 + elapsed * 0.05, 1) : null,
          measuredAt,
        });
      }
    }
  };
  weights("owner", ownerId, 84.6, -0.22, 8, true);

  const habitStart = addDays(monday, -7 * 8);
  const habits: Record<
    HabitKey,
    { target: number; unit: string; days: number; values: [number, number] }
  > = {
    water: { target: 2.5, unit: "l", days: 5, values: [1.6, 3.2] },
    steps: { target: 8000, unit: "steps", days: 6, values: [5200, 12400] },
    sleep: { target: 7.5, unit: "h", days: 6, values: [6.1, 8.6] },
  };
  for (const key of Object.keys(habits) as HabitKey[]) {
    const goalTypeId = ctx.habitGoalTypeIds[key];
    if (!goalTypeId) continue;
    const h = habits[key];
    const goalId = demoId(`goal:owner:${key}`);
    p.add<typeof userGoals>("user_goals", {
      id: goalId,
      userId: ownerId,
      goalTypeId,
      isActive: true,
      assignedByUserId: key === "steps" ? COACH_ID : null,
      targetValue: String(h.target),
      unit: h.unit,
      createdAt: at(habitStart, "09:00"),
      updatedAt: at(habitStart, "09:00"),
    });
    p.add<typeof habitConfigs>("habit_configs", {
      id: demoId(`habit-config:owner:${key}`),
      userId: ownerId,
      goalId,
      category: key,
      targetValue: String(h.target),
      unit: h.unit,
      period: "daily",
      completionRule: "value_gte",
      daysPerWeek: h.days,
      effectiveFrom: habitStart,
      createdAt: at(habitStart, "09:00"),
      updatedAt: at(habitStart, "09:00"),
    });
    for (let d = 21; d >= 0; d--) {
      const day = addDays(today, -d);
      const completedAt = at(day, key === "sleep" ? "07:00" : "21:00");
      if (!isPast(completedAt)) continue;
      const roll = hashUnit(`habit:${key}:${day}`);
      if (roll < 0.12) continue;
      const [lo, hi] = h.values;
      const raw = lo + (hi - lo) * hashUnit(`habit-value:${key}:${day}`);
      p.add<typeof habitCompletions>("habit_completions", {
        id: demoId(`habit-completion:owner:${key}:${day}`),
        userId: ownerId,
        goalId,
        completedAt,
        localCompletedDate: day,
        value: key === "steps" ? String(Math.round(raw)) : num(raw, 1),
      });
    }
  }
  const lastSunday = addDays(monday, -1);
  if (!ctx.ownerHasWorkoutStreak) {
    p.add<typeof userStreaks>("user_streaks", {
      id: demoId("streak:owner:workout"),
      userId: ownerId,
      streakType: "workout_streak",
      period: "weekly",
      currentCount: 8,
      longestCount: 8,
      lastPeriodEnd: lastSunday,
      freezeTokens: 1,
      status: "active",
    });
  }
  if (!ctx.ownerHasHabitStreak) {
    p.add<typeof userStreaks>("user_streaks", {
      id: demoId("streak:owner:habit"),
      userId: ownerId,
      streakType: "habit_streak",
      period: "weekly",
      currentCount: 3,
      longestCount: 5,
      lastPeriodEnd: lastSunday,
      freezeTokens: 0,
      status: "active",
    });
  }

  // ── Nutrition (owner + clients) ────────────────────────────────────────────
  const targets = (
    userKey: string,
    userId: string,
    kcal: number,
    protein: number,
    carbs: number,
    fat: number,
    setBy: string,
    since: string,
  ) => {
    p.add<typeof nutritionTargets>("nutrition_targets", {
      userId,
      dailyKcal: String(kcal),
      proteinG: String(protein),
      carbsG: String(carbs),
      fatG: String(fat),
      waterCups: 8,
      preset: "custom",
      setByUserId: setBy,
      updatedAt: at(since, "09:00"),
    });
    // History drives adherence for past days; the live trigger only records
    // "from now", so the seed backdates the target to when it was set.
    p.add<typeof nutritionTargetHistory>("nutrition_target_history", {
      id: demoId(`target-history:${userKey}`),
      userId,
      dailyKcal: String(kcal),
      proteinG: String(protein),
      carbsG: String(carbs),
      fatG: String(fat),
      setByUserId: setBy,
      effectiveAt: at(since, "09:00"),
    });
  };

  /** One-off entries for `days` days at `factor` × the target. */
  const foodLog = (
    userKey: string,
    userId: string,
    kcalTarget: number,
    days: number,
    factor: (day: string) => number,
    override?: (
      day: string,
      slot: MealSlot,
    ) => Partial<Insert<typeof nutritionEntries>> | null,
  ) => {
    for (let d = days - 1; d >= 0; d--) {
      const day = addDays(today, -d);
      const lines = MEAL_SLOTS.map((slot) => {
        const options = FOODS[slot];
        return {
          slot,
          food: options[
            Math.floor(
              hashUnit(`food:${userKey}:${day}:${slot}`) * options.length,
            )
          ]!,
        };
      });
      const base = lines.reduce((sum, l) => sum + l.food.kcal, 0);
      const scale = (kcalTarget * factor(day)) / base;
      const times: Record<MealSlot, string> = {
        breakfast: "08:00",
        lunch: "13:00",
        snack: "16:00",
        dinner: "19:30",
      };
      for (const { slot, food } of lines) {
        const loggedAt = at(day, times[slot]);
        if (!isPast(loggedAt)) continue;
        const extra = override?.(day, slot);
        if (extra === null) continue;
        p.add<typeof nutritionEntries>("nutrition_entries", {
          id: demoId(`entry:${userKey}:${day}:${slot}`),
          userId,
          mealSlot: slot,
          servings: num(scale),
          kcal: num(food.kcal * scale, 0),
          proteinG: num(food.proteinG * scale, 1),
          carbsG: num(food.carbsG * scale, 1),
          fatG: num(food.fatG * scale, 1),
          loggedAt,
          customName: food.name,
          ...extra,
        });
      }
    }
  };

  // Owner: a recipe, a saved meal built from a second recipe, a custom "Your
  // meals" slot, 14 days of logs and water.
  const ownerTargetKcal = 2600;
  if (!ctx.ownerHasTargets) {
    targets(
      "owner",
      ownerId,
      ownerTargetKcal,
      180,
      280,
      80,
      COACH_ID,
      addDays(today, -40),
    );
  }
  const recipe = (
    key: string,
    name: string,
    servings: number,
    instructions: string,
    ingredients: { name: string; quantity: number; unit: string }[],
    perServing: FoodLine,
  ) => {
    const id = demoId(`recipe:${key}`);
    p.add<typeof recipes>("recipes", {
      id,
      userId: ownerId,
      name,
      servings: String(servings),
      instructions,
      source: "manual",
      totalKcal: String(perServing.kcal * servings),
      totalProteinG: String(perServing.proteinG * servings),
      totalCarbsG: String(perServing.carbsG * servings),
      totalFatG: String(perServing.fatG * servings),
      createdAt: at(addDays(today, -30), "19:00"),
    });
    ingredients.forEach((ing, i) =>
      p.add<typeof recipeIngredients>("recipe_ingredients", {
        id: demoId(`recipe-ingredient:${key}:${i}`),
        recipeId: id,
        customName: ing.name,
        quantity: String(ing.quantity),
        unit: ing.unit,
        sortOrder: i,
      }),
    );
    return { id, perServing };
  };
  const burrito = recipe(
    "owner-burrito-bowl",
    "Chicken burrito bowl",
    4,
    "Cook the rice. Season and pan-fry the chicken. Warm the beans with the spices. Build bowls with salsa and yoghurt.",
    [
      { name: "Chicken breast", quantity: 600, unit: "g" },
      { name: "Basmati rice (dry)", quantity: 300, unit: "g" },
      { name: "Black beans (drained)", quantity: 400, unit: "g" },
      { name: "Sweetcorn", quantity: 200, unit: "g" },
      { name: "Tomato salsa", quantity: 200, unit: "g" },
      { name: "Greek yoghurt 0%", quantity: 200, unit: "g" },
    ],
    {
      name: "Chicken burrito bowl",
      kcal: 640,
      proteinG: 52,
      carbsG: 78,
      fatG: 10,
    },
  );
  const oats = recipe(
    "owner-overnight-oats",
    "Protein overnight oats",
    2,
    "Stir everything together, split between two jars and chill overnight.",
    [
      { name: "Rolled oats", quantity: 120, unit: "g" },
      { name: "Whey protein", quantity: 60, unit: "g" },
      { name: "Semi-skimmed milk", quantity: 400, unit: "ml" },
      { name: "Frozen berries", quantity: 150, unit: "g" },
    ],
    {
      name: "Protein overnight oats",
      kcal: 460,
      proteinG: 38,
      carbsG: 56,
      fatG: 9,
    },
  );
  const savedBreakfastId = demoId("meal:owner-usual-breakfast");
  p.add<typeof meals>("meals", {
    id: savedBreakfastId,
    userId: ownerId,
    name: "Usual breakfast",
    totalKcal: String(oats.perServing.kcal + 60),
    totalProteinG: String(oats.perServing.proteinG),
    totalCarbsG: String(oats.perServing.carbsG + 14),
    totalFatG: String(oats.perServing.fatG + 1),
    createdAt: at(addDays(today, -28), "08:10"),
  });
  p.add<typeof mealItems>("meal_items", {
    id: demoId("meal-item:owner-usual-breakfast:0"),
    mealId: savedBreakfastId,
    recipeId: oats.id,
    servings: "1",
    sortOrder: 0,
  });
  const preWorkoutMealId = demoId("user-meal:owner-pre-workout");
  p.add<typeof userMeals>("user_meals", {
    id: preWorkoutMealId,
    userId: ownerId,
    name: "Pre-workout",
    sortOrder: 10,
    logSlot: "snack",
    createdAt: at(addDays(today, -30), "12:00"),
    updatedAt: at(addDays(today, -30), "12:00"),
  });
  const trainingDays = new Set(
    [...ownTraining, ...programmeTraining].map((s) => s.day),
  );
  foodLog(
    "owner",
    ownerId,
    ownerTargetKcal,
    14,
    (day) => 0.92 + hashUnit(`owner-kcal:${day}`) * 0.14,
    (day, slot) => {
      const n = Number(day.slice(8));
      if (slot === "breakfast" && n % 3 !== 0) {
        return {
          mealId: savedBreakfastId,
          customName: "Usual breakfast",
          servings: "1",
          kcal: String(oats.perServing.kcal + 60),
          proteinG: String(oats.perServing.proteinG),
          carbsG: String(oats.perServing.carbsG + 14),
          fatG: String(oats.perServing.fatG + 1),
        };
      }
      if (slot === "lunch" && n % 2 === 0) {
        return {
          recipeId: burrito.id,
          customName: null,
          servings: "1",
          kcal: String(burrito.perServing.kcal),
          proteinG: String(burrito.perServing.proteinG),
          carbsG: String(burrito.perServing.carbsG),
          fatG: String(burrito.perServing.fatG),
        };
      }
      if (slot === "snack" && trainingDays.has(day)) {
        return {
          userMealId: preWorkoutMealId,
          customName: "Banana & protein shake",
          servings: "1",
          kcal: "330",
          proteinG: "41",
          carbsG: "35",
          fatG: "4",
        };
      }
      return {};
    },
  );
  for (let d = 13; d >= 0; d--) {
    const day = addDays(today, -d);
    p.add<typeof waterLog>("water_log", {
      id: demoId(`water:owner:${day}`),
      userId: ownerId,
      cups: d === 0 ? 3 : 5 + Math.floor(hashUnit(`water:${day}`) * 5),
      loggedDate: day,
    });
  }

  // ── The owner's coaching clients ───────────────────────────────────────────
  const scenarios = {} as DemoPlan["scenarios"];
  const ownerForms = coachFormSet("owner", ownerId);
  const coachForms_ = coachFormSet("coach", COACH_ID);
  /** This week's weekly check-in went out yesterday; earlier weeks before. */
  const periodDay = (weeksAgo: number) => addDays(yesterday, -7 * weeksAgo);

  function coachFormSet(owner: "owner" | "coach", trainerId: string) {
    const make = (
      key: string,
      title: string,
      description: string,
      questions: unknown[],
    ) => {
      const formId = demoId(`form:${owner}:${key}`);
      const versionId = demoId(`form-version:${owner}:${key}:1`);
      const createdAt = at(addDays(today, -90), "20:00");
      p.add<typeof coachForms>("coach_forms", {
        id: formId,
        trainerId,
        title,
        description,
        createdAt,
        updatedAt: createdAt,
      });
      p.add<typeof coachFormVersions>("coach_form_versions", {
        id: versionId,
        formId,
        version: 1,
        questions,
        createdAt,
      });
      p.update("coach_forms", coachForms, formId, {
        currentVersionId: versionId,
      });
      return { formId, versionId, title };
    };
    const weekly = make(
      "weekly",
      "Weekly check-in",
      "Five minutes every week so I can adjust your plan.",
      WEEKLY_CHECK_IN,
    );
    const starter = make(
      "starter",
      "Starter questionnaire",
      "Tell me about your goals, training history and anything I should know.",
      STARTER_FORM,
    );
    const weeklyScheduleId = demoId(`form-schedule:${owner}:weekly`);
    const starterScheduleId = demoId(`form-schedule:${owner}:starter`);
    p.add<typeof coachFormSchedules>("coach_form_schedules", {
      id: weeklyScheduleId,
      trainerId,
      formId: weekly.formId,
      trigger: "weekly",
      audience: "all_clients",
      weekday: isoWeekday(yesterday),
      timeLocal: "09:00",
      dueAfterHours: 72,
      reminders: [{ afterHours: 24 }],
      status: "active",
      createdAt: at(addDays(today, -90), "20:05"),
      updatedAt: at(addDays(today, -90), "20:05"),
    });
    p.add<typeof coachFormSchedules>("coach_form_schedules", {
      id: starterScheduleId,
      trainerId,
      formId: starter.formId,
      trigger: "on_join",
      audience: "all_clients",
      dueAfterHours: 72,
      reminders: [{ afterHours: 24 }],
      status: "active",
      createdAt: at(addDays(today, -90), "20:06"),
      updatedAt: at(addDays(today, -90), "20:06"),
    });
    return { weekly, starter, weeklyScheduleId, starterScheduleId };
  }

  type Forms = ReturnType<typeof coachFormSet>;

  const weeklyAnswers = (key: string, weight: number, sessions: number) => ({
    weight: Math.round(weight * 10) / 10,
    energy: 3 + Math.round(hashUnit(`energy:${key}`) * 2),
    sleep: 3 + Math.round(hashUnit(`sleep:${key}`) * 2),
    sessions,
    win: [
      "Hit every session and my lifts went up",
      "Stuck to my calories all week",
      "Slept better after cutting caffeine at 2pm",
      "New best on squats",
    ][Math.floor(hashUnit(`win:${key}`) * 4)]!,
    struggle:
      hashUnit(`struggle:${key}`) < 0.5
        ? "Weekends are still hard with eating out."
        : "Busy at work, had to move a session.",
    pain: false,
  });

  /** A form request (and, if answered, its response) for a relationship. */
  const formRequest = (opts: {
    key: string;
    forms: Forms;
    which: "weekly" | "starter";
    trainerId: string;
    clientId: string;
    relationshipId: string;
    periodKey: string;
    sentAt: Date;
    status: "pending" | "completed" | "missed";
    submittedAt?: Date;
    answers?: Record<string, unknown>;
    reviewed?: { at: Date; reply: string | null };
  }) => {
    const form = opts.forms[opts.which];
    const requestId = demoId(`form-request:${opts.key}`);
    const dueAt = addMinutes(opts.sentAt, 72 * 60);
    p.add<typeof coachFormRequests>("coach_form_requests", {
      id: requestId,
      trainerId: opts.trainerId,
      clientId: opts.clientId,
      relationshipId: opts.relationshipId,
      formId: form.formId,
      formVersionId: form.versionId,
      scheduleId:
        opts.which === "weekly"
          ? opts.forms.weeklyScheduleId
          : opts.forms.starterScheduleId,
      trigger: opts.which === "weekly" ? "weekly" : "on_join",
      periodKey: opts.periodKey,
      sentAt: opts.sentAt,
      dueAt,
      status: opts.status,
      completedAt: opts.status === "completed" ? opts.submittedAt! : null,
      late: opts.status === "completed" && opts.submittedAt! > dueAt,
      remindersSent: opts.status === "pending" ? 0 : 1,
      createdAt: opts.sentAt,
      updatedAt: opts.submittedAt ?? opts.sentAt,
    });
    let responseId: string | null = null;
    if (opts.status === "completed") {
      responseId = demoId(`form-response:${opts.key}`);
      p.add<typeof coachFormResponses>("coach_form_responses", {
        id: responseId,
        requestId,
        clientId: opts.clientId,
        answers: opts.answers ?? {},
        submittedAt: opts.submittedAt!,
        reviewedAt: opts.reviewed ? past(opts.reviewed.at) : null,
        reviewedBy: opts.reviewed ? opts.trainerId : null,
        replyText: opts.reviewed?.reply ?? null,
      });
    }
    return { requestId, responseId, title: form.title, formId: form.formId };
  };

  // The owner's (as athlete) forms from the demo coach: starter done, weekly
  // check-ins done, missed, done, and this week's due.
  formRequest({
    key: "coach-owner:starter",
    forms: coachForms_,
    which: "starter",
    trainerId: COACH_ID,
    clientId: ownerId,
    relationshipId: ownerRelId,
    periodKey: `join:c${ownerActivated.getTime()}`,
    sentAt: ownerActivated,
    status: "completed",
    submittedAt: addMinutes(ownerActivated, 180),
    answers: {
      goal: "Build muscle",
      experience: "3+ years",
      days: 4,
      injuries: "Old left shoulder niggle — fine with a proper warm-up.",
      equipment: ["Full gym"],
    },
    reviewed: {
      at: addMinutes(ownerActivated, 60 * 20),
      reply: "Great — I've built the block around four days.",
    },
  });
  const ownerWeekly: {
    weeksAgo: number;
    status: "completed" | "missed" | "pending";
  }[] = [
    { weeksAgo: 3, status: "completed" },
    { weeksAgo: 2, status: "missed" },
    { weeksAgo: 1, status: "completed" },
    { weeksAgo: 0, status: "pending" },
  ];
  let ownerDueRequestId = "";
  for (const w of ownerWeekly) {
    const day = periodDay(w.weeksAgo);
    const sentAt = at(day, "09:00");
    const submittedAt = at(addDays(day, 1), "20:15");
    const r = formRequest({
      key: `coach-owner:weekly:${w.weeksAgo}`,
      forms: coachForms_,
      which: "weekly",
      trainerId: COACH_ID,
      clientId: ownerId,
      relationshipId: ownerRelId,
      periodKey: isoWeekKey(day),
      sentAt,
      status: w.status,
      submittedAt: w.status === "completed" ? submittedAt : undefined,
      answers: weeklyAnswers(
        `owner:${w.weeksAgo}`,
        83.5 - (3 - w.weeksAgo) * 0.2,
        4,
      ),
      reviewed:
        w.weeksAgo === 3
          ? {
              at: addMinutes(submittedAt, 60 * 14),
              reply:
                "Brilliant week. Keep the squat at 100 kg for one more week.",
            }
          : undefined,
    });
    if (w.status === "pending") ownerDueRequestId = r.requestId;
  }

  // Resources shared with the owner by the demo coach.
  const resourceIds = (owner: "owner" | "coach", trainerId: string) => {
    const out: Record<string, string> = {};
    for (const link of RESOURCE_LINKS) {
      const id = demoId(`resource:${owner}:${link.key}`);
      out[link.key] = id;
      p.add<typeof coachResources>("coach_resources", {
        id,
        trainerId,
        kind: "link",
        title: link.title,
        url: link.url,
        createdAt: at(addDays(today, -80), "12:00"),
        updatedAt: at(addDays(today, -80), "12:00"),
      });
    }
    return out;
  };
  const ownerResources = resourceIds("owner", ownerId);
  const coachResources_ = resourceIds("coach", COACH_ID);
  const shareResource = (
    key: string,
    resourceId: string,
    trainerId: string,
    clientId: string,
    relationshipId: string,
    assignedAt: Date,
    opened: boolean,
  ) =>
    p.add<typeof coachResourceAssignments>("coach_resource_assignments", {
      id: demoId(`resource-assignment:${key}`),
      resourceId,
      trainerId,
      clientId,
      relationshipId,
      assignedAt,
      openedAt: opened ? addMinutes(assignedAt, 300) : null,
    });
  shareResource(
    "coach-owner:eatwell",
    coachResources_.eatwell!,
    COACH_ID,
    ownerId,
    ownerRelId,
    ownerActivated,
    true,
  );
  shareResource(
    "coach-owner:sleep",
    coachResources_.sleep!,
    COACH_ID,
    ownerId,
    ownerRelId,
    at(addDays(today, -6), "10:00"),
    false,
  );
  shareResource(
    "coach-owner:water",
    coachResources_.water!,
    COACH_ID,
    ownerId,
    ownerRelId,
    at(addDays(today, -2), "10:00"),
    false,
  );

  // A meal plan from the demo coach, added by the owner, on their shopping list.
  const mealPlan = (
    key: string,
    ownerOfPlan: string,
    name: string,
    notes: string,
    kcalScale: number,
  ) => {
    const planId = demoId(`nutrition-plan:${key}`);
    const createdAt = at(addDays(today, -50), "20:30");
    p.add<typeof nutritionPlans>("nutrition_plans", {
      id: planId,
      ownerId: ownerOfPlan,
      name,
      notes,
      source: "manual",
      createdAt,
      updatedAt: createdAt,
    });
    MEAL_SLOTS.forEach((slot, i) => {
      const planMealId = demoId(`nutrition-plan-meal:${key}:${slot}`);
      p.add<typeof nutritionPlanMeals>("nutrition_plan_meals", {
        id: planMealId,
        planId,
        name: slot[0]!.toUpperCase() + slot.slice(1),
        logSlot: slot,
        sortOrder: i,
      });
      const options = FOODS[slot];
      const picks =
        slot === "snack" ? [options[0]!] : [options[i % options.length]!];
      picks.forEach((f, j) => {
        const k = Math.round(f.kcal * kcalScale);
        const factor = k / f.kcal;
        p.add<typeof nutritionPlanItems>("nutrition_plan_items", {
          id: demoId(`nutrition-plan-item:${key}:${slot}:${j}`),
          planMealId,
          custom: {
            name: f.name,
            kcal: k,
            proteinG: Math.round(f.proteinG * factor),
            carbsG: Math.round(f.carbsG * factor),
            fatG: Math.round(f.fatG * factor),
          },
          displayName: f.name,
          servings: "1",
          kcal: String(k),
          proteinG: String(Math.round(f.proteinG * factor)),
          carbsG: String(Math.round(f.carbsG * factor)),
          fatG: String(Math.round(f.fatG * factor)),
          sortOrder: j,
        });
      });
    });
    return planId;
  };
  const coachPlanId = mealPlan(
    "coach-training-day",
    COACH_ID,
    "Training-day plan (2,600 kcal)",
    "Hit protein at every meal. Swap like-for-like if you need to.",
    1.15,
  );
  const ownerPlanAssignedAt = at(addDays(today, -9), "18:00");
  p.add<typeof nutritionPlanAssignments>("nutrition_plan_assignments", {
    id: demoId("nutrition-plan-assignment:coach-owner"),
    planId: coachPlanId,
    trainerId: COACH_ID,
    clientId: ownerId,
    relationshipId: ownerRelId,
    note: "Use this on training days.",
    status: "added",
    seenRevision: 1,
    sentAt: ownerPlanAssignedAt,
    addedAt: addMinutes(ownerPlanAssignedAt, 90),
    updatedAt: addMinutes(ownerPlanAssignedAt, 90),
  });
  p.add<typeof shoppingListPlans>("shopping_list_plans", {
    id: demoId("shopping-list:owner:coach-plan"),
    userId: ownerId,
    nutritionPlanId: coachPlanId,
    addedAt: addMinutes(ownerPlanAssignedAt, 95),
  });

  // Upcoming sessions with the demo coach.
  const coachSession = (
    key: string,
    trainerId: string,
    kind: "in_person" | "video" | "check_in_call" | "own_training",
    day: string,
    time: string,
    durationMin: number,
    attendees: {
      clientId: string;
      relationshipId: string;
      status: "invited" | "accepted";
    }[],
    extra: Partial<Insert<typeof coachSessions>> = {},
  ) => {
    const id = demoId(`coach-session:${key}`);
    const createdAt = at(addDays(today, -7), "12:00");
    p.add<typeof coachSessions>("coach_sessions", {
      id,
      trainerId,
      kind,
      startsAt: at(day, time),
      durationMin,
      location:
        kind === "in_person" ? "PureGym Manchester Spinningfields" : null,
      videoUrl:
        kind === "video" || kind === "check_in_call"
          ? `https://meet.example.com/demo-${key.replace(/[^a-z0-9]+/gi, "-")}`
          : null,
      reminderMinutes: kind === "own_training" ? null : 60,
      createdAt,
      updatedAt: createdAt,
      ...extra,
    });
    for (const a of attendees) {
      p.add<typeof coachSessionAttendees>("coach_session_attendees", {
        sessionId: id,
        clientId: a.clientId,
        relationshipId: a.relationshipId,
        status: a.status,
        createdAt,
        updatedAt: createdAt,
      });
    }
    return id;
  };
  const ownerSession1 = coachSession(
    "coach-owner:pt",
    COACH_ID,
    "in_person",
    addDays(today, 2),
    "07:00",
    60,
    [{ clientId: ownerId, relationshipId: ownerRelId, status: "accepted" }],
    {
      notes: "Technique session: squat depth and bracing.",
      workoutId: coachWorkouts.lowerA,
    },
  );
  coachSession(
    "coach-owner:review",
    COACH_ID,
    "video",
    addDays(today, 8),
    "19:00",
    30,
    [{ clientId: ownerId, relationshipId: ownerRelId, status: "invited" }],
    { notes: "End-of-block review and plan for block 3." },
  );

  // Notifications the owner sees as an athlete.
  const note = (
    key: string,
    userId: string,
    row: Omit<Insert<typeof notifications>, "id" | "userId">,
  ) =>
    p.add<typeof notifications>("notifications", {
      id: demoId(`notification:${key}`),
      userId,
      ...row,
    });

  // ── Clients ────────────────────────────────────────────────────────────────
  interface ClientSpec {
    scenario: ClientScenario;
    activatedDaysAgo: number;
    sessionsPerWeek: number;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    strength: number;
    weightPerWeek: number;
  }
  const specs: ClientSpec[] = [
    {
      scenario: "on_track",
      activatedDaysAgo: 84,
      sessionsPerWeek: 3,
      kcal: 2300,
      protein: 170,
      carbs: 230,
      fat: 75,
      strength: 0.95,
      weightPerWeek: -0.45,
    },
    {
      scenario: "behind_training",
      activatedDaysAgo: 45,
      sessionsPerWeek: 4,
      kcal: 1900,
      protein: 120,
      carbs: 210,
      fat: 60,
      strength: 0.62,
      weightPerWeek: 0,
    },
    {
      scenario: "over_calories",
      activatedDaysAgo: 30,
      sessionsPerWeek: 3,
      kcal: 2200,
      protein: 170,
      carbs: 210,
      fat: 70,
      strength: 0.75,
      weightPerWeek: 0.1,
    },
    {
      scenario: "check_in_review",
      activatedDaysAgo: 52,
      sessionsPerWeek: 3,
      kcal: 2000,
      protein: 130,
      carbs: 230,
      fat: 62,
      strength: 0.6,
      weightPerWeek: -0.1,
    },
    {
      scenario: "first_week",
      activatedDaysAgo: 3,
      sessionsPerWeek: 3,
      kcal: 2800,
      protein: 160,
      carbs: 340,
      fat: 85,
      strength: 0.7,
      weightPerWeek: 0,
    },
  ];

  const relIds = {} as Record<ClientScenario, string>;
  for (const spec of specs) {
    const person = DEMO_CLIENTS[spec.scenario];
    const clientId = clientIds[spec.scenario]!;
    const key = person.key;
    const relId = demoId(`relationship:owner-${key}`);
    const profileId = demoId(`client-profile:owner-${key}`);
    relIds[spec.scenario] = relId;
    scenarios[spec.scenario] = { userId: clientId, profileId };
    const activatedDay = addDays(today, -spec.activatedDaysAgo);
    const activatedAt = at(activatedDay, "11:00");

    p.add<typeof ptClientRelationships>("pt_client_relationships", {
      id: relId,
      trainerId: ownerId,
      clientId,
      status: "active",
      initiatedBy: "trainer",
      relationshipReason: person.goal,
      startDate: activatedDay,
      consentGivenAt: activatedAt,
      consentVersion: CONSENT_VERSION,
      activatedAt,
      createdAt: addMinutes(activatedAt, -60 * 24 * 2),
      updatedAt: activatedAt,
    });
    p.add<typeof coachClientProfiles>("coach_client_profiles", {
      id: profileId,
      trainerId: ownerId,
      displayName: person.fullName,
      contactEmail: demoEmail(key),
      goal: person.goal,
      privateNotes: null,
      status: "active",
      clientId,
      relationshipId: relId,
      acceptedAt: activatedAt,
      createdAt: addMinutes(activatedAt, -60 * 24 * 2),
      updatedAt: activatedAt,
    });
    p.update("pt_client_relationships", ptClientRelationships, relId, {
      clientProfileId: profileId,
    });
    p.add<typeof coachClientSettings>("coach_client_settings", {
      relationshipId: relId,
      trainerId: ownerId,
      clientId,
      trackTraining: true,
      trackCalories: true,
      sessionsPerWeek: spec.sessionsPerWeek,
    });
    p.add<typeof dataSharingConsents>("data_sharing_consents", {
      id: demoId(`consent:owner-${key}`),
      trainerId: ownerId,
      clientId,
      action: "grant",
      consentVersion: CONSENT_VERSION,
      source: "personal_invite_redeem",
      createdAt: activatedAt,
    });
    if (spec.scenario === "on_track" || spec.scenario === "check_in_review") {
      p.add<typeof dataSharingConsents>("data_sharing_consents", {
        id: demoId(`consent:owner-${key}:photos`),
        trainerId: ownerId,
        clientId,
        action: "grant",
        consentVersion: "photos-v1",
        source: "photo_sharing_prompt",
        createdAt: addMinutes(activatedAt, 60 * 24),
      });
    }
    targets(
      key,
      clientId,
      spec.kcal,
      spec.protein,
      spec.carbs,
      spec.fat,
      ownerId,
      activatedDay,
    );
  }

  // Programmes, training and assignments per client.
  const datedProgramme = (
    key: string,
    programme: {
      id: string;
      cycle: string[];
      durationWeeks: number;
      daysPerWeek: number;
    },
    clientId: string,
    startDate: string,
    sessionFor: (k: number, dueDate: string) => string | null | "missed",
  ) => {
    const assignmentId = demoId(`programme-assignment:${key}`);
    const endDate = addDays(startDate, programme.durationWeeks * 7 - 1);
    p.add<typeof programAssignments>("program_assignments", {
      id: assignmentId,
      programId: programme.id,
      clientId,
      assignedBy: ownerId,
      startDate,
      endDate,
      status: "started",
      scheduleMode: "dated",
      createdAt: at(addDays(startDate, -1), "18:00"),
      updatedAt: at(addDays(startDate, -1), "18:00"),
    });
    const total = programme.durationWeeks * programme.daysPerWeek;
    for (let k = 0; k < total; k++) {
      const week = Math.floor(k / programme.daysPerWeek);
      const slot = k % programme.daysPerWeek;
      const dueDate = addDays(
        startDate,
        week * 7 + Math.round((slot * 7) / programme.daysPerWeek),
      );
      const session = dueDate < today ? sessionFor(k, dueDate) : null;
      const completed = session !== null && session !== "missed";
      p.add<typeof workoutAssignments>("workout_assignments", {
        id: demoId(`workout-assignment:${key}:${k}`),
        trainerId: ownerId,
        clientId,
        workoutId: programme.cycle[k % programme.cycle.length]!,
        assignedDate: addDays(startDate, -1),
        dueDate,
        status: completed ? "completed" : "assigned",
        completedSessionId: completed && session !== "" ? session : null,
        programAssignmentId: assignmentId,
        occurrenceIndex: k,
        createdAt: at(addDays(startDate, -1), "18:00"),
      });
    }
    return { assignmentId, endDate };
  };

  const fullA = { id: ownerWorkouts.fullA, spec: WORKOUTS.fullA };
  const fullB = { id: ownerWorkouts.fullB, spec: WORKOUTS.fullB };
  const threeDay = [
    { offset: 0, time: "07:00", workout: fullA },
    { offset: 2, time: "18:00", workout: fullB },
    { offset: 4, time: "07:00", workout: fullA },
  ];

  /** Sessions done on the days a dated programme puts its workouts. */
  const programmeSessions = (
    key: string,
    programme: { cycle: string[]; daysPerWeek: number },
    startDate: string,
    fromDay: string,
    skip: (k: number) => boolean,
    time = "18:00",
  ): { sessions: TrainingSession[]; byIndex: Map<number, string> } => {
    const sessions: TrainingSession[] = [];
    const byIndex = new Map<number, string>();
    const specFor = (id: string) =>
      id === ownerWorkouts.fullA
        ? WORKOUTS.fullA
        : id === ownerWorkouts.fullB
          ? WORKOUTS.fullB
          : id === ownerWorkouts.upperA
            ? WORKOUTS.upperA
            : WORKOUTS.lowerA;
    for (let k = 0; ; k++) {
      const week = Math.floor(k / programme.daysPerWeek);
      const slot = k % programme.daysPerWeek;
      const day = addDays(
        startDate,
        week * 7 + Math.round((slot * 7) / programme.daysPerWeek),
      );
      if (day >= today) break;
      if (day < fromDay || skip(k)) continue;
      const workoutId = programme.cycle[k % programme.cycle.length]!;
      const sKey = `${key}:${day}`;
      byIndex.set(k, sKey);
      sessions.push({
        key: sKey,
        day,
        time,
        workoutId,
        spec: specFor(workoutId),
        week,
        rating: 3 + Math.round(hashUnit(`rating:${sKey}`) * 2),
      });
    }
    return { sessions, byIndex };
  };

  const clientProgramme = (
    spec: ClientSpec,
    programme: typeof foundations,
    startDate: string,
    historyWeeks: number,
    skip: (k: number) => boolean = () => false,
  ) => {
    const key = DEMO_CLIENTS[spec.scenario].key;
    const clientId = clientIds[spec.scenario]!;
    const fromDay = addDays(monday, -7 * historyWeeks);
    const { sessions, byIndex } = programmeSessions(
      `owner-${key}`,
      programme,
      startDate,
      fromDay,
      skip,
      threeDay[0]!.time,
    );
    const ids = training(
      key,
      clientId,
      ctx.exercises.clients,
      spec.strength,
      sessions,
    );
    const result = datedProgramme(
      `owner-${key}`,
      programme,
      clientId,
      startDate,
      (k, dueDate) => {
        const sKey = byIndex.get(k);
        if (sKey && ids.has(sKey)) return ids.get(sKey)!;
        // Before the seeded history window: done, without a session row.
        if (dueDate < fromDay && !skip(k)) return "";
        return "missed";
      },
    );
    return { ...result, sessionIds: ids, sessions };
  };

  const specOf = (s: ClientScenario) => specs.find((x) => x.scenario === s)!;
  // Sam: on track; Foundations ends in 5 days.
  const sam = clientProgramme(
    specOf("on_track"),
    foundations,
    addDays(today, 5 - (foundations.durationWeeks * 7 - 1)),
    6,
  );
  // Priya: on the 4-day block, then dropped to one session last week.
  const priyaStart = addDays(monday, -7 * 5);
  const priya = clientProgramme(
    specOf("behind_training"),
    strengthBlock,
    priyaStart,
    5,
    (k) => {
      const week = Math.floor(k / 4);
      return week === 4
        ? k % 4 !== 0
        : week >= 5 || (week === 2 && k % 4 === 3);
    },
  );
  // Marcus: training is fine — it's the calories.
  const marcus = clientProgramme(
    specOf("over_calories"),
    foundations,
    addDays(monday, -7 * 4),
    4,
  );
  // Ellie: steady, check-in waiting for review.
  const ellie = clientProgramme(
    specOf("check_in_review"),
    foundations,
    addDays(monday, -7 * 7),
    5,
    (k) => k === 10,
  );
  // Tom: first week, programme started two days ago.
  const tom = clientProgramme(
    specOf("first_week"),
    foundations,
    addDays(today, -2),
    1,
  );

  // Nutrition logs.
  const clientIdOf = (s: ClientScenario) => clientIds[s]!;
  foodLog(
    "sam",
    clientIdOf("on_track"),
    2300,
    14,
    (d) => 0.95 + hashUnit(`sam:${d}`) * 0.08,
  );
  foodLog(
    "priya",
    clientIdOf("behind_training"),
    1900,
    14,
    (d) => 0.85 + hashUnit(`priya:${d}`) * 0.2,
    (d, slot) => (hashUnit(`priya-skip:${d}:${slot}`) < 0.15 ? null : {}),
  );
  foodLog(
    "marcus",
    clientIdOf("over_calories"),
    2200,
    14,
    (d) =>
      (d >= addDays(today, -8) ? 1.28 : 1.05) + hashUnit(`marcus:${d}`) * 0.1,
  );
  foodLog(
    "ellie",
    clientIdOf("check_in_review"),
    2000,
    14,
    (d) => 0.94 + hashUnit(`ellie:${d}`) * 0.1,
  );
  foodLog(
    "tom",
    clientIdOf("first_week"),
    2800,
    3,
    (d) => 0.8 + hashUnit(`tom:${d}`) * 0.15,
  );

  // Weight.
  for (const spec of specs) {
    const person = DEMO_CLIENTS[spec.scenario];
    weights(
      person.key,
      clientIds[spec.scenario]!,
      person.startWeightKg,
      spec.weightPerWeek,
      spec.scenario === "first_week" ? 0 : 8,
      spec.scenario === "on_track",
    );
  }

  // Forms: starter on join, weekly check-ins.
  const clientForms = (
    scenario: ClientScenario,
    weekly: {
      weeksAgo: number;
      status: "completed" | "missed" | "pending";
      reviewed?: boolean;
    }[],
  ) => {
    const spec = specOf(scenario);
    const person = DEMO_CLIENTS[scenario];
    const clientId = clientIds[scenario]!;
    const relId = relIds[scenario];
    const activatedAt = at(addDays(today, -spec.activatedDaysAgo), "11:00");
    const starterSubmitted = addMinutes(activatedAt, 240);
    const starter = formRequest({
      key: `owner-${person.key}:starter`,
      forms: ownerForms,
      which: "starter",
      trainerId: ownerId,
      clientId,
      relationshipId: relId,
      periodKey: `join:c${activatedAt.getTime()}`,
      sentAt: activatedAt,
      status: "completed",
      submittedAt: starterSubmitted,
      answers: {
        goal: spec.weightPerWeek < 0 ? "Lose fat" : "Build muscle",
        experience:
          person.fitnessLevel === "beginner" ? "Under 1 year" : "1–3 years",
        days: spec.sessionsPerWeek,
        equipment: ["Full gym"],
      },
      reviewed:
        scenario === "first_week"
          ? undefined
          : { at: addMinutes(starterSubmitted, 600), reply: null },
    });
    const results: {
      weeksAgo: number;
      requestId: string;
      responseId: string | null;
      submittedAt: Date | null;
      title: string;
      formId: string;
    }[] = [];
    for (const w of weekly) {
      const day = periodDay(w.weeksAgo);
      const sentAt = at(day, "09:00");
      const submittedAt =
        w.weeksAgo === 0
          ? at(yesterday, "19:10")
          : at(addDays(day, 1), "19:40");
      const completed = w.status === "completed" && isPast(submittedAt);
      const r = formRequest({
        key: `owner-${person.key}:weekly:${w.weeksAgo}`,
        forms: ownerForms,
        which: "weekly",
        trainerId: ownerId,
        clientId,
        relationshipId: relId,
        periodKey: isoWeekKey(day),
        sentAt,
        status: completed
          ? "completed"
          : w.status === "completed"
            ? "pending"
            : w.status,
        submittedAt: completed ? submittedAt : undefined,
        answers: weeklyAnswers(
          `${person.key}:${w.weeksAgo}`,
          person.startWeightKg + spec.weightPerWeek * (8 - w.weeksAgo),
          w.weeksAgo === 1 && scenario === "behind_training"
            ? 1
            : spec.sessionsPerWeek,
        ),
        reviewed:
          completed && w.reviewed
            ? {
                at: addMinutes(submittedAt, 60 * 12),
                reply: "Nice work — keep it going.",
              }
            : undefined,
      });
      results.push({
        weeksAgo: w.weeksAgo,
        ...r,
        submittedAt: completed ? submittedAt : null,
      });
    }
    return { starter, weekly: results };
  };
  const samForms = clientForms("on_track", [
    { weeksAgo: 2, status: "completed", reviewed: true },
    { weeksAgo: 1, status: "completed", reviewed: true },
    { weeksAgo: 0, status: "completed", reviewed: true },
  ]);
  const priyaForms = clientForms("behind_training", [
    { weeksAgo: 2, status: "completed", reviewed: true },
    { weeksAgo: 1, status: "missed" },
    { weeksAgo: 0, status: "pending" },
  ]);
  clientForms("over_calories", [
    { weeksAgo: 2, status: "completed", reviewed: true },
    { weeksAgo: 1, status: "completed", reviewed: true },
    { weeksAgo: 0, status: "pending" },
  ]);
  const ellieForms = clientForms("check_in_review", [
    { weeksAgo: 2, status: "completed", reviewed: true },
    { weeksAgo: 1, status: "completed", reviewed: true },
    { weeksAgo: 0, status: "completed" },
  ]);
  const tomForms = clientForms("first_week", [
    { weeksAgo: 0, status: "pending" },
  ]);

  // Progress photos (records only; see README: no image objects are uploaded).
  const photoSet = (
    key: string,
    userId: string,
    takenOn: string,
    source: "self" | "check_in",
    formResponseId: string | null,
  ) => {
    const setId = demoId(`photo-set:${key}`);
    const createdAt = at(takenOn, "07:45");
    p.add<typeof progressPhotoSets>("progress_photo_sets", {
      id: setId,
      userId,
      takenOn,
      source,
      formResponseId,
      status: "ready",
      createdAt,
      updatedAt: createdAt,
    });
    for (const pose of ["front", "side", "back"] as const) {
      p.add<typeof progressPhotos>("progress_photos", {
        id: demoId(`photo:${key}:${pose}`),
        setId,
        pose,
        s3Key: `progress/${userId}/${setId}/${pose}.jpg`,
        bytes: 640_000,
        width: 1080,
        height: 1440,
        status: "ready",
        createdAt,
      });
    }
  };
  photoSet("sam:1", clientIdOf("on_track"), addDays(today, -28), "self", null);
  photoSet("sam:2", clientIdOf("on_track"), addDays(today, -7), "self", null);
  const ellieLatest = ellieForms.weekly.find((w) => w.weeksAgo === 0)!;
  if (ellieLatest.responseId) {
    photoSet(
      "ellie:check-in",
      clientIdOf("check_in_review"),
      yesterday,
      "check_in",
      ellieLatest.responseId,
    );
  }

  // Meal-plan library and assignments.
  const leanPlan = mealPlan(
    "owner-lean-bulk",
    ownerId,
    "Lean bulk — 2,800 kcal",
    "Five meals, 160 g protein. For clients putting on size.",
    1.25,
  );
  const cutPlan = mealPlan(
    "owner-cut",
    ownerId,
    "Cut — 2,200 kcal",
    "High protein, high volume. Fill up on veg.",
    0.95,
  );
  mealPlan(
    "owner-veggie",
    ownerId,
    "High-protein vegetarian — 2,000 kcal",
    "No meat, 130 g protein from dairy, eggs and pulses.",
    0.88,
  );
  const assignPlan = (
    key: string,
    planId: string,
    scenario: ClientScenario,
    status: "sent" | "added",
    daysAgo: number,
    noteText: string,
  ) => {
    const sentAt = at(addDays(today, -daysAgo), "17:30");
    p.add<typeof nutritionPlanAssignments>("nutrition_plan_assignments", {
      id: demoId(`nutrition-plan-assignment:${key}`),
      planId,
      trainerId: ownerId,
      clientId: clientIds[scenario]!,
      relationshipId: relIds[scenario],
      note: noteText,
      status,
      seenRevision: status === "added" ? 1 : 0,
      sentAt,
      addedAt: status === "added" ? addMinutes(sentAt, 120) : null,
      updatedAt: status === "added" ? addMinutes(sentAt, 120) : sentAt,
    });
  };
  assignPlan(
    "owner-sam",
    cutPlan,
    "on_track",
    "added",
    40,
    "Stick with this through to the end of the block.",
  );
  assignPlan(
    "owner-marcus",
    cutPlan,
    "over_calories",
    "sent",
    2,
    "Let's tighten things up — try this for a fortnight.",
  );
  assignPlan(
    "owner-tom",
    leanPlan,
    "first_week",
    "sent",
    2,
    "A starting point. Tell me what you'd swap.",
  );

  // Resources shared with clients.
  const share = (
    key: string,
    resource: string,
    scenario: ClientScenario,
    daysAgo: number,
    opened: boolean,
  ) =>
    shareResource(
      `owner-${key}`,
      resource,
      ownerId,
      clientIds[scenario]!,
      relIds[scenario],
      at(addDays(today, -daysAgo), "12:30"),
      opened,
    );
  share("sam:eatwell", ownerResources.eatwell!, "on_track", 80, true);
  share("sam:sleep", ownerResources.sleep!, "on_track", 20, true);
  share("ellie:water", ownerResources.water!, "check_in_review", 10, false);
  share("tom:activity", ownerResources.activity!, "first_week", 3, true);
  share("tom:eatwell", ownerResources.eatwell!, "first_week", 3, false);

  // Calendar: this week and next.
  const att = (s: ClientScenario, status: "invited" | "accepted") => ({
    clientId: clientIds[s]!,
    relationshipId: relIds[s],
    status,
  });
  const samSeries = stableUuid("coach-session-series:owner-sam");
  coachSession(
    "owner:sam:1",
    ownerId,
    "in_person",
    addDays(today, 1),
    "07:00",
    60,
    [att("on_track", "accepted")],
    { seriesId: samSeries, notes: "Weekly PT — lower body." },
  );
  coachSession(
    "owner:sam:2",
    ownerId,
    "in_person",
    addDays(today, 8),
    "07:00",
    60,
    [att("on_track", "accepted")],
    { seriesId: samSeries, notes: "Weekly PT — lower body." },
  );
  coachSession(
    "owner:ellie:call",
    ownerId,
    "check_in_call",
    yesterday,
    "12:30",
    20,
    [att("check_in_review", "accepted")],
    { notes: "Talk through the half-marathon plan." },
  );
  coachSession(
    "owner:marcus:video",
    ownerId,
    "video",
    addDays(today, 2),
    "18:30",
    30,
    [att("over_calories", "invited")],
    { notes: "Food diary review." },
  );
  coachSession(
    "owner:priya:call",
    ownerId,
    "check_in_call",
    addDays(today, 6),
    "12:00",
    20,
    [att("behind_training", "invited")],
    { notes: "Check in on training — find days that work." },
  );
  coachSession(
    "owner:tom:first",
    ownerId,
    "in_person",
    addDays(today, 9),
    "17:30",
    60,
    [att("first_week", "accepted")],
    { notes: "First session: movement screen and Full Body A walk-through." },
  );
  coachSession(
    "owner:own:1",
    ownerId,
    "own_training",
    addDays(today, 1),
    "12:00",
    60,
    [],
    { notes: "My training: Upper A." },
  );
  coachSession(
    "owner:own:2",
    ownerId,
    "own_training",
    addDays(today, 10),
    "12:00",
    60,
    [],
    { notes: "My training: Lower B." },
  );

  // Notes.
  const noteFor = (
    key: string,
    scenario: ClientScenario,
    noteType: "progress" | "injury" | "milestone" | "concern" | "general",
    title: string,
    content: string,
    daysAgo: number,
  ) => {
    const createdAt = at(addDays(today, -daysAgo), "20:00");
    p.add<typeof trainerClientNotes>("trainer_client_notes", {
      id: demoId(`note:owner-${key}`),
      trainerId: ownerId,
      clientId: clientIds[scenario]!,
      noteType,
      title,
      content,
      isPrivate: true,
      createdAt,
      updatedAt: createdAt,
    });
  };
  noteFor(
    "sam:1",
    "on_track",
    "milestone",
    "Down 4 kg",
    "Down 4 kg since starting, squat still going up. Plan a diet break after the block.",
    6,
  );
  noteFor(
    "sam:2",
    "on_track",
    "progress",
    "Next block",
    "Move to the upper/lower split when Foundations ends.",
    2,
  );
  noteFor(
    "priya:1",
    "behind_training",
    "concern",
    "Work stress",
    "New job — training dropped off. Offer shorter sessions.",
    4,
  );
  noteFor(
    "priya:2",
    "behind_training",
    "injury",
    "Left knee",
    "Mild knee pain on lunges. Swap for split squats to a box.",
    20,
  );
  noteFor(
    "marcus:1",
    "over_calories",
    "concern",
    "Weekend eating",
    "Weekends are 1,000 kcal over. Discuss a plan for meals out.",
    3,
  );
  noteFor(
    "ellie:1",
    "check_in_review",
    "general",
    "Race in March",
    "Half marathon 15 March. Keep two lifting days through the taper.",
    15,
  );
  noteFor(
    "tom:1",
    "first_week",
    "general",
    "Starting point",
    "Brand new to lifting. Keep it simple for the first month.",
    2,
  );

  // Cached AI weekly summary for the on-track client (yesterday).
  p.add<typeof clientAiSummaries>("client_ai_summaries", {
    id: demoId("ai-summary:owner-sam"),
    trainerId: ownerId,
    clientId: clientIdOf("on_track"),
    coversDate: yesterday,
    summary:
      "Sam trained three times this week and logged food every day, averaging 2,240 kcal against a 2,300 target. Weight is down 0.5 kg on last week and squat is up 2.5 kg.",
    model: "demo-seed",
    generatedAt: at(today, "06:00"),
    headline: "Another solid week — on track on every measure",
    areas: [
      { area: "training", status: "good", text: "3 of 3 sessions done." },
      {
        area: "calories",
        status: "good",
        text: "Within 5% of target on 6 of 7 days.",
      },
      {
        area: "checkIns",
        status: "good",
        text: "Weekly check-in in on time; down 0.5 kg.",
      },
      {
        area: "mealPlan",
        status: "info",
        text: "Following the Cut plan you sent.",
      },
    ],
    ask: "Ask how the diet break plan sounds for after this block.",
    weekOfProgramme: {
      week: foundations.durationWeeks,
      of: foundations.durationWeeks,
    },
  });

  // ── The invited client ─────────────────────────────────────────────────────
  const jordan = DEMO_CLIENTS.invited;
  const jordanProfileId = demoId(`client-profile:owner-${jordan.key}`);
  scenarios.invited = { userId: null, profileId: jordanProfileId };
  const invitedAt =
    at(today, "08:00") < now ? at(today, "08:00") : addMinutes(now, -30);
  p.add<typeof coachClientProfiles>("coach_client_profiles", {
    id: jordanProfileId,
    trainerId: ownerId,
    displayName: jordan.fullName,
    contactEmail: demoEmail(jordan.key),
    goal: jordan.goal,
    privateNotes: "Met at the gym open day. Prefers mornings.",
    status: "invited",
    createdAt: addMinutes(invitedAt, -20),
    updatedAt: invitedAt,
  });
  p.add<typeof trainerInviteCodes>("trainer_invite_codes", {
    id: demoId(`invite-code:owner-${jordan.key}`),
    trainerId: ownerId,
    code: inviteCode(`invite:${ownerId}`),
    status: "active",
    expiresAt: addMinutes(invitedAt, 7 * 24 * 60),
    clientProfileId: jordanProfileId,
    createdAt: invitedAt,
  });
  const setup = (
    section: string,
    refId: string | null,
    sortOrder: number,
    config: Row = {},
  ) =>
    p.add<typeof coachClientSetupItems>("coach_client_setup_items", {
      id: demoId(`setup-item:owner-${jordan.key}:${section}:${sortOrder}`),
      profileId: jordanProfileId,
      section,
      refId,
      config,
      sortOrder,
      createdAt: invitedAt,
      updatedAt: invitedAt,
    });
  setup("starter_form", ownerForms.starter.formId, 0);
  setup("repeating_form", ownerForms.weekly.formId, 1);
  setup("programme", foundations.id, 2, { scheduleMode: "sequence" });
  setup("resource", ownerResources.activity!, 3);

  // ── Coach events (Today queue + Notifications) for the owner ───────────────
  const event = (
    key: string,
    scenario: ClientScenario,
    kind: string,
    occurredAt: Date,
    entity: { type: string; id: string },
    payload: Row,
    dedupeKey: string,
    state: { read?: boolean; actioned?: boolean } = {},
  ) => {
    if (!isPast(occurredAt)) occurredAt = addMinutes(now, -5);
    p.add<typeof coachEvents>("coach_events", {
      id: demoId(`coach-event:${key}`),
      trainerId: ownerId,
      clientId: clientIds[scenario],
      relationshipId: relIds[scenario],
      kind,
      entityType: entity.type,
      entityId: entity.id,
      payload,
      occurredAt,
      readAt:
        state.read || state.actioned ? past(addMinutes(occurredAt, 30)) : null,
      actionedAt: state.actioned ? past(addMinutes(occurredAt, 45)) : null,
      pushState: "none",
      dedupeKey,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    });
  };
  const tomActivated = at(
    addDays(today, -specOf("first_week").activatedDaysAgo),
    "11:00",
  );
  event(
    "tom:accepted",
    "first_week",
    "client_accepted",
    tomActivated,
    { type: "relationship", id: relIds.first_week },
    {},
    `client_accepted:${relIds.first_week}:c${tomActivated.getTime()}`,
  );
  event(
    "tom:starter",
    "first_week",
    "form_completed",
    addMinutes(tomActivated, 240),
    { type: "coach_form_response", id: tomForms.starter.responseId! },
    {
      requestId: tomForms.starter.requestId,
      responseId: tomForms.starter.responseId,
      formId: tomForms.starter.formId,
      formTitle: tomForms.starter.title,
      trigger: "on_join",
      late: false,
    },
    `form_completed:${tomForms.starter.requestId}`,
    { read: true },
  );
  if (ellieLatest.responseId) {
    event(
      "ellie:check-in",
      "check_in_review",
      "check_in_completed",
      ellieLatest.submittedAt!,
      { type: "coach_form_response", id: ellieLatest.responseId },
      {
        requestId: ellieLatest.requestId,
        responseId: ellieLatest.responseId,
        formId: ellieLatest.formId,
        formTitle: ellieLatest.title,
        trigger: "weekly",
        late: false,
      },
      `form_completed:${ellieLatest.requestId}`,
    );
  }
  const samLatest = samForms.weekly.find((w) => w.weeksAgo === 0)!;
  if (samLatest.responseId) {
    event(
      "sam:check-in",
      "on_track",
      "check_in_completed",
      samLatest.submittedAt!,
      { type: "coach_form_response", id: samLatest.responseId },
      {
        requestId: samLatest.requestId,
        responseId: samLatest.responseId,
        formId: samLatest.formId,
        formTitle: samLatest.title,
        trigger: "weekly",
        late: false,
      },
      `form_completed:${samLatest.requestId}`,
      { actioned: true },
    );
  }
  const priyaMissed = priyaForms.weekly.find((w) => w.weeksAgo === 1)!;
  event(
    "priya:missed",
    "behind_training",
    "form_missed",
    at(periodDay(0), "09:01"),
    { type: "coach_form_request", id: priyaMissed.requestId },
    {
      requestId: priyaMissed.requestId,
      formId: priyaMissed.formId,
      formTitle: priyaMissed.title,
      trigger: "weekly",
    },
    `form_missed:${priyaMissed.requestId}`,
  );
  const behindTo = addDays(today, -1);
  event(
    "priya:behind",
    "behind_training",
    "training_behind",
    at(today, "06:30"),
    { type: "relationship", id: relIds.behind_training },
    { done: 1, target: 4, label: "1 of 4 sessions" },
    `training_behind:${relIds.behind_training}:${behindTo}`,
  );
  event(
    "sam:programme-ending",
    "on_track",
    "programme_ending",
    at(today, "06:30"),
    { type: "program_assignment", id: sam.assignmentId },
    {
      assignmentId: sam.assignmentId,
      programId: foundations.id,
      programName: "12-week Foundations",
      endDate: sam.endDate,
    },
    `programme_ending:${sam.assignmentId}:${sam.endDate}`,
  );
  // Feed-only items: the latest finished workouts, and a record.
  const recent: {
    scenario: ClientScenario;
    ids: Map<string, string>;
    sessions: TrainingSession[];
  }[] = [
    { scenario: "on_track", ids: sam.sessionIds, sessions: sam.sessions },
    {
      scenario: "over_calories",
      ids: marcus.sessionIds,
      sessions: marcus.sessions,
    },
    {
      scenario: "check_in_review",
      ids: ellie.sessionIds,
      sessions: ellie.sessions,
    },
    { scenario: "first_week", ids: tom.sessionIds, sessions: tom.sessions },
    {
      scenario: "behind_training",
      ids: priya.sessionIds,
      sessions: priya.sessions,
    },
  ];
  for (const r of recent) {
    const done = r.sessions.filter((s) => r.ids.has(s.key)).slice(-2);
    for (const s of done) {
      const sessionId = r.ids.get(s.key)!;
      const occurredAt = addMinutes(at(s.day, s.time), s.spec.minutes);
      event(
        `workout:${s.key}`,
        r.scenario,
        "workout_completed",
        occurredAt,
        { type: "workout_session", id: sessionId },
        {
          sessionId,
          workoutName: s.spec.name,
          rating: s.rating ?? 4,
          difficulty: 7,
          note: null,
          durationSeconds: s.spec.minutes * 60,
        },
        `workout_completed:${sessionId}`,
        { read: true },
      );
    }
  }
  const samLast = sam.sessions.filter((s) => sam.sessionIds.has(s.key)).at(-1);
  const squatId = ctx.exercises.clients.squat;
  if (samLast && squatId) {
    const sessionId = sam.sessionIds.get(samLast.key)!;
    event(
      `record:${samLast.key}`,
      "on_track",
      "record_hit",
      addMinutes(at(samLast.day, samLast.time), samLast.spec.minutes),
      { type: "workout_session", id: sessionId },
      {
        sessionId,
        workoutName: samLast.spec.name,
        records: [
          {
            exerciseId: squatId,
            exerciseName: "Squat",
            recordType: "max_weight",
            value: plate((60 + 2.5 * samLast.week) * 0.95),
          },
        ],
      },
      `record_hit:${sessionId}`,
    );
  }

  // ── Notifications for the owner as an athlete ──────────────────────────────
  note("owner:form-request", ownerId, {
    type: "form_request",
    title: `${DEMO_COACH.fullName} sent you Weekly check-in`,
    message: "Open the app to fill it in.",
    data: {
      requestId: ownerDueRequestId,
      formId: coachForms_.weekly.formId,
      dueAt: addMinutes(at(periodDay(0), "09:00"), 72 * 60).toISOString(),
      deepLink: `persistencemobile://forms/${ownerDueRequestId}`,
    },
    relatedEntityType: "coach_form_request",
    relatedEntityId: ownerDueRequestId,
    createdAt: at(periodDay(0), "09:00"),
  });
  note("owner:meal-plan", ownerId, {
    type: "meal_plan_assigned",
    title: `${DEMO_COACH.fullName} sent you a meal plan`,
    message: "Use this on training days.",
    data: {
      deepLink: "/nutrition",
      planId: coachPlanId,
      assignmentId: demoId("nutrition-plan-assignment:coach-owner"),
      trainerId: COACH_ID,
    },
    relatedEntityType: "nutrition_plan",
    relatedEntityId: coachPlanId,
    isRead: true,
    readAt: addMinutes(ownerPlanAssignedAt, 60),
    createdAt: ownerPlanAssignedAt,
  });
  note("owner:coach-session", ownerId, {
    type: "coach_session",
    title: `${DEMO_COACH.fullName} booked a session`,
    message: "In person · Technique session",
    data: {
      action: "booked",
      sessionId: ownerSession1,
      startsAt: at(addDays(today, 2), "07:00").toISOString(),
      seriesId: null,
    },
    relatedEntityType: "coach_session",
    relatedEntityId: ownerSession1,
    createdAt: at(addDays(today, -1), "12:00"),
  });

  p.flushRecords();

  return {
    ownerId,
    users,
    steps: p.toSteps(),
    updates: p.updates,
    scenarios,
  };
}

/** A 6-character invite code in the app's alphabet, stable per key. */
export function inviteCode(key: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(hashUnit(`${key}:${i}`) * chars.length)];
  }
  return code;
}
