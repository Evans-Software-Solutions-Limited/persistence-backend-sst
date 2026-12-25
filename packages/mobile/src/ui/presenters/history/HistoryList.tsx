import { Text, View } from "@tamagui/core";
import { usePalette } from "@/ui/theme/ColourMode";
import type { ChangeView, Tone } from "@/domain/services/historyChart";

export type HistoryRowView = {
  key: string;
  date: string;
  /** Small line under the date (source), or null. */
  sub?: string | null;
  /** "78.4 kg", "8,240 steps". */
  value: string;
  /** Change against the previous entry, or null. */
  change?: ChangeView | null;
};

export type HistorySectionView = {
  key: string;
  /** "December 2026", or null for an untitled run (1M). */
  title: string | null;
  rows: HistoryRowView[];
};

export const TONE_COLOR: Record<Tone, string> = {
  good: "$successText",
  bad: "$emberText",
  neutral: "$text3",
};

/**
 * The history entries as a plain grouped list (no cards): a month header
 * per section, then hairline-separated rows, date left, mono value right
 * with a small change against the previous entry. Pure.
 */
export function HistoryList(p: {
  sections: readonly HistorySectionView[];
  testID: string;
  rowTestID: (row: HistoryRowView) => string;
}) {
  const hairline = usePalette().line(0.07);
  return (
    <View testID={p.testID}>
      {p.sections.map((section) => (
        <View key={section.key} testID={`${p.testID}-section`}>
          {section.title ? (
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={12}
              lineHeight={16}
              letterSpacing={2}
              textTransform="uppercase"
              color="$text3"
              marginTop={18}
              paddingBottom={8}
              borderBottomWidth={1}
              borderColor={hairline}
              accessibilityRole="header"
            >
              {section.title}
            </Text>
          ) : null}
          {section.rows.map((row) => (
            <View
              key={row.key}
              testID={p.rowTestID(row)}
              flexDirection="row"
              alignItems="center"
              justifyContent="space-between"
              gap={12}
              paddingVertical={12}
              borderBottomWidth={1}
              borderColor={hairline}
            >
              <View flex={1}>
                <Text fontSize={14} lineHeight={19} color="$text2">
                  {row.date}
                </Text>
                {row.sub ? (
                  <Text
                    fontSize={11}
                    lineHeight={14}
                    color="$text3"
                    marginTop={1}
                  >
                    {row.sub}
                  </Text>
                ) : null}
              </View>
              <View alignItems="flex-end">
                <Text
                  fontFamily="$mono"
                  fontSize={15}
                  lineHeight={20}
                  fontWeight="600"
                  color="$text"
                >
                  {row.value}
                </Text>
                {row.change ? (
                  <Text
                    fontFamily="$mono"
                    fontSize={11}
                    lineHeight={14}
                    color={TONE_COLOR[row.change.tone]}
                  >
                    {row.change.text}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
