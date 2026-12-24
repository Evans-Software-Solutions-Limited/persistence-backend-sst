import { Text, View } from "@tamagui/core";
import { MultiRing } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import { useT } from "@/ui/hooks/useT";
import { displayLocale } from "@/shared/utils";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * <TodayHeroPresenter> — Home's three rings (06-progress-goals STORY-001;
 * PER-247, canvas H1): Move, Train and Fuel straight on the page, with no
 * card, glow or stat row, and nothing in the middle. Each legend line reads
 * "6,210 / 8,000 steps 78%". Fuel can be "gated": no fill, "--" and no target.
 */

export type RingDatumVM = {
  current: number;
  target: number;
  pct: number;
  unit: string;
};

export type TodayHeroProps = {
  rings: {
    move: RingDatumVM;
    train: RingDatumVM;
    fuel: RingDatumVM | "gated";
  };
  testID?: string;
};

const RING_SIZE = 112;
const fmt = (n: number) => n.toLocaleString(displayLocale("en-US"));
const percent = (pct: number) =>
  Math.round(Math.min(1, Math.max(0, pct)) * 100);

type LegendLine = {
  label: string;
  color: string;
  value: string;
  goal: string;
  pct: string;
  /** The whole line, as a screen reader says it. */
  spoken: string;
};

function legendLine(
  t: ReturnType<typeof useT>,
  label: string,
  color: string,
  ring: RingDatumVM | null,
): LegendLine {
  const value = ring ? fmt(ring.current) : "--";
  // The server sends the unit in English; only "steps" differs in German.
  const unit =
    ring?.unit === "steps" ? t("train:goals.ring.steps") : ring?.unit;
  const goal = ring ? `/ ${fmt(ring.target)} ${unit}` : "kcal";
  const pct = `${percent(ring?.pct ?? 0)}%`;
  const spoken = `${label} ${value} ${goal}, ${pct}`;
  return { label, color, value, goal, pct, spoken };
}

function LegendRow({ line }: { line: LegendLine }) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={6}
      accessible
      accessibilityLabel={line.spoken}
    >
      <View
        width={8}
        height={8}
        borderRadius={9999}
        style={{ backgroundColor: line.color }}
      />
      <Text
        width={44}
        paddingLeft={2}
        fontFamily="$display"
        fontWeight="600"
        fontSize={10}
        lineHeight={12}
        letterSpacing={1.2}
        color="$text3"
        {...fitWord(line.label)}
      >
        {line.label}
      </Text>
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={17}
        lineHeight={20}
        color="$text"
      >
        {line.value}
      </Text>
      <Text
        flex={1}
        fontFamily="$body"
        fontSize={12}
        lineHeight={16}
        color="$text3"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {line.goal}
      </Text>
      <Text fontFamily="$mono" fontSize={12} lineHeight={16} color="$text3">
        {line.pct}
      </Text>
    </View>
  );
}

export function TodayHeroPresenter({
  rings,
  testID = "today-hero",
}: TodayHeroProps) {
  const t = useT();
  const fuel = rings.fuel === "gated" ? null : rings.fuel;
  const lines = [
    legendLine(
      t,
      t("train:goals.ring.move"),
      toneHex("primary").base,
      rings.move,
    ),
    legendLine(
      t,
      t("train:goals.ring.train"),
      toneHex("ember").base,
      rings.train,
    ),
    legendLine(t, t("train:goals.ring.fuel"), toneHex("gold").base, fuel),
  ];

  return (
    <View flexDirection="row" gap={18} alignItems="center" testID={testID}>
      <MultiRing
        size={RING_SIZE}
        stroke={8}
        glow={false}
        accessibilityLabel={lines.map((line) => line.spoken).join(". ")}
        rings={[rings.move, rings.train, fuel].map((ring, i) => ({
          pct: ring?.pct ?? 0,
          color: lines[i]!.color,
        }))}
      />
      <View flex={1} gap={9}>
        {lines.map((line) => (
          <LegendRow key={line.color} line={line} />
        ))}
      </View>
    </View>
  );
}
