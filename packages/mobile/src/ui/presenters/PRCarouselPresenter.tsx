import { ScrollView } from "react-native";
import { View } from "@tamagui/core";
import { PRCard } from "@/ui/components/composite";
import {
  isWeightRecordType,
  type PersonalRecord,
  unitForRecordType,
} from "@/domain/models/record";
import { plainNumber, weightInUnit, type WeightUnit } from "@/shared/utils";
import { t } from "@persistence/i18n";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * <PRCarouselPresenter> — Home recent-PRs carousel (06-progress-goals,
 * STORY-002 AC 2.5 / STORY-009; home.jsx:341–372). Horizontal scroll of
 * gold-gradient <PRCard>s.
 */

export type PRCarouselProps = {
  prs: PersonalRecord[];
  /** Display-unit preference for weight-type PR values. Defaults to "kg". */
  weightUnit?: WeightUnit;
  testID?: string;
};

/** Coarse relative date ("today" / "3 days ago" / "2 weeks ago"). */
export function relativeDate(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const days = Math.floor((now - then) / 86400000);
  if (days <= 0) return t("train:records.today");
  if (days === 1) return t("train:records.yesterday");
  if (days < 7) return t("train:records.daysAgo", { number: days });
  const weeks = Math.floor(days / 7);
  return weeks === 1
    ? t("train:records.weekAgo")
    : t("train:records.weeksAgo", { number: weeks });
}

export function PRCarouselPresenter({
  prs,
  weightUnit = "kg",
  testID = "pr-carousel",
}: PRCarouselProps) {
  useLanguage(); // The cards' dates and numbers follow the language.
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      testID={testID}
      contentContainerStyle={{ gap: 10, paddingRight: 16 }}
    >
      {prs.map((pr) => (
        <View key={pr.id}>
          <PRCard
            exerciseName={pr.exerciseName}
            value={plainNumber(
              isWeightRecordType(pr.recordType)
                ? weightInUnit(pr.value, weightUnit)
                : pr.value,
            )}
            unit={
              pr.recordType === "max_reps"
                ? t("train:records.reps")
                : unitForRecordType(pr.recordType, weightUnit)
            }
            date={relativeDate(pr.achievedAt)}
          />
        </View>
      ))}
    </ScrollView>
  );
}
