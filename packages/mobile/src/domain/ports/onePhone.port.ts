import type { Result } from "@/shared/errors";
import type { SocialPerson } from "./togetherSocial.port";
import type {
  TogetherOfflineApiError,
  TogetherRecoveryExecution,
  TogetherRecoveryPlan,
} from "./togetherOfflineApi.port";

/**
 * One-phone partner workouts, both sides (PER-254). Contract:
 * specs/milestones/TRAIN-TOGETHER/ONE-PHONE-BACKEND-BRIEF.md.
 */
export type OnePhoneError = TogetherOfflineApiError;
export type OnePhoneResult<T> = Promise<Result<T, OnePhoneError>>;

/** A workout a partner logged for me, still waiting. */
export interface WaitingWorkout {
  id: string;
  sender: SocialPerson;
  workoutName: string;
  startedAt: string;
  completedAt: string;
  receivedAt: string;
  expiresAt: string;
}
export interface OnePhoneRatings {
  difficultyRanking: number | null;
  overallRpe: number | null;
}
export interface OnePhoneExercise {
  name: string;
  category: string | null;
  primaryMuscles: string[];
  thumbnailUrl: string | null;
}
export type SentWorkoutStatus = "waiting" | "saved" | "not_saved" | "expired";
export interface SentWorkout {
  id: string;
  status: SentWorkoutStatus;
  /** null once either person has blocked the other. */
  sender: SocialPerson | null;
  workoutName: string;
  startedAt: string;
  completedAt: string;
  receivedAt: string;
  expiresAt: string;
  historyId: string | null;
  /** The reader's own Train together access: false shows "Subscribe to save". */
  canSave: boolean;
  /** Present only while the workout waits. */
  workout: {
    plan: TogetherRecoveryPlan;
    execution: TogetherRecoveryExecution;
    exercises: Record<string, OnePhoneExercise>;
    ratings: OnePhoneRatings;
  } | null;
  /** The reader's own saved workout covering some of the same time. */
  overlap: {
    historyId: string;
    name: string | null;
    startedAt: string;
    completedAt: string;
    exerciseCount: number;
    volumeKg: number;
  } | null;
}
export interface OnePhoneSettings {
  partnersCanLogForMe: boolean;
  muted: { person: SocialPerson; mutedSince: string }[];
}
export interface PreviousNumbersPermission {
  person: SocialPerson;
  /** They can see mine. */
  allowed: boolean;
  allowedSince: string | null;
  /** I can see theirs. */
  sharesWithMe: boolean;
}

/** What one partner's half of a one-phone workout is sent as. */
export interface SendWorkoutBody {
  recipientId: string;
  /** One id per workout: with the recipient, it makes a send happen once. */
  clientWorkoutId: string;
  startedAt: string;
  completedAt: string;
  plan: TogetherRecoveryPlan;
  execution: TogetherRecoveryExecution;
  ratings: OnePhoneRatings;
}
/** All a sender may know about one partner's half. */
export interface SenderStatus {
  id: string;
  status: SentWorkoutStatus;
  /** While waiting: when it is removed. */
  expiresAt: string | null;
  resolvedAt: string | null;
}
export interface PartnerPreviousRow {
  exerciseId: string;
  setNumber: number;
  weightKg: number;
  reps: number;
  recordedAt: string;
}

export interface OnePhoneApi {
  /** Sends one partner's half; a repeat reads back how the first one stands. */
  send(key: string, body: SendWorkoutBody): OnePhoneResult<SenderStatus>;
  /** How each partner's half of one of my workouts stands. */
  sentStatus(clientWorkoutId: string): OnePhoneResult<SenderStatus[]>;
  /** A partner's last numbers for these exercises, if they allow it. */
  previousValues(
    userId: string,
    exerciseIds: readonly string[],
  ): OnePhoneResult<{ ownerId: string; values: PartnerPreviousRow[] }>;
  waiting(): OnePhoneResult<WaitingWorkout[]>;
  read(id: string): OnePhoneResult<SentWorkout>;
  accept(
    id: string,
    key: string,
    body: { execution: TogetherRecoveryExecution; ratings: OnePhoneRatings },
  ): OnePhoneResult<{
    id: string;
    status: "saved";
    historyId: string | null;
    /** True once per partner: the first save from them. */
    offerPreviousNumbers: boolean;
  }>;
  decline(
    id: string,
    key: string,
  ): OnePhoneResult<{ id: string; status: "not_saved" }>;
  settings(): OnePhoneResult<OnePhoneSettings>;
  setPartnersCanLog(
    key: string,
    partnersCanLogForMe: boolean,
  ): OnePhoneResult<{ partnersCanLogForMe: boolean }>;
  setMuted(
    userId: string,
    key: string,
    muted: boolean,
  ): OnePhoneResult<{ userId: string; muted: boolean }>;
  previousNumbers(): OnePhoneResult<PreviousNumbersPermission[]>;
  setPreviousNumbers(
    userId: string,
    key: string,
    allowed: boolean,
  ): OnePhoneResult<{
    userId: string;
    allowed: boolean;
    allowedSince: string | null;
  }>;
}
