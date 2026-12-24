import { Text, View } from "@tamagui/core";
import { MultiRing } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import { useT } from "@/ui/hooks/useT";
import { displayLocale } from "@/shared/utils";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * <TodayHeroPresenter> — Home's three rings (06-progress-goals STORY-001;
 * PER-247, canvas H1): Move, Train and Fuel straight on the page, with no
 * card, glow or stat row. The centre is the average of the rings that are
 * on, labelled "OF GOALS". Each legend line reads "6,210 / 8,000 steps 78%".
 * Fuel can be "gated": no fill, "--" and no target.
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

function LegendRow(p: {
  label: string;
  color: string;
  ring: RingDatumVM | null;
}) {
  const t = useT();
  const value = p.ring ? fmt(p.ring.current) : "--";
  // The server sends the unit in English; only "steps" differs in German.
  const unit =
    p.ring?.unit === "steps" ? t("train:goals.ring.steps") : p.ring?.unit;
  const goal = p.ring ? `/ ${fmt(p.ring.target)} ${unit}` : "kcal";
  const pct = `${percent(p.ring?.pct ?? 0)}%`;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={6}
      accessible
      accessibilityLabel={`${p.label} ${value} ${goal}, ${pct}`}
    >
      <View
        width={8}
        height={8}
        borderRadius={9999}
        style={{ backgroundColor: p.color }}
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
        {...fitWord(p.label)}
      >
        {p.label}
      </Text>
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={17}
        lineHeight={20}
        color="$text"
      >
        {value}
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
        {goal}
      </Text>
      <Text fontFamily="$mono" fontSize={12} lineHeight={16} color="$text3">
        {pct}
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
  // Worked out here rather than read from the server's `rings.todayPct`, so
  // the centre follows the HealthKit overlay. Fuel counts only once it's on.
  const on = [rings.move.pct, rings.train.pct, ...(fuel ? [fuel.pct] : [])];
  const today = Math.round((on.reduce((a, b) => a + b, 0) / on.length) * 100);

  return (
    <View flexDirection="row" gap={18} alignItems="center" testID={testID}>
      <MultiRing
        size={RING_SIZE}
        stroke={8}
        glow={false}
        accessibilityLabel={t("train:goals.ring.label", { percent: today })}
        rings={[
          { pct: rings.move.pct, color: toneHex("primary").base },
          { pct: rings.train.pct, color: toneHex("ember").base },
          { pct: fuel?.pct ?? 0, color: toneHex("gold").base },
        ]}
      >
        <View alignItems="center" justifyContent="center">
          <Text
            fontFamily="$mono"
            fontWeight="700"
            fontSize={22}
            lineHeight={24}
            letterSpacing={-1}
            color="$text"
          >
            {today}
            <Text fontFamily="$mono" fontSize={11} color="$text3">
              %
            </Text>
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={8.5}
            lineHeight={11}
            letterSpacing={0.2}
            color="$text3"
          >
            {t("train:goals.ring.ofGoals")}
          </Text>
        </View>
      </MultiRing>
      <View flex={1} gap={9}>
        <LegendRow
          label={t("train:goals.ring.move")}
          color={toneHex("primary").base}
          ring={rings.move}
        />
        <LegendRow
          label={t("train:goals.ring.train")}
          color={toneHex("ember").base}
          ring={rings.train}
        />
        <LegendRow
          label={t("train:goals.ring.fuel")}
          color={toneHex("gold").base}
          ring={fuel}
        />
      </View>
    </View>
  );
}
