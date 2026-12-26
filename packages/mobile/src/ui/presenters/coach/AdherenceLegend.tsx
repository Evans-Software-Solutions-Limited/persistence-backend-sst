import { Text, View } from "@tamagui/core";
import { Card } from "@/ui/components/foundation";
import { IconBtn } from "@/ui/components/foundation/IconBtn";
import { toneTokens, type Tone } from "@/ui/components/foundation/tones";
import { IconX } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";
import { darkColours } from "@/ui/theme/colours";

/**
 * <AdherenceLegend> — the "HOW ADHERENCE IS SCORED" explainer card.
 * Ports the prototype's `AdherenceLegend` + `LegendRange`
 * (design-source/screens/coach.jsx:474-504) 1:1 — trainer-accent left border,
 * the composite-metric blurb, and the four labelled ranges.
 */

const RANGES: {
  id: "stellar" | "strong" | "wobbling" | "atRisk";
  range: string;
  tone: Tone;
}[] = [
  { id: "stellar", range: "95+", tone: "gold" },
  { id: "strong", range: "85-94", tone: "success" },
  { id: "wobbling", range: "65-84", tone: "gold" },
  { id: "atRisk", range: "<65", tone: "ember" },
];

function LegendRange({
  label,
  range,
  tone,
}: {
  label: string;
  range: string;
  tone: Tone;
}) {
  const t = toneTokens(tone);
  return (
    <View
      flex={1}
      padding={8}
      borderRadius={8}
      backgroundColor={t.dim}
      borderColor={t.dim}
      borderWidth={1}
    >
      <Text
        fontFamily="$display"
        fontSize={10}
        fontWeight="700"
        letterSpacing={0.6}
        textTransform="uppercase"
        color={t.base}
        {...fitWord(label)}
      >
        {label}
      </Text>
      <Text fontFamily="$mono" fontSize={10.5} color="$text2">
        {`${range}%`}
      </Text>
    </View>
  );
}

export type AdherenceLegendProps = {
  onClose: () => void;
  testID?: string;
};

export function AdherenceLegend({ onClose, testID }: AdherenceLegendProps) {
  const t = useT();
  return (
    <Card
      pad={14}
      radius={12}
      testID={testID}
      style={{
        borderLeftWidth: 3,
        borderLeftColor: darkColours.$accentTrainer,
      }}
    >
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        marginBottom={8}
      >
        <Text
          fontFamily="$display"
          fontSize={10.5}
          fontWeight="600"
          letterSpacing={1.7}
          textTransform="uppercase"
          color="$accentTrainer"
        >
          {t("coach:legend.title")}
        </Text>
        <IconBtn
          icon={<IconX size={12} />}
          size={22}
          tone="ghost"
          onPress={onClose}
          accessibilityLabel={t("coach:legend.hide")}
          testID={testID ? `${testID}-close` : undefined}
        />
      </View>
      <Text
        fontFamily="$body"
        fontSize={12}
        lineHeight={18}
        color="$text2"
        marginBottom={10}
      >
        {t("coach:legend.body")}
      </Text>
      <View flexDirection="row" gap={8}>
        {RANGES.map((r) => (
          <LegendRange
            key={r.id}
            label={t(`coach:legend.${r.id}`)}
            range={r.range}
            tone={r.tone}
          />
        ))}
      </View>
    </Card>
  );
}
