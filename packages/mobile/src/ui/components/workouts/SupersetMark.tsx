import type { ReactNode } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";

import { IconLayers } from "@/ui/components/icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

/**
 * How a superset is marked on the flat workout screens (PER-261, canvas FW1
 * and FW2): its letter on a line, one line down the left of its exercises,
 * and a closing line. The open workout and the editor share these.
 */
export function SupersetHeader({ label }: { label: string }) {
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <View style={styles.row}>
      <View style={styles.line} />
      <View style={styles.pill}>
        <IconLayers size={10} strokeWidth={2.5} color={color.$ink} />
        <Text style={styles.pillText}>{label}</Text>
      </View>
      <View style={styles.line} />
    </View>
  );
}

/** The line down the side. Stacked with no gap, several read as one. */
export function SupersetSide({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.side, style]} testID={testID}>
      {children}
    </View>
  );
}

export function SupersetClose({ label }: { label?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={styles.line} />
      {label ? <Text style={styles.closeText}>{label}</Text> : null}
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 6,
  },
  line: {
    flex: 1,
    height: 2,
    borderRadius: 2,
    backgroundColor: color.$primaryLine,
    opacity: 0.5,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    backgroundColor: color.$primary,
  },
  pillText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: color.$ink,
  },
  side: {
    borderLeftWidth: 3,
    borderLeftColor: color.$primaryLine,
    paddingLeft: 12,
  },
  closeText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 15,
    color: color.$text3,
  },
}));
