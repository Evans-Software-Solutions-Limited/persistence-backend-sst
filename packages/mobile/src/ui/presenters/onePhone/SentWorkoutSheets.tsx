import { useEffect, useState } from "react";
import { Text, View } from "@tamagui/core";
import type { SentWorkout } from "@/domain/ports/onePhone.port";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { SemiCircleSlider } from "@/ui/components/workouts/SemiCircleSlider";
import { IconDumbbell, IconWarning } from "@/ui/components/icons";
import { volumeInUnit, type WeightUnit } from "@/shared/utils/units";
import { usePalette } from "@/ui/theme/ColourMode";
import { useSheetDismiss } from "@/ui/hooks/useSheetDismiss";
import { TogetherBtn } from "../TogetherBtn";
import {
  getDifficultyMessage,
  useDifficultyColours,
} from "../WorkoutRatingPresenter";
import {
  FlatRow,
  GhostBtn,
  IconTile,
  Lead,
  SheetHeading,
  Small,
  SolidBtn,
} from "./onePhoneKit";
import { clock, dayAndTime, personNames } from "./onePhoneCopy";
import { useT } from "@/ui/hooks/useT";
import { displayLocale } from "@/shared/utils/locale";

const PADDING = { top: 4, bottom: 28 };

/** Canvas P7. The slider starts at the effort given, or the shipped screen's 1. */
export function EffortSheet(p: {
  visible: boolean;
  senderName: string | null | undefined;
  /** As rated on the partner's phone. */
  rated: number | null;
  value: number | null;
  onUse(value: number): void;
  onClose(): void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(p.value ?? 1);
  useEffect(() => {
    if (p.visible) setDraft(p.value ?? 1);
  }, [p.visible, p.value]);
  const accent = useDifficultyColours()(draft);
  const dismissed = useSheetDismiss(p.visible, p.onClose);
  return (
    <BottomSheet
      visible={p.visible}
      onClose={dismissed}
      height="content"
      contentPadding={PADDING}
      testID="sent-workout-effort-sheet"
    >
      <View gap={14}>
        <SheetHeading>{t("together:review.effort")}</SheetHeading>
        {p.rated !== null && (
          <Small>
            {t("together:review.effortWas", {
              rating: p.rated,
              name: personNames(p.senderName).first,
            })}
          </Small>
        )}
        <View alignItems="center">
          <SemiCircleSlider
            minValue={1}
            maxValue={10}
            value={draft}
            onValueChange={setDraft}
            width={260}
            activeColor={accent.line}
            renderLabel={(value) => (
              <View flexDirection="row" alignItems="baseline" gap={4}>
                <Text
                  fontFamily="$display"
                  fontWeight="700"
                  fontSize={48}
                  lineHeight={56}
                  style={{ color: accent.text }}
                >
                  {String(value)}
                </Text>
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={20}
                  lineHeight={28}
                  color="$text3"
                >
                  / 10
                </Text>
              </View>
            )}
          />
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={20}
            lineHeight={28}
            marginTop={-20}
            style={{ color: accent.text }}
          >
            {getDifficultyMessage(draft)}
          </Text>
        </View>
        <SolidBtn
          fill={accent.fill}
          rim={accent.edge}
          onPress={() => p.onUse(draft)}
          testID="sent-workout-use-effort"
        >
          {t("together:review.useEffort", { rating: draft })}
        </SolidBtn>
      </View>
    </BottomSheet>
  );
}

/** Canvas P8. */
export function OverlapSheet(p: {
  visible: boolean;
  overlap: SentWorkout["overlap"];
  unit: WeightUnit;
  busy: boolean;
  onSave(): void;
  onDecline(): void;
  onClose(): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const { overlap } = p;
  const name = overlap?.name?.trim() || t("together:workout");
  // "Don't save" swaps this for the next sheet, which its late close must not shut.
  const visible = p.visible && !!overlap;
  const dismissed = useSheetDismiss(visible, p.onClose);
  return (
    <BottomSheet
      visible={visible}
      onClose={dismissed}
      height="content"
      contentPadding={PADDING}
      testID="sent-workout-overlap-sheet"
    >
      {overlap && (
        <View gap={14}>
          <View
            width={44}
            height={44}
            borderRadius={12}
            backgroundColor="$emberDim"
            alignItems="center"
            justifyContent="center"
          >
            <IconWarning
              size={20}
              color={color.$emberText}
              strokeWidth={1.75}
            />
          </View>
          <SheetHeading>{t("together:review.overlap.title")}</SheetHeading>
          <Lead>
            {t("together:review.overlap.body", {
              workout: name,
              start: dayAndTime(overlap.startedAt),
              end: clock(overlap.completedAt),
            })}
          </Lead>
          <FlatRow
            first
            leading={
              <IconTile>
                <IconDumbbell
                  size={20}
                  color={color.$text2}
                  strokeWidth={1.75}
                />
              </IconTile>
            }
            title={name}
            subtitle={t("together:review.overlap.yours", {
              count: overlap.exerciseCount,
              volume: volumeInUnit(overlap.volumeKg, p.unit).toLocaleString(
                displayLocale("en-GB"),
              ),
              unit: p.unit,
            })}
          />
          <View gap={6}>
            <TogetherBtn
              onPress={p.onSave}
              disabled={p.busy}
              testID="sent-workout-save-anyway"
            >
              {t("together:review.saveAnyway")}
            </TogetherBtn>
            <GhostBtn onPress={p.onDecline} disabled={p.busy}>
              {t("together:review.dontSave")}
            </GhostBtn>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

/** Canvas P11. */
export function DeclineSheet(p: {
  visible: boolean;
  senderName: string | null | undefined;
  busy: boolean;
  onDecline(): void;
  onClose(): void;
}) {
  const { color } = usePalette();
  const t = useT();
  const dismissed = useSheetDismiss(p.visible, p.onClose);
  return (
    <BottomSheet
      visible={p.visible}
      onClose={dismissed}
      height="content"
      contentPadding={PADDING}
      testID="sent-workout-decline-sheet"
    >
      <View gap={14}>
        <SheetHeading>{t("together:review.decline.title")}</SheetHeading>
        <Lead>
          {t("together:review.decline.body", {
            name: personNames(p.senderName).first,
          })}
        </Lead>
        <View gap={6}>
          <SolidBtn
            fill={color.$error}
            rim={color.$errorEdge}
            onPress={p.onDecline}
            disabled={p.busy}
            testID="sent-workout-confirm-decline"
          >
            {t("together:review.dontSave")}
          </SolidBtn>
          <GhostBtn onPress={p.onClose} disabled={p.busy}>
            {t("together:review.decline.keep")}
          </GhostBtn>
        </View>
      </View>
    </BottomSheet>
  );
}
