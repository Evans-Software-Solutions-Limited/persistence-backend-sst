/**
 * Shared wording and number formats for the finish pages and Workout
 * details (PER-60 canvas row 3c).
 */

import { t } from "@persistence/i18n";
import type { RecordType } from "@/domain/models/record";
import { sessionDisplayName } from "@/domain/services/sessionService";
import type {
  MuscleShare,
  SummaryPage,
  SummaryRecord,
  WorkoutSummaryModel,
} from "@/domain/services/workoutSummary";
import type { WeightUnit } from "@/shared/utils";
import {
  displayLocale,
  fixedNumber,
  volumeInUnit,
  weightInUnit,
} from "@/shared/utils";
import {
  activityDistanceFromMeters,
  activityDistanceUnit,
} from "@/shared/utils/activityUnits";

/** Canvas wording: "Max weight", "1 rep max", "Max reps". */
export const RECORD_LABEL: Readonly<Record<RecordType, string>> = {
  get "1rm"() {
    return t("reference:record.1rm");
  },
  get "3rm"() {
    return t("reference:record.3rm");
  },
  get "5rm"() {
    return t("reference:record.5rm");
  },
  get "10rm"() {
    return t("reference:record.10rm");
  },
  get max_weight() {
    return t("reference:record.max_weight");
  },
  get max_volume() {
    return t("reference:record.max_volume");
  },
  get max_reps() {
    return t("reference:record.max_reps");
  },
  get best_time() {
    return t("reference:record.best_time");
  },
  get longest_distance() {
    return t("reference:record.longest_distance");
  },
};

const number = (n: number) =>
  n.toLocaleString(displayLocale("en-GB"), { maximumFractionDigits: 1 });

/** "4,820" in the athlete's unit. */
export const volumeText = (kg: number, unit: WeightUnit) =>
  volumeInUnit(kg, unit).toLocaleString(displayLocale("en-GB"));

/** "62.5" in the athlete's unit. */
export const weightText = (kg: number, unit: WeightUnit) =>
  number(weightInUnit(kg, unit));

/** "2.0 km", or miles for an imperial athlete. */
export function distanceText(meters: number, unit: WeightUnit): string {
  const units = unit === "lb" ? "imperial" : "metric";
  return `${fixedNumber(activityDistanceFromMeters(meters, units), 1)} ${activityDistanceUnit(units)}`;
}

/** "1:05" or "1:02:08". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "52 min". */
export const minutes = (seconds: number) =>
  t("train:count.minutes", {
    number: Math.max(0, Math.round(seconds / 60)),
  });

/** "23 Oct". */
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(displayLocale("en-GB"), {
    day: "numeric",
    month: "short",
  });

/** A record's value as number and unit: `{ value: "65", unit: "kg" }`. */
export function recordValue(
  type: RecordType,
  value: number,
  unit: WeightUnit,
): { value: string; unit: string } {
  switch (type) {
    case "max_reps":
      return {
        value: String(Math.round(value)),
        unit: t("train:sessionSummary.unitReps"),
      };
    case "best_time":
      return { value: clock(value), unit: "" };
    case "longest_distance":
      return { value: number(value), unit: "m" };
    case "max_volume":
      return { value: volumeText(value, unit), unit };
    default:
      return { value: weightText(value, unit), unit };
  }
}

export const recordText = (
  record: Pick<SummaryRecord, "recordType">,
  value: number,
  unit: WeightUnit,
) => {
  const v = recordValue(record.recordType, value, unit);
  return v.unit ? `${v.value} ${v.unit}` : v.value;
};

/** "Brad", "Brad and Tom", "Brad, Tom and Inés". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return t("train:sessionSummary.names", {
    first: names.slice(0, -1).join(", "),
    last: names[names.length - 1],
  });
}

export type SummaryConnection = "Nearby" | "Online" | "One phone";

const CONNECTION_KEY = {
  Nearby: "train:sessionSummary.connection.nearby",
  Online: "train:sessionSummary.connection.online",
  "One phone": "train:sessionSummary.connection.onePhone",
} as const;

/** How a Together session was connected, as shown. */
export const connectionText = (connection: SummaryConnection) =>
  t(CONNECTION_KEY[connection]);

/**
 * What Share sends for one summary page, as text: the system share sheet
 * carries it today; sharing the page as an image needs a native build.
 */
export function summaryShareText(
  page: SummaryPage | "details",
  p: {
    model: WorkoutSummaryModel;
    muscles: MuscleShare;
    records: readonly SummaryRecord[];
    rating: number | null;
    together?: {
      names: readonly string[];
      connection: SummaryConnection;
    } | null;
    unit: WeightUnit;
  },
): string {
  const m = p.model;
  const head = `${sessionDisplayName(m.name)} · ${shortDate(m.startedAt)} · ${minutes(m.durationSeconds)}`;
  const kg = (v: number) => `${volumeText(v, p.unit)} ${p.unit}`;
  const totals = [
    kg(m.volumeKg),
    t("train:sessionSummary.share.sets", { count: m.sets }),
    t("train:sessionSummary.share.reps", { count: m.reps }),
  ].join(" · ");
  const lines: string[] = [];
  switch (page) {
    case "totals":
      lines.push(t("train:sessionSummary.share.complete", { head }), totals);
      if (p.rating != null)
        lines.push(
          t("train:sessionSummary.share.effort", { rating: p.rating }),
        );
      break;
    case "muscles":
      lines.push(head, p.muscles.accessibilityLabel);
      break;
    case "exercises":
      lines.push(head, ...m.exercises.map((e) => `${e.name} ${e.setsLabel}`));
      break;
    case "volume":
      lines.push(
        t("train:sessionSummary.share.volume", { head }),
        ...m.volume.map((v) => `${v.name} ${kg(v.volumeKg)}`),
      );
      break;
    case "records":
      lines.push(
        p.records.length === 1
          ? t("train:sessionSummary.newRecord")
          : t("train:sessionSummary.newRecords", { count: p.records.length }),
        ...p.records.map(
          (r) =>
            `${r.exerciseName}: ${RECORD_LABEL[r.recordType]} ${recordText(r, r.newValue, p.unit)}`,
        ),
      );
      break;
    case "together":
      lines.push(
        t("train:sessionSummary.share.together", {
          names: listNames(p.together?.names ?? []),
        }),
        p.together
          ? `${head} · ${connectionText(p.together.connection)}`
          : head,
      );
      break;
    case "details":
      lines.push(
        head,
        totals,
        ...m.exercises.map(
          (e) =>
            `${e.name}: ${e.sets
              .map((s) => {
                if (s.weightKg != null && s.reps != null)
                  return `${weightText(s.weightKg, p.unit)}×${s.reps}`;
                if (s.reps != null) return `${s.reps}`;
                const distance =
                  s.distanceMeters != null
                    ? distanceText(s.distanceMeters, p.unit)
                    : null;
                const time =
                  s.durationSeconds != null ? clock(s.durationSeconds) : null;
                if (distance && time)
                  return t("train:sessionSummary.share.distanceInTime", {
                    distance,
                    time,
                  });
                return (
                  distance ??
                  time ??
                  t("train:sessionSummary.share.set", { number: s.n })
                );
              })
              .join(", ")}`,
        ),
      );
      break;
  }
  return [...lines, t("train:sessionSummary.share.footer")].join("\n");
}
