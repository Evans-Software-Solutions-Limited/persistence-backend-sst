import { Text, View } from "@tamagui/core";
import { Card, Stat, Bar } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import type { VolumeStats } from "@/domain/models/progress";
import {
  displayLocale,
  fixedNumber,
  kgToLb,
  referenceName,
  volumeInUnit,
  type WeightUnit,
} from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";

/**
 * <VolumeStatsPresenter> — You/Progress training stats (06-progress-goals,
 * STORY-003 AC 3.5; progress.jsx:196–225). 3-up Stat grid (workouts / volume
 * tonnes / adherence) over horizontal volume-by-muscle bars.
 */

export type VolumeStatsProps = {
  stats: VolumeStats;
  /** Display-unit preference for volume figures. Defaults to "kg". */
  weightUnit?: WeightUnit;
  testID?: string;
};

const cap = (s: string) => (s.length ? s[0].toUpperCase() + s.slice(1) : s);

export function VolumeStatsPresenter({
  stats,
  weightUnit = "kg",
  testID = "volume-stats",
}: VolumeStatsProps) {
  const t = useT();
  // The "VOLUME lifted" headline is ALWAYS tonnes for metric (byte-identical
  // to the pre-existing `totalTonnes.toFixed(1)` "t" tile); imperial shows the
  // total converted to pounds.
  const totalParts =
    weightUnit === "lb"
      ? {
          value: Math.round(kgToLb(stats.totalKg)).toLocaleString(
            displayLocale("en-US"),
          ),
          unit: "lb",
        }
      : { value: fixedNumber(stats.totalTonnes, 1), unit: "t" };
  return (
    <Card pad={16} radius={16} testID={testID}>
      <View
        flexDirection="row"
        paddingBottom={12}
        borderBottomWidth={1}
        borderColor="$border"
      >
        <View flex={1}>
          <Stat
            value={stats.workouts}
            size="md"
            label={t("train:you.volume.workouts")}
            sub={t("train:you.volume.thisMonth")}
          />
        </View>
        <View flex={1}>
          <Stat
            value={totalParts.value}
            unit={totalParts.unit}
            size="md"
            label={t("train:you.volume.volume")}
            sub={t("train:you.volume.lifted")}
          />
        </View>
        <View flex={1}>
          <Stat
            value={stats.adherencePct ?? "--"}
            unit={stats.adherencePct != null ? "%" : undefined}
            size="md"
            label={t("train:you.volume.adherence")}
            sub={
              stats.adherencePct != null
                ? t("train:you.volume.ofGym")
                : t("train:you.volume.noGym")
            }
            tone="primary"
          />
        </View>
      </View>

      <View marginTop={14}>
        <View
          flexDirection="row"
          justifyContent="space-between"
          marginBottom={8}
        >
          <Text
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.5}
            color="$text3"
          >
            {t("train:you.volume.byMuscle")}
          </Text>
          <Text fontFamily="$mono" fontSize={11} color="$text3">
            {weightUnit}
          </Text>
        </View>
        {stats.byMuscle.map((m) => (
          <View
            key={m.muscle}
            flexDirection="row"
            alignItems="center"
            gap={10}
            paddingVertical={6}
          >
            <Text width={70} fontSize={12.5} color="$text2">
              {referenceName("muscleGroup", m.muscle, cap(m.muscle))}
            </Text>
            <View flex={1}>
              <Bar pct={m.pct} color={toneHex("primary").base} height={5} />
            </View>
            <Text
              fontFamily="$mono"
              fontSize={11}
              color="$text3"
              width={56}
              textAlign="right"
            >
              {volumeInUnit(m.kg, weightUnit).toLocaleString(
                displayLocale("en-US"),
              )}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
