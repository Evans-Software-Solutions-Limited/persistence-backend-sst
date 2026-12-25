import { Text, View } from "@tamagui/core";
import { useEffect, useRef, useState } from "react";
import { type TextInputInstance } from "react-native";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { useT } from "@/ui/hooks/useT";
import { plainNumber } from "@/shared/utils/locale";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { focusNextInput } from "@/ui/components/foundation/KeyboardToolbar";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

/**
 * <RepRange> — the workout creator/editor's per-exercise rep range: a
 * centred "REP RANGE" eyebrow above two separate min/max numeric fields
 * (`[min] – [max]`) inside a `$surface3` box. Ports ~/Downloads/handoff/
 * design-source/screens/workout-creator.jsx `RepRange`.
 *
 * Each field keeps its own text buffer (synced from the `min`/`max` prop
 * whenever it changes) so it can go momentarily empty without snapping back
 * to "0" — see `Stepper` for the full rationale. `onMinBlur`/`onMaxBlur` are
 * additions beyond the visual spec's literal prop list, needed to preserve
 * `ExerciseConfigCard`'s commit-on-blur behaviour.
 */

export type RepRangeProps = {
  min: number;
  max: number;
  onMin: (text: string) => void;
  onMax: (text: string) => void;
  onMinBlur?: (text: string) => void;
  onMaxBlur?: (text: string) => void;
  minTestID?: string;
  maxTestID?: string;
  /**
   * The eyebrow above the fields. Default "Rep range"; `null` hides it (the
   * set editor's per-set rows, where the row already says "Set 1").
   */
  label?: string | null;
  /** Screen-reader names for the fields (default "Min reps" / "Max reps"). */
  minAccessibilityLabel?: string;
  maxAccessibilityLabel?: string;
};

export function RepRange({
  min,
  max,
  onMin,
  onMax,
  onMinBlur,
  onMaxBlur,
  minTestID,
  maxTestID,
  label: labelProp,
  minAccessibilityLabel: minLabelProp,
  maxAccessibilityLabel: maxLabelProp,
}: RepRangeProps) {
  const t = useT();
  const { pick } = usePalette();
  const styles = useStyles();
  const label =
    labelProp === undefined ? t("train:session.repRange.label") : labelProp;
  const minAccessibilityLabel = minLabelProp ?? t("train:session.repRange.min");
  const maxAccessibilityLabel = maxLabelProp ?? t("train:session.repRange.max");
  const maxInputRef = useRef<TextInputInstance | null>(null);
  const [minBuffer, setMinBuffer] = useState(plainNumber(min));
  const [maxBuffer, setMaxBuffer] = useState(plainNumber(max));

  /**
   * Commit both buffers on unmount as well as on blur — `onBlur` only arrives
   * after a native round trip, so anything that unmounts a focused input drops
   * what was typed. The editor's reorder collapse did exactly that.
   */
  const buffersRef = useRef({ min: minBuffer, max: maxBuffer });
  buffersRef.current = { min: minBuffer, max: maxBuffer };
  const commitRef = useRef({ onMinBlur, onMaxBlur });
  commitRef.current = { onMinBlur, onMaxBlur };
  useEffect(
    () => () => {
      commitRef.current.onMinBlur?.(buffersRef.current.min);
      commitRef.current.onMaxBlur?.(buffersRef.current.max);
    },
    [],
  );
  useEffect(() => setMinBuffer(plainNumber(min)), [min]);
  useEffect(() => setMaxBuffer(plainNumber(max)), [max]);
  useRewriteNumbers((again) => {
    setMinBuffer(again);
    setMaxBuffer(again);
  });

  return (
    <View flex={1.4}>
      {label === null ? null : (
        <Text
          fontFamily="$display"
          fontSize={8.5}
          fontWeight="600"
          letterSpacing={1.7}
          textTransform="uppercase"
          color="$text3"
          textAlign="center"
          marginBottom={5}
        >
          {label}
        </Text>
      )}
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={4}
        backgroundColor="$surface3"
        borderColor="$border"
        borderWidth={1}
        borderRadius={10}
        paddingVertical={5}
        paddingHorizontal={8}
      >
        <TextInput
          value={minBuffer}
          onChangeText={(text) => {
            setMinBuffer(text);
            onMin(text);
          }}
          onBlur={() => onMinBlur?.(minBuffer)}
          inputMode="numeric"
          // Next: min → max → the next set's min. Leaving a field commits it
          // through `onBlur`; `blurOnSubmit={false}` keeps the keyboard up.
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={() => maxInputRef.current?.focus()}
          selectTextOnFocus
          testID={minTestID}
          accessibilityLabel={minAccessibilityLabel}
          style={styles.input}
        />
        <Text fontFamily="$mono" fontSize={13} color={pick("$text4", "$text3")}>
          –
        </Text>
        <TextInput
          value={maxBuffer}
          onChangeText={(text) => {
            setMaxBuffer(text);
            onMax(text);
          }}
          ref={maxInputRef}
          onBlur={() => onMaxBlur?.(maxBuffer)}
          inputMode="numeric"
          returnKeyType="next"
          blurOnSubmit={false}
          onSubmitEditing={focusNextInput}
          selectTextOnFocus
          testID={maxTestID}
          accessibilityLabel={maxAccessibilityLabel}
          style={styles.input}
        />
      </View>
    </View>
  );
}

const useStyles = themedStyles(({ color }) => ({
  input: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "transparent",
    textAlign: "center",
    color: color.$text,
    fontFamily: "Geist Mono",
    fontSize: 14,
    fontWeight: "600",
    padding: 0,
  },
}));
