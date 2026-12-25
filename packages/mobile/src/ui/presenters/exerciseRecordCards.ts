import { t } from "@persistence/i18n";
import type { PerformanceEstimate } from "@/domain/models/exercisePerformance";
import type { PersonalRecord, RecordType } from "@/domain/models/record";
import { fullDate } from "@/domain/services/historyChart";
import { plainNumber, weightInUnit, type WeightUnit } from "@/shared/utils";
import { recordDisplay } from "./recordDisplay";

/** One card of the exercise page's records. */
export type ExerciseRecordCard = {
  key: string;
  label: string;
  /** What the record means, in one line. */
  meaning: string;
  value: string;
  unit: string;
  date: string;
  /** Worked out, not lifted: never drawn in gold. */
  isEstimate: boolean;
};

/** The order the cards roll in: the plainest records first. */
const ORDER: readonly RecordType[] = [
  "max_weight",
  "max_volume",
  "1rm",
  "3rm",
  "5rm",
  "10rm",
  "max_reps",
  "longest_distance",
  "best_time",
];

const dateOf = (iso: string) => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? "" : fullDate(at);
};

/** The records of one exercise, then the estimated 1 rep max. */
export function exerciseRecordCards(
  records: readonly PersonalRecord[],
  estimate: PerformanceEstimate | null,
  weightUnit: WeightUnit,
): ExerciseRecordCard[] {
  const cards = ORDER.flatMap((type): ExerciseRecordCard[] => {
    const record = records.find((r) => r.recordType === type);
    if (!record) return [];
    return [
      {
        key: type,
        label: t(`train:exercise.records.${type}.label`),
        meaning: t(`train:exercise.records.${type}.meaning`),
        ...recordDisplay(record, weightUnit),
        date: dateOf(record.achievedAt),
        isEstimate: false,
      },
    ];
  });
  if (estimate) {
    const weight = plainNumber(
      Number(weightInUnit(estimate.source.weightKg, weightUnit).toFixed(1)),
    );
    cards.push({
      key: "estimate",
      label: t("train:exercise.records.estimate.label"),
      meaning: t("train:exercise.records.estimate.meaning", {
        weight: `${weight} ${weightUnit}`,
        reps: estimate.source.reps,
      }),
      value: plainNumber(
        Number(weightInUnit(estimate.estimateKg, weightUnit).toFixed(1)),
      ),
      unit: weightUnit,
      date: dateOf(estimate.source.completedAt),
      isEstimate: true,
    });
  }
  return cards;
}
