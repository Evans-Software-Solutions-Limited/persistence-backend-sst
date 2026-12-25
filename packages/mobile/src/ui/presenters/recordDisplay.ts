import { t } from "@persistence/i18n";
import {
  isWeightRecordType,
  type PersonalRecord,
  unitForRecordType,
} from "@/domain/models/record";
import {
  fixedNumber,
  plainNumber,
  weightInUnit,
  type WeightUnit,
} from "@/shared/utils";
import {
  activityDistanceFromMeters,
  activityDistanceUnit,
} from "@/shared/utils/activityUnits";

/** Seconds as "4:05", or "1:02:05" from an hour up. */
export function clock(totalSeconds: number): string {
  const total = Math.round(totalSeconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return hours
    ? `${hours}:${two(minutes)}:${two(total % 60)}`
    : `${minutes}:${two(total % 60)}`;
}

/** A record's value and unit on the exercise page. */
export function recordDisplay(
  record: Pick<PersonalRecord, "recordType" | "value">,
  weightUnit: WeightUnit,
): { value: string; unit: string } {
  if (isWeightRecordType(record.recordType)) {
    return {
      value: plainNumber(weightInUnit(record.value, weightUnit)),
      unit: weightUnit,
    };
  }
  if (record.recordType === "longest_distance") {
    const preferred = weightUnit === "lb" ? "imperial" : "metric";
    return {
      value: fixedNumber(
        activityDistanceFromMeters(record.value, preferred),
        2,
      ),
      unit: activityDistanceUnit(preferred),
    };
  }
  if (record.recordType === "best_time") {
    return { value: clock(record.value), unit: "" };
  }
  return {
    value: plainNumber(record.value),
    unit:
      record.recordType === "max_reps"
        ? t("train:records.reps")
        : unitForRecordType(record.recordType),
  };
}
