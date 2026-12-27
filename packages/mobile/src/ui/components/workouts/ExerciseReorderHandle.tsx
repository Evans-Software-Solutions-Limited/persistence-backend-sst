import { useCallback } from "react";
import { AccessibilityInfo, View } from "react-native";
import * as Haptics from "expo-haptics";
import { IconGrip } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

export type ExerciseReorderHandleProps = {
  label: string;
  position: number;
  total: number;
  onMove?: (direction: -1 | 1) => void;
  /**
   * True when this grip is a drag handle, i.e. it sits in a reorder-mode row
   * inside `ReorderableList`, which attaches the drag to it. It only changes
   * what the hint says.
   */
  draggable?: boolean;
  /** True while this row is being dragged. */
  lifted?: boolean;
};

/** The grip: what it looks like, what it says, and its Move actions. */
export function ExerciseReorderHandle({
  label,
  position,
  total,
  onMove,
  draggable = false,
  lifted = false,
}: ExerciseReorderHandleProps) {
  const t = useT();
  const { color } = usePalette();
  const move = useCallback(
    (direction: -1 | 1) => {
      const next = position + direction;
      if (!onMove || next < 1 || next > total) return;
      onMove(direction);
      void Haptics.selectionAsync();
      void AccessibilityInfo.announceForAccessibility(
        t("train:workout.reorder.moved", { label, position: next, total }),
      );
    },
    [label, onMove, position, total, t],
  );

  // A one-item list has nothing to move: both action filters below collapse to
  // empty, so advertising the actions in the hint promised VoiceOver users two
  // gestures that do nothing. Treat "can move" as the actions actually
  // existing, not merely as `onMove` being wired.
  const canMove = onMove != null && total > 1;

  // Nothing this grip can do: no drag, and no Move actions. Rendering it
  // anyway gave sighted users a drag affordance that does not drag and
  // VoiceOver an `adjustable` control whose adjust swipes are silent no-ops.
  if (!canMove && !draggable) return null;

  return (
    <View
      accessible
      testID={`reorder-${position}`}
      accessibilityRole="adjustable"
      accessibilityLabel={t("train:workout.reorder.handle", {
        label,
        position,
        total,
      })}
      accessibilityHint={
        draggable
          ? canMove
            ? t("train:workout.reorder.hintDragOrActions")
            : t("train:workout.reorder.hintDrag")
          : canMove
            ? t("train:workout.reorder.hintActions")
            : undefined
      }
      accessibilityActions={[
        ...(canMove && position > 1
          ? [
              {
                name: "decrement" as const,
                label: t("train:workout.reorder.moveUp"),
              },
            ]
          : []),
        ...(canMove && position < total
          ? [
              {
                name: "increment" as const,
                label: t("train:workout.reorder.moveDown"),
              },
            ]
          : []),
      ]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "decrement") move(-1);
        if (event.nativeEvent.actionName === "increment") move(1);
      }}
      style={{
        minWidth: 44,
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <IconGrip size={20} color={lifted ? color.$primaryLine : color.$text3} />
    </View>
  );
}
