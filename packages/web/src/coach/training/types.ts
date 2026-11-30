/**
 * PER-142: wire shape of `GET /trainers/me/clients/:clientId/training-review`
 * (BE-H1, PER-113, backend design H) and the body-map path data.
 */

/** The ten display groups, in Recap's canvas order. */
export type MuscleGroup =
  | "back"
  | "quads"
  | "chest"
  | "shoulders"
  | "glutes"
  | "arms"
  | "hamstrings"
  | "core"
  | "calves"
  | "forearms";

/** Worked: a trained group's hard sets and lifted weight in the window. */
export interface WorkedRow {
  muscle: MuscleGroup;
  label: string;
  credit: number;
  /** Whole completed sets where the group was primary. */
  hardSets: number;
  weeklyGuide: number;
  ratio: number;
  share: number;
  /** 1–4 = 25 / 50 / 75 / 100 % of the shade on the map. */
  level: 0 | 1 | 2 | 3 | 4;
  /** Weight lifted in those sets (kg); 0 for bodyweight work. */
  volumeKg: number;
  /** A record in the window on a lift that trains this group. */
  pr: boolean;
}

/** Strength over 4 weeks: a group's main lift and its e1RM change. */
export interface StrengthRow {
  muscle: MuscleGroup;
  exerciseId: string;
  lift: string;
  /** The lift's latest best estimated 1RM (kg). */
  oneRepMaxKg: number | null;
  /** First workout → latest in the 4 weeks; null with only one workout. */
  change1RmPct: number | null;
  /** A record on this lift in the last 7 days. */
  record: boolean;
}

/** A record in the window, with the groups its lift trains. */
export interface PrHit {
  exerciseId: string;
  exerciseName: string;
  recordType: string;
  value: number;
  achievedAt: string;
  sessionId: string | null;
  setId: string | null;
  muscles: MuscleGroup[];
}

export interface TrainingReview {
  window: "7d" | "28d";
  timezone: string;
  /** The figure follows the client's profile sex; male by default. */
  bodyType: "male" | "female";
  from: string;
  to: string;
  strengthFrom: string;
  /** Most sets first. */
  worked: WorkedRow[];
  strength: StrengthRow[];
  /** Newest first. */
  prsHit: PrHit[];
  totals: {
    workouts: number;
    durationSeconds: number;
    volumeKg: number;
    sets: number;
  };
  asOf: string;
}

/** One figure side: its viewBox and every region's paths. */
export interface BodyFigure {
  viewBox: string;
  parts: { slug: string; d: string[] }[];
}

export type BodyPaths = Record<
  "male" | "female",
  Record<"front" | "back", BodyFigure>
>;
