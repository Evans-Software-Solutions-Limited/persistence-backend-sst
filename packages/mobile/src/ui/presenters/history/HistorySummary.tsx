import { Text, View } from "@tamagui/core";
import type { ChangeView } from "@/domain/services/historyChart";
import { TONE_COLOR } from "./HistoryList";

export type HistoryFact = { label: string; value: string };

/**
 * The line above a history chart that says what happened over the range:
 * the headline number, the change ("−2.4 kg in 3 months", "up 12 % on the
 * previous 3 months") and a few facts (Low / High, Today / Best). Pure.
 */
export function HistorySummary(p: {
  eyebrow: string;
  value: string | null;
  unit: string;
  change: ChangeView | null;
  facts: readonly HistoryFact[];
  testID: string;
}) {
  return (
    <View testID={p.testID}>
      <Text fontSize={10.5} fontWeight="600" letterSpacing={1.5} color="$text3">
        {p.eyebrow}
      </Text>
      <View flexDirection="row" alignItems="baseline" gap={5} marginTop={5}>
        <Text fontFamily="$mono" fontSize={30} fontWeight="600" color="$text">
          {p.value ?? "—"}
        </Text>
        {p.value != null ? (
          <Text fontFamily="$mono" fontSize={13} color="$text3">
            {p.unit}
          </Text>
        ) : null}
      </View>
      {p.change ? (
        <Text
          fontSize={13}
          lineHeight={18}
          fontWeight="600"
          color={
            p.change.tone === "neutral" ? "$text2" : TONE_COLOR[p.change.tone]
          }
          testID={`${p.testID}-change`}
        >
          {p.change.text}
        </Text>
      ) : null}
      {p.facts.length ? (
        <View flexDirection="row" gap={18} marginTop={10}>
          {p.facts.map((f) => (
            <View key={f.label} testID={`${p.testID}-fact`}>
              <Text fontSize={10.5} letterSpacing={1} color="$text3">
                {f.label.toUpperCase()}
              </Text>
              <Text fontFamily="$mono" fontSize={13} color="$text2">
                {f.value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
