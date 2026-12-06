import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import {
  coachClientSettings,
  habitCompletions,
  habitConfigs,
  nutritionEntries,
  nutritionTargets,
  profiles,
  ptClientRelationships,
  userGoals,
  workoutSessions,
} from "@persistence/db";
import { getDb } from "@persistence/db/client";
import {
  habitCategoryShared,
  sharingForRelationships,
} from "../relationships/sharingAreas";
import { settingsDto } from "../coaching/clientSettings";
import {
  isHabitCategory,
  resolveCalorieHabitTarget,
  type HabitCategory,
  type HabitCompletionRule,
} from "../habits/habitCategories";
import { weekMet } from "../streaks/collection";
import {
  addDays,
  localDateIn,
  safeTimeZone,
  type AreaOnTrack,
  type LocalDate,
} from "./computeAdherence";

/**
 * PER-223 (K1a "Clients on track"): the rows that come from the HABITS a
 * coach set up for a client (Brad, 4 Dec: "On track should respect what
 * habits the coach sets up"). One row per habit category — Calories, Water,
 * Gym, Steps, Sleep — never blended with each other or with Training.
 *
 * A client counts in a category only when:
 *  - THIS coach assigned that habit (`user_goals.assigned_by_user_id`), and
 *    it is active. A habit the client set themselves, or another coach's, is
 *    not a target this coach set, so the client is left out.
 *  - The area is switched on for the client: Calories needs the coach's
 *    "Track calories" and the Nutrition feature; the other habits need the
 *    Habits feature (coach client settings, C3.9).
 *  - The habit and the coaching both cover the whole window (habit
 *    `effective_from` and the coaching start on or before its first day):
 *    a weekly bar can't fairly judge part of a week. Same rule as the
 *    training-behind alert and the habit streak's anti-gaming gate.
 *
 * On track = the habit's own week is met, with the habit streak's rule
 * (`weekMet`): Gym, completed sessions >= the coach's sessions-per-week
 * target; Water/Steps/Sleep, days whose logged total >= the target on at
 * least the coach's days-per-week; Calories, days whose kcal is within the
 * coach's leniency (± tolerance %) of the client's Fuel target on at least
 * the coach's days-per-week. Nothing here invents a threshold.
 *
 * Window: rolling, never Monday to Sunday. Day-based habits look at the last
 * 7 COMPLETED days in the client's time zone (today is still going); Gym
 * counts today and the previous 6 days, like training adherence.
 */

export type HabitOnTrack = Partial<Record<HabitCategory, AreaOnTrack>>;

export interface CoachHabit {
  goalId: string;
  category: HabitCategory;
  completionRule: HabitCompletionRule;
  targetValue: number;
  daysPerWeek: number | null;
  tolerancePct: number | null;
  /** `YYYY-MM-DD`: the first day the habit counts. */
  effectiveFrom: LocalDate;
}

/** One client, as this coach set them up, with the data their habits need. */
export interface HabitSubject {
  clientId: string;
  timeZone: string;
  /** `activated_at` as a local day; null = no limit. */
  coachingStart: LocalDate | null;
  trackCalories: boolean;
  nutritionOn: boolean;
  habitsOn: boolean;
  habits: CoachHabit[];
  /** `nutrition_targets.daily_kcal`, the Calories habit's target. */
  dailyKcal: number | null;
  /** Summed kcal per local day (a day with entries is logged). */
  dayKcal: Map<LocalDate, number>;
  /** Summed habit_completions.value per goal per local day. */
  dayValue: Map<string, Map<LocalDate, number>>;
  /** Completed workout sessions. */
  sessions: Date[];
}

export interface HabitWindow {
  /** First and last day for day-based habits (completed days only). */
  dayFrom: LocalDate;
  dayTo: LocalDate;
  /** First and last day for Gym (includes today). */
  countFrom: LocalDate;
  countTo: LocalDate;
}

export function habitWindow(now: Date, timeZone: string): HabitWindow {
  const today = localDateIn(now, safeTimeZone(timeZone));
  return {
    dayFrom: addDays(today, -7),
    dayTo: addDays(today, -1),
    countFrom: addDays(today, -6),
    countTo: today,
  };
}

function areaOn(s: HabitSubject, category: HabitCategory): boolean {
  return category === "calories"
    ? s.trackCalories && s.nutritionOn
    : s.habitsOn;
}

/** Days in [from, to] that clear `qualifies`. */
function countDays(
  from: LocalDate,
  to: LocalDate,
  qualifies: (day: LocalDate) => boolean,
): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (qualifies(d)) n += 1;
  return n;
}

/**
 * Whether one client is on track for one coach-set habit: true / false, or
 * null when the client is left out (area off, or the habit or the coaching
 * doesn't cover the whole window).
 */
export function habitOnTrack(
  s: HabitSubject,
  h: CoachHabit,
  now: Date,
): boolean | null {
  if (!areaOn(s, h.category)) return null;
  const w = habitWindow(now, s.timeZone);
  const from = h.completionRule === "count" ? w.countFrom : w.dayFrom;
  if (h.effectiveFrom > from) return null;
  if (s.coachingStart !== null && s.coachingStart > from) return null;

  const tz = safeTimeZone(s.timeZone);
  let qualifyingDays = 0;
  let sessionCount = 0;
  let targetValue = h.targetValue;
  if (h.completionRule === "count") {
    sessionCount = s.sessions.filter((at) => {
      const day = localDateIn(at, tz);
      return day >= w.countFrom && day <= w.countTo;
    }).length;
  } else if (h.completionRule === "within_tolerance") {
    // The habit streak's rule: the client's Fuel target, the coach's ± %.
    targetValue = resolveCalorieHabitTarget(s.dailyKcal);
    const f = (h.tolerancePct ?? 0) / 100;
    const lower = targetValue * (1 - f);
    const upper = targetValue * (1 + f);
    qualifyingDays = countDays(w.dayFrom, w.dayTo, (d) => {
      const kcal = s.dayKcal.get(d);
      return kcal !== undefined && kcal >= lower && kcal <= upper;
    });
  } else {
    const byDay = s.dayValue.get(h.goalId);
    qualifyingDays = countDays(w.dayFrom, w.dayTo, (d) => {
      const value = byDay?.get(d);
      return value !== undefined && value >= h.targetValue;
    });
  }
  return weekMet({
    goalId: h.goalId,
    completionRule: h.completionRule,
    targetValue,
    daysPerWeek: h.daysPerWeek,
    tolerancePct: h.tolerancePct,
    qualifyingDays,
    sessionCount,
  });
}

/** Clients on track per habit category; a category no client counts in is absent. */
export function habitsOnTrack(
  subjects: readonly HabitSubject[],
  now: Date,
): HabitOnTrack {
  const out: HabitOnTrack = {};
  for (const s of subjects) {
    for (const h of s.habits) {
      const verdict = habitOnTrack(s, h, now);
      if (verdict === null) continue;
      const area = (out[h.category] ??= { onTrack: 0, clients: 0 });
      area.clients += 1;
      if (verdict) area.onTrack += 1;
    }
  }
  return out;
}

// ─── Loading ────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

/**
 * Every habit THIS coach set on their active, non-AI clients (live account),
 * with the client's settings under this coach and the data the habits need.
 * Each query is filtered by the caller's trainer id or by the client ids
 * that query returned, and bounded to the window (plus time-zone slack).
 * PER-222: `clientIds` narrows it to those clients (one client's band).
 */
export async function loadHabitSubjects(
  trainerId: string,
  now: Date,
  clientIds?: readonly string[],
): Promise<HabitSubject[]> {
  const db = getDb();
  const rows = await db
    .select({
      clientId: ptClientRelationships.clientId,
      relationshipId: ptClientRelationships.id,
      activatedAt: ptClientRelationships.activatedAt,
      timeZone: profiles.timezone,
      settings: coachClientSettings,
      goalId: habitConfigs.goalId,
      category: habitConfigs.category,
      completionRule: habitConfigs.completionRule,
      targetValue: habitConfigs.targetValue,
      daysPerWeek: habitConfigs.daysPerWeek,
      tolerancePct: habitConfigs.tolerancePct,
      effectiveFrom: habitConfigs.effectiveFrom,
    })
    .from(habitConfigs)
    .innerJoin(userGoals, eq(userGoals.id, habitConfigs.goalId))
    .innerJoin(
      ptClientRelationships,
      and(
        eq(ptClientRelationships.clientId, habitConfigs.userId),
        eq(ptClientRelationships.trainerId, trainerId),
      ),
    )
    .innerJoin(profiles, eq(profiles.id, ptClientRelationships.clientId))
    .leftJoin(
      coachClientSettings,
      and(
        eq(coachClientSettings.relationshipId, ptClientRelationships.id),
        eq(coachClientSettings.trainerId, trainerId),
      ),
    )
    .where(
      and(
        eq(userGoals.assignedByUserId, trainerId),
        eq(userGoals.isActive, true),
        eq(ptClientRelationships.status, "active"),
        eq(ptClientRelationships.isAiTrainer, false),
        isNull(profiles.deletedAt),
        clientIds
          ? inArray(ptClientRelationships.clientId, [...clientIds])
          : undefined,
      ),
    );

  // PER-212: a habit counts only when the client shares what it reads with
  // this coach (Habits and steps, plus food or workouts for the calories and
  // gym habits).
  const sharing = await sharingForRelationships(
    db,
    rows.map((r) => r.relationshipId),
  );
  const subjects = new Map<string, HabitSubject>();
  for (const r of rows) {
    if (!isHabitCategory(r.category)) continue;
    const areas = sharing.get(r.relationshipId)!;
    if (!habitCategoryShared(r.category, areas)) continue;
    let s = subjects.get(r.clientId);
    if (!s) {
      const settings = settingsDto(r.settings, r.relationshipId, r.clientId);
      const timeZone = safeTimeZone(r.timeZone);
      s = {
        clientId: r.clientId,
        timeZone,
        coachingStart: r.activatedAt
          ? localDateIn(new Date(r.activatedAt), timeZone)
          : null,
        trackCalories: settings.trackCalories && areas.food,
        nutritionOn: settings.features.nutrition,
        habitsOn: settings.features.habits,
        habits: [],
        dailyKcal: null,
        dayKcal: new Map(),
        dayValue: new Map(),
        sessions: [],
      };
      subjects.set(r.clientId, s);
    }
    s.habits.push({
      goalId: r.goalId,
      category: r.category,
      completionRule: r.completionRule as HabitCompletionRule,
      targetValue: Number(r.targetValue),
      daysPerWeek: r.daysPerWeek ?? null,
      tolerancePct: r.tolerancePct == null ? null : Number(r.tolerancePct),
      effectiveFrom: String(r.effectiveFrom).slice(0, 10),
    });
  }
  if (subjects.size === 0) return [];

  const list = [...subjects.values()];
  const idsWith = (rule: HabitCompletionRule) =>
    list
      .filter((s) => s.habits.some((h) => h.completionRule === rule))
      .map((s) => s.clientId);
  const calorieIds = idsWith("within_tolerance");
  const gymIds = idsWith("count");
  const valueGoalIds = list.flatMap((s) =>
    s.habits
      .filter((h) => h.completionRule === "value_gte")
      .map((h) => h.goalId),
  );
  const since = new Date(now.getTime() - 9 * DAY_MS);
  const sinceDay = since.toISOString().slice(0, 10);

  const [targets, entries, sessions, completions] = await Promise.all([
    calorieIds.length === 0
      ? []
      : db
          .select({
            userId: nutritionTargets.userId,
            dailyKcal: nutritionTargets.dailyKcal,
          })
          .from(nutritionTargets)
          .where(inArray(nutritionTargets.userId, calorieIds)),
    calorieIds.length === 0
      ? []
      : db
          .select({
            userId: nutritionEntries.userId,
            loggedAt: nutritionEntries.loggedAt,
            kcal: nutritionEntries.kcal,
          })
          .from(nutritionEntries)
          .where(
            and(
              inArray(nutritionEntries.userId, calorieIds),
              gte(nutritionEntries.loggedAt, since),
            ),
          ),
    gymIds.length === 0
      ? []
      : db
          .select({
            userId: workoutSessions.userId,
            completedAt: workoutSessions.completedAt,
          })
          .from(workoutSessions)
          .where(
            and(
              inArray(workoutSessions.userId, gymIds),
              eq(workoutSessions.status, "completed"),
              gte(workoutSessions.completedAt, since),
            ),
          ),
    valueGoalIds.length === 0
      ? []
      : db
          .select({
            goalId: habitCompletions.goalId,
            day: habitCompletions.localCompletedDate,
            value: habitCompletions.value,
          })
          .from(habitCompletions)
          .where(
            and(
              inArray(habitCompletions.goalId, valueGoalIds),
              sql`${habitCompletions.localCompletedDate} >= ${sinceDay}::date`,
            ),
          ),
  ]);

  for (const t of targets) {
    subjects.get(t.userId)!.dailyKcal = Number(t.dailyKcal);
  }
  for (const e of entries) {
    const s = subjects.get(e.userId)!;
    const day = localDateIn(e.loggedAt, s.timeZone);
    s.dayKcal.set(day, (s.dayKcal.get(day) ?? 0) + Number(e.kcal));
  }
  for (const w of sessions) {
    subjects.get(w.userId)!.sessions.push(w.completedAt!);
  }
  const ownerOf = new Map(
    list.flatMap((s) => s.habits.map((h) => [h.goalId, s] as const)),
  );
  for (const c of completions) {
    const s = ownerOf.get(c.goalId)!;
    const day = String(c.day).slice(0, 10);
    const byDay = s.dayValue.get(c.goalId) ?? new Map<LocalDate, number>();
    byDay.set(day, (byDay.get(day) ?? 0) + Number(c.value ?? 0));
    s.dayValue.set(c.goalId, byDay);
  }
  return list;
}

/** Clients on track per coach-set habit, for `/trainers/me/today`. */
export async function coachHabitsOnTrack(
  trainerId: string,
  now: Date,
): Promise<HabitOnTrack> {
  return habitsOnTrack(await loadHabitSubjects(trainerId, now), now);
}
