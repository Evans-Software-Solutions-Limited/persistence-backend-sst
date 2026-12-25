import type { ReactNode } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import { ExerciseReorderHandle } from "@/ui/components/workouts/ExerciseReorderHandle";
import { themedStyles } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

type CompactReorderRowProps = {
  exerciseNames: readonly string[];
  position: number;
  total: number;
  onMove?: (direction: -1 | 1) => void;
  /** From `ReorderableList`: attaches the drag to this row's grip. */
  wrapHandle?: (handle: ReactNode) => ReactNode;
  /** From `ReorderableList`: this row is being dragged, so it floats. */
  lifted?: boolean;
  /** Another row is sliding out from under this one. */
  covering?: boolean;
};

/** 72, or taller when larger text needs it for a superset's three lines. */
export const compactReorderRowHeight = (fontScale: number): number =>
  Math.max(72, Math.ceil(54 * fontScale + 10));

/**
 * One exercise (or one superset) in reorder mode. Every row is the same
 * height, which is what lets `ReorderableList` lay them out without measuring;
 * supersets are capped at two lines for that reason.
 *
 * The grip is the drag handle and also carries the accessible Move up / Move
 * down actions, so VoiceOver users reorder from the same rows.
 *
 * Rows are flat with a line under each (PER-261, canvas FW2e). Only the row
 * under the finger gets a box and a shadow.
 */
export function CompactReorderRow({
  exerciseNames,
  position,
  total,
  onMove,
  wrapHandle = (handle) => handle,
  lifted = false,
  covering = false,
}: CompactReorderRowProps) {
  const styles = useStyles();
  const t = useT();
  const height = compactReorderRowHeight(useWindowDimensions().fontScale);
  const isSuperset = exerciseNames.length > 1;
  const label = isSuperset
    ? t("train:workout.reorder.supersetNames", {
        names: exerciseNames.join(", "),
      })
    : (exerciseNames[0] ?? t("train:workout.exerciseFallback"));

  return (
    <View
      style={[styles.row, { height }, lifted && styles.lifted]}
      testID="compact-reorder-row"
    >
      {covering && !lifted ? (
        <View style={styles.cover} testID="compact-reorder-row-cover" />
      ) : null}
      {isSuperset ? (
        <View
          style={[styles.supersetLine, lifted && styles.supersetLineLifted]}
          testID="compact-reorder-row-superset-line"
        />
      ) : null}
      {wrapHandle(
        <ExerciseReorderHandle
          label={label}
          position={position}
          total={total}
          onMove={onMove}
          draggable
          lifted={lifted}
        />,
      )}

      <View style={styles.content}>
        <Text
          numberOfLines={1}
          style={[styles.eyebrow, isSuperset && styles.eyebrowSuperset]}
        >
          {isSuperset
            ? t("train:workout.reorder.supersetEyebrow", {
                number: exerciseNames.length,
              })
            : t("train:workout.reorder.exerciseEyebrow")}
        </Text>
        <Text
          numberOfLines={isSuperset ? 2 : 1}
          style={styles.exerciseNames}
          testID="compact-reorder-row-names"
        >
          {exerciseNames.join(isSuperset ? " + " : "")}
        </Text>
      </View>

      <Text style={styles.position}>
        {position}/{total}
      </Text>
    </View>
  );
}

const useStyles = themedStyles(({ color, shadowOpacity }) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 4,
    borderBottomWidth: 1,
    borderBottomColor: color.$border2,
  },
  /**
   * Out to the screen's edges, over the other row's box and shadow. Not at
   * rest: it would hide the glow behind every screen.
   */
  cover: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: -16,
    right: -16,
    backgroundColor: color.$bg,
  },
  lifted: {
    marginHorizontal: -6,
    paddingRight: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.$border3,
    borderBottomColor: color.$border3,
    backgroundColor: color.$surface,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: shadowOpacity(0.6),
    shadowRadius: 14,
    elevation: 12,
  },
  // Drawn over the row, so a superset's grip and names stay in line with the
  // others.
  supersetLine: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: color.$primaryLine,
  },
  /** Clear of the lifted row's round corners. */
  supersetLineLifted: {
    top: 12,
    bottom: 12,
    borderRadius: 2,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eyebrow: {
    color: color.$text3,
    fontFamily: "Geist Mono",
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  eyebrowSuperset: { color: color.$primaryText },
  exerciseNames: {
    color: color.$text,
    fontFamily: "Geist",
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 20,
  },
  position: {
    marginLeft: 8,
    color: color.$text3,
    fontFamily: "Geist Mono",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
  },
}));
