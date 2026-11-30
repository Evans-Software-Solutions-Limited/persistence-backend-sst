/**
 * PER-142 (APP-H2): wire shape of
 * `GET /trainers/me/clients/:clientId/training-review?window=7d|28d` (BE-H1,
 * PER-113, backend design H): the client's Worked muscles, Strength over 4
 * weeks and PRs hit, for the coach's muscle map (C3, C3.1, C8).
 */
import type { MuscleDisplayGroup } from "@persistence/training-metrics";
import type { RecordType } from "./record";
import type { RemoteMuscleRow, RemoteTotals } from "./trainingReads";

/** A trained group in the window: hard sets, weight lifted, PR this week. */
export type CoachWorkedRow = RemoteMuscleRow & {
  /** Weight lifted in the group's hard sets (kg); 0 for bodyweight work. */
  volumeKg: number;
  /** A record in the window on a lift that trains this group. */
  pr: boolean;
};

/** A group's main lift over the last 4 weeks and its e1RM change. */
export type CoachStrengthRow = {
  muscle: MuscleDisplayGroup;
  exerciseId: string;
  lift: string;
  /** The lift's latest best estimated 1RM (kg). */
  oneRepMaxKg: number | null;
  /** First workout → latest; null with only one workout in the 4 weeks. */
  change1RmPct: number | null;
  /** A record on this lift in the last 7 days. */
  record: boolean;
};

/** A record in the window, with the groups its lift trains. */
export type CoachPrHit = {
  exerciseId: string;
  exerciseName: string;
  recordType: RecordType;
  value: number;
  achievedAt: string;
  sessionId: string | null;
  setId: string | null;
  muscles: MuscleDisplayGroup[];
};

export type CoachTrainingReview = {
  window: "7d" | "28d";
  timezone: string;
  /** The figure follows the client's profile sex; male by default. */
  bodyType: "male" | "female";
  from: string;
  to: string;
  strengthFrom: string;
  /** Most sets first. */
  worked: CoachWorkedRow[];
  strength: CoachStrengthRow[];
  /** Newest first. */
  prsHit: CoachPrHit[];
  totals: RemoteTotals;
  asOf: string;
};
