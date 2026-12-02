import { useEffect } from "react";
import { Text, View } from "@tamagui/core";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import { IconSparkles } from "@/ui/components/icons";
import type { MealSlot } from "@/domain/models/nutrition";
import {
  AiDraftConfirmPresenter,
  type AiDraftItem,
} from "./AiDraftConfirmPresenter";

/**
 * <SnapAISheetPresenter> — M9.5 Tier B AI photo recognition sheet
 * (fuel-sheets.jsx SnapSheet). State machine: recognizing → confirm →
 * added, plus an `error` state for 422/503 failures and a `permission` state
 * when camera access was refused. PER-165 (Brad, 2 Dec): the capture stage
 * (camera frame, shutter, library button, framing hint) is gone — the camera
 * or library opens from the entry point's one tap, before this sheet. Pure:
 * all state/handlers are props; the container owns the AI call and the
 * per-item log commands. The confirm/added
 * stages delegate to the shared <AiDraftConfirmPresenter> — the same UI the
 * Quick-add free-text ("Or describe it…") flow uses.
 *
 * Implements: specs/13-nutrition-tracking/design.md § Revised 2026-07-03
 *             › Mobile flow (SnapAISheet)
 *             specs/13-nutrition-tracking/tasks.md T-13.11.1
 */

export type SnapStage =
  | "permission"
  | "recognizing"
  | "confirm"
  | "added"
  | "error";

/** A draft item in the confirm stage — the AI item + its keep/edit UI state. */
export type SnapDraftItem = AiDraftItem;

export type SnapAISheetProps = {
  visible: boolean;
  onClose: () => void;
  stage: SnapStage;
  /** True when the device is offline — the permission stage shows the
   * offline copy instead of its camera buttons. */
  offline: boolean;
  /** Permission stage: ask for camera access again, then open the camera. */
  onRequestPermission: () => void;
  /** Permission stage: open the photo library instead. */
  onPickFromLibrary: () => void;
  /** Draft items for the confirm/added stages. */
  items: readonly SnapDraftItem[];
  onToggleItem: (index: number) => void;
  onEditGrams: (index: number, grams: number) => void;
  /** Sum of kept (on: true) items' kcal — container-computed. */
  totalKcal: number;
  slot: MealSlot;
  onSlotChange: (slot: MealSlot) => void;
  onConfirm: () => void;
  /** True while the confirm is in flight — disables the Add button. */
  confirming?: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onChooseAnother: () => void;
  testID?: string;
};

function RecognizingOverlay() {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [pulse]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: 0.3 + pulse.value * 0.7,
    transform: [{ scale: 0.8 + pulse.value * 0.2 }],
  }));

  return (
    <View
      position="absolute"
      inset={0}
      backgroundColor="rgba(0,0,0,0.4)"
      alignItems="center"
      justifyContent="center"
      gap={10}
      testID="snap-recognizing"
    >
      <View flexDirection="row" alignItems="center" gap={6}>
        <IconSparkles size={18} color={toneHex("gold").base} />
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={14}
          color="$gold"
        >
          Recognizing…
        </Text>
      </View>
      <View flexDirection="row" gap={4}>
        {[0, 1, 2].map((i) => (
          <Animated.View
            key={i}
            style={[
              {
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: toneHex("gold").base,
              },
              dotStyle,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function PermissionStage({
  offline,
  onRequestPermission,
  onPickFromLibrary,
}: Pick<
  SnapAISheetProps,
  "offline" | "onRequestPermission" | "onPickFromLibrary"
>) {
  if (offline) {
    return (
      <View gap={16} testID="snap-offline">
        <Text fontFamily="$body" fontSize={14} color="$text2">
          Snap needs a connection — try Quick Add instead.
        </Text>
      </View>
    );
  }

  return (
    <View gap={16} testID="snap-permission">
      <Text fontFamily="$body" fontSize={14} color="$text2">
        Persistence needs camera access to snap a photo of your meal.
      </Text>
      <Btn
        variant="filled"
        tone="gold"
        size="lg"
        full
        onPress={onRequestPermission}
        testID="snap-grant"
      >
        Enable camera
      </Btn>
      <Btn
        variant="outline"
        tone="gold"
        size="md"
        full
        onPress={onPickFromLibrary}
        testID="snap-pick-library-no-permission"
      >
        Choose from library instead
      </Btn>
    </View>
  );
}

export function SnapAISheetPresenter(props: SnapAISheetProps) {
  const {
    visible,
    onClose,
    stage,
    offline,
    onRequestPermission,
    onPickFromLibrary,
    items,
    onToggleItem,
    onEditGrams,
    totalKcal,
    slot,
    onSlotChange,
    onConfirm,
    confirming,
    errorMessage,
    onRetry,
    onChooseAnother,
    testID = "snap-sheet",
  } = props;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="AI photo recognition"
      eyebrow="SNAP · AI"
      accent="gold"
      height={86}
      testID={testID}
    >
      {stage === "permission" ? (
        <PermissionStage
          offline={offline}
          onRequestPermission={onRequestPermission}
          onPickFromLibrary={onPickFromLibrary}
        />
      ) : stage === "recognizing" ? (
        <View gap={14}>
          <View
            borderRadius={16}
            overflow="hidden"
            backgroundColor="$bg"
            borderColor="$border2"
            borderWidth={1}
            style={{ aspectRatio: 4 / 3, position: "relative" }}
          >
            <RecognizingOverlay />
          </View>
        </View>
      ) : stage === "confirm" || stage === "added" ? (
        <AiDraftConfirmPresenter
          items={items}
          onToggleItem={onToggleItem}
          onEditGrams={onEditGrams}
          totalKcal={totalKcal}
          slot={slot}
          onSlotChange={onSlotChange}
          onConfirm={onConfirm}
          added={stage === "added"}
          confirming={confirming}
          testID="snap-confirm"
        />
      ) : (
        <View gap={16} testID="snap-error">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            {errorMessage ??
              "Couldn't read this photo — try Quick Add instead."}
          </Text>
          <Btn
            variant="filled"
            tone="gold"
            size="lg"
            full
            onPress={onRetry}
            testID="snap-error-retry"
          >
            Retry
          </Btn>
          <Btn
            variant="outline"
            tone="gold"
            size="md"
            full
            onPress={onChooseAnother}
            testID="snap-error-choose-another"
          >
            Choose another photo
          </Btn>
        </View>
      )}
    </BottomSheet>
  );
}
