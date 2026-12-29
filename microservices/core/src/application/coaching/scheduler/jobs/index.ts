import type { SchedulerJob } from "../coachScheduler";
import { coachPushesJob } from "./coachPushes";
import { chatChannelsJob } from "./chatChannels";
import { chatTranslationRemovalsJob } from "./chatTranslationRemovals";
import {
  inviteExpiryJob,
  programmeEndingJob,
  trainingBehindJob,
} from "./coachChecks";
import { formPeriodsJob } from "./formPeriods";
import { formPushesJob, missedFormsJob } from "./formRequests";
import { clientCopiesJob, heldPushesJob } from "./clientWorkouts";
import { sessionRemindersJob } from "./sessionReminders";
import { emailListSyncJob } from "./emailListSync";

/**
 * Every job `coachSchedulerCron` runs, in order (PER-117, design C D2).
 *
 * Forms first: periods (which also mark the previous period missed), then
 * overdue requests, then the athlete's pushes. The coach checks next. Coach
 * pushes last, so held pushes are released and anything left `pending` this
 * tick goes out in the same run.
 *
 * To add a job (BE-E1b chat retries, BE-I2 session reminders): import it and
 * add it here, before `coachPushesJob` if it writes coach events.
 */
export const COACH_SCHEDULER_JOBS: readonly SchedulerJob[] = [
  formPeriodsJob,
  missedFormsJob,
  formPushesJob,
  inviteExpiryJob,
  programmeEndingJob,
  trainingBehindJob,
  coachPushesJob,
  // PER-120 (design E): chat channel provisioning and freeze retries. Writes
  // no coach events, so it runs after coachPushesJob.
  chatChannelsJob,
  // PER-246: chat translations a client no longer agrees to, off Stream.
  chatTranslationRemovalsJob,
  // PER-262: pushes held for a coach's chat reply, then copies nothing uses.
  heldPushesJob,
  clientCopiesJob,
  // PER-266: marketing-email changes Resend doesn't have yet. Writes no coach
  // events and gives itself a minute at most, so it can't hold reminders up.
  emailListSyncJob,
  // PER-123 (design I): athlete session reminders. Writes no coach events, so
  // it runs after coachPushesJob.
  sessionRemindersJob,
];
