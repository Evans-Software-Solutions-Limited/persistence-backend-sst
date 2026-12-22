import { useEffect, useState } from "react";
import { Text, View } from "@tamagui/core";
import type { SentWorkout } from "@/domain/ports/onePhone.port";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { SemiCircleSlider } from "@/ui/components/workouts/SemiCircleSlider";
import { IconDumbbell, IconWarning } from "@/ui/components/icons";
import { volumeInUnit, type WeightUnit } from "@/shared/utils/units";
import { color } from "@/ui/theme/tokens";
import { useSheetDismiss } from "@/ui/hooks/useSheetDismiss";
import { TogetherBtn } from "../TogetherBtn";
import {
  getDifficultyColor,
  getDifficultyMessage,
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
  const [draft, setDraft] = useState(p.value ?? 1);
  useEffect(() => {
    if (p.visible) setDraft(p.value ?? 1);
  }, [p.visible, p.value]);
  const hex = getDifficultyColor(draft);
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
        <SheetHeading>Your effort</SheetHeading>
        {p.rated !== null && (
          <Small>{`You rated ${p.rated} on ${personNames(p.senderName).first}’s phone. Change it if it felt different.`}</Small>
        )}
        <View alignItems="center">
          <SemiCircleSlider
            minValue={1}
            maxValue={10}
            value={draft}
            onValueChange={setDraft}
            width={260}
            activeColor={hex}
            renderLabel={(value) => (
              <View flexDirection="row" alignItems="baseline" gap={4}>
                <Text
                  fontFamily="$display"
                  fontWeight="700"
                  fontSize={48}
                  lineHeight={56}
                  style={{ color: hex }}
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
            style={{ color: hex }}
          >
            {getDifficultyMessage(draft)}
          </Text>
        </View>
        <SolidBtn
          hex={hex}
          onPress={() => p.onUse(draft)}
          testID="sent-workout-use-effort"
        >
          {`Use ${draft}`}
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
  const { overlap } = p;
  const name = overlap?.name?.trim() || "Workout";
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
            <IconWarning size={20} color={color.$ember} strokeWidth={1.75} />
          </View>
          <SheetHeading>You already logged a workout then</SheetHeading>
          <Lead>
            {`${name} on your own phone, ${dayAndTime(overlap.startedAt)}–${clock(overlap.completedAt)}, overlaps this one. Saving both may count the same training twice.`}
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
            subtitle={`Your workout · ${overlap.exerciseCount} ${overlap.exerciseCount === 1 ? "exercise" : "exercises"} · ${volumeInUnit(overlap.volumeKg, p.unit).toLocaleString("en-GB")} ${p.unit}`}
          />
          <View gap={6}>
            <TogetherBtn
              onPress={p.onSave}
              disabled={p.busy}
              testID="sent-workout-save-anyway"
            >
              Save anyway
            </TogetherBtn>
            <GhostBtn onPress={p.onDecline} disabled={p.busy}>
              Don’t save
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
        <SheetHeading>Don’t save this workout?</SheetHeading>
        <Lead>
          {`It’s removed from your list and never added to your history. ${personNames(p.senderName).first} sees that you didn’t save it.`}
        </Lead>
        <View gap={6}>
          <SolidBtn
            hex={color.$error}
            onPress={p.onDecline}
            disabled={p.busy}
            testID="sent-workout-confirm-decline"
          >
            Don’t save
          </SolidBtn>
          <GhostBtn onPress={p.onClose} disabled={p.busy}>
            Keep it
          </GhostBtn>
        </View>
      </View>
    </BottomSheet>
  );
}
