import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import type { VolumeUnit } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import { WaterTrackerPresenter } from "./WaterTrackerPresenter";

/**
 * <WaterLogSheetPresenter> — a bottom-sheet wrapper around the shared
 * <WaterTrackerPresenter> so the Home quick-log "Water" tile can log water the
 * same way the WeighIn sheet logs body weight. Pure: cups/goal + handlers are
 * props; the container owns the absolute-cups (LWW) mutation.
 *
 * Implements: specs/06-progress-goals/design.md § Home quick-log
 */

export type WaterLogSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Today's amount isn't known yet: nothing to tap until it is. */
  loading?: boolean;
  cups: number;
  goal: number;
  onSetCups: (cups: number) => void;
  /** Preferred display unit (device-QA #5/#7) — "l" (default) shows litres,
   *  "cups" shows the stored count directly. Display only. */
  volumeUnit?: VolumeUnit;
  testID?: string;
};

export function WaterLogSheetPresenter({
  visible,
  onClose,
  loading = false,
  cups,
  goal,
  onSetCups,
  volumeUnit = "l",
  testID = "water-log-sheet",
}: WaterLogSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("fuel:water.sheet.title")}
      eyebrow={t("fuel:water.sheet.eyebrow")}
      accent="primary"
      height="peek"
      testID={testID}
    >
      <View gap={16}>
        <Text fontFamily="$body" fontSize={13} color="$text3">
          {volumeUnit === "cups"
            ? t("fuel:water.sheet.hintCups")
            : t("fuel:water.sheet.hintLitres")}
        </Text>
        {loading ? (
          // As tall as the tracker, so Done doesn't move.
          <View height={124} alignItems="center" justifyContent="center">
            <LoadingSpinner size="lg" testID="water-log-loading" />
          </View>
        ) : (
          <WaterTrackerPresenter
            cups={cups}
            goal={goal}
            onSetCups={onSetCups}
            volumeUnit={volumeUnit}
            testID="water-log-tracker"
          />
        )}
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onClose}
          testID="water-log-done"
        >
          {t("done")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
