import type { CoachScope } from "../relationships/resolveCoachScope";
import {
  AdherenceRepository,
  type AdherenceWindow,
} from "./adherenceRepository";
import {
  adherenceByArea,
  computeAdherence,
  practiceAdherence,
  trainingOnTrack,
  type AdherenceByArea,
  type AreaOnTrack,
  type AdherenceReport,
  type CalorieAdherence,
  type PracticeAdherence,
  type TrainingAdherence,
} from "./computeAdherence";
import type {
  ClientWeek,
  WeekCheckIn,
  WeekForms,
  WeekMessages,
} from "./clientWeek";

/**
 * The coach-side consumers of the one adherence calculation (PER-114, design
 * B D3). Each assembles input with `AdherenceRepository` and runs
 * `computeAdherence`, so the adherence route, roster, client detail and
 * overview always agree.
 */

/** The full report for one client (GET …/:clientId/adherence, detail). */
export async function clientAdherenceReport(
  scope: CoachScope,
  window: AdherenceWindow,
  now: Date = new Date(),
): Promise<AdherenceReport> {
  const input = await new AdherenceRepository().loadForScope(
    scope,
    window,
    now,
  );
  return computeAdherence(input);
}

/** 7-day reports for the caller's active clients, keyed by client id. */
async function trainerReports(
  trainerId: string,
  clientIds: string[] | undefined,
  now: Date,
): Promise<Map<string, AdherenceReport>> {
  const repo = new AdherenceRepository();
  const subjects = await repo.subjectsForTrainer(trainerId, clientIds);
  const inputs = await repo.loadMany(subjects, "7d", now);
  const out = new Map<string, AdherenceReport>();
  for (const s of subjects) {
    out.set(s.clientId, computeAdherence(inputs.get(s.relationshipId)!));
  }
  return out;
}

/**
 * Roster `adherenceByArea` per client id. Only ACTIVE clients get an entry;
 * a pending client (no active relationship) is absent and the roster shows
 * `null` for it.
 */
export async function rosterAdherenceByArea(
  trainerId: string,
  clientIds: string[],
  now: Date = new Date(),
): Promise<Map<string, AdherenceByArea>> {
  const reports = await trainerReports(trainerId, clientIds, now);
  const out = new Map<string, AdherenceByArea>();
  for (const [clientId, report] of reports) {
    out.set(clientId, adherenceByArea(report));
  }
  return out;
}

/** Overview `adherenceByArea`: practice level over every active client. */
export async function overviewAdherenceByArea(
  trainerId: string,
  now: Date = new Date(),
): Promise<PracticeAdherence> {
  const reports = await trainerReports(trainerId, undefined, now);
  return practiceAdherence([...reports.values()]);
}

/**
 * Client detail `last7Days` (design B D3). PER-222 fills `checkIn` and
 * `forms`, and adds `nextWorkout`, `messages` and `caloriesOnTrack`, from
 * `clientWeek.ts` (the C10m band). When those reads fail (`week` null) they
 * are null and training and calories still show. `expected` stays empty.
 */
export interface Last7Days {
  training: TrainingAdherence | null;
  calories: CalorieAdherence | null;
  checkIn: WeekCheckIn | null;
  forms: WeekForms | null;
  expected: never[];
  nextWorkout: string | null;
  messages: WeekMessages | null;
  caloriesOnTrack: boolean | null;
}

export function last7Days(
  report: AdherenceReport,
  week: ClientWeek | null = null,
): Last7Days {
  return {
    training: report.training ?? null,
    calories: report.calories ?? null,
    checkIn: week?.checkIn ?? null,
    forms: week?.forms ?? null,
    expected: [],
    nextWorkout: week?.nextWorkout ?? null,
    messages: week?.messages ?? null,
    caloriesOnTrack: week?.caloriesOnTrack ?? null,
  };
}

/**
 * PER-223: the Today strip's practice adherence and the This week panel's
 * Training on track, from one set of 7-day reports over every active client.
 */
export async function todayAdherence(
  trainerId: string,
  now: Date = new Date(),
): Promise<{ strip: PracticeAdherence; training?: AreaOnTrack }> {
  const reports = [
    ...(await trainerReports(trainerId, undefined, now)).values(),
  ];
  const training = trainingOnTrack(reports);
  return training
    ? { strip: practiceAdherence(reports), training }
    : { strip: practiceAdherence(reports) };
}
