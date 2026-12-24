import { Text, View } from "@tamagui/core";
import { Bar, Btn, Card, Ring, Stat } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import { IconEdit, IconPlus } from "@/ui/components/icons";
import { displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";

/**
 * <MacroHeroPresenter> — Fuel screen hero (nutrition.jsx:46–105). A single gold
 * <Ring> filling with CONSUMED toward target, REMAINING kcal centred (mono), and
 * three macro lines (Protein/Carbs/Fat) as <Bar>s. Consumed·Target stat row +
 * EDIT + Log button at the bottom.
 *
 * Pure: every value is a prop. The container recomputes them from the cached
 * day aggregate after each optimistic write so the ring updates with no round-
 * trip. `celebrate` adds the immediate goal-hit flourish (glow) the moment the
 * day lands in the target band (FRONTEND_BRIEF § Immediate reward) — a hint, not
 * the durable streak (that's the cron's job).
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <MacroHeroPresenter>
 */

const GOLD = toneHex("gold").base;

export type MacroLineVM = {
  label: string;
  value: number;
  target: number;
  /** Concrete fill colour (SVG/Animated can't resolve Tamagui tokens). */
  color: string;
  /** Fill fraction 0..1 (container-computed, clamped). */
  pct: number;
};

export type MacroHeroProps = {
  remainingKcal: number;
  consumedKcal: number;
  targetKcal: number;
  /** Hero-ring fill fraction (consumed/target, clamped). */
  ringPct: number;
  macros: readonly MacroLineVM[];
  /** True when the day is within the goal band — fires the celebration glow. */
  celebrate?: boolean;
  /** True when no target is set yet (prompts the user to the Targets editor). */
  noTarget?: boolean;
  onOpenTargets: () => void;
  onLog: () => void;
  testID?: string;
};

const intl = (n: number) =>
  Math.round(n).toLocaleString(displayLocale("en-US"));

function MacroLine({ label, value, target, color, pct }: MacroLineVM) {
  const t = useT();
  return (
    <View testID={`fuel-macro-${label.toLowerCase()}`}>
      <View
        flexDirection="row"
        alignItems="baseline"
        justifyContent="space-between"
        marginBottom={4}
      >
        <Text
          fontFamily="$display"
          fontSize={10.5}
          fontWeight="600"
          letterSpacing={1.5}
          textTransform="uppercase"
          color="$text3"
        >
          {label}
        </Text>
        <Text
          fontFamily="$mono"
          fontSize={11}
          color="$text2"
          fontVariant={["tabular-nums"]}
        >
          <Text color="$text">{intl(value)}</Text>
          {` / ${t("fuel:unit.grams", { number: intl(target) })}`}
        </Text>
      </View>
      <Bar pct={pct} color={color} height={5} />
    </View>
  );
}

export function MacroHeroPresenter({
  remainingKcal,
  consumedKcal,
  targetKcal,
  ringPct,
  macros,
  celebrate = false,
  noTarget = false,
  onOpenTargets,
  onLog,
  testID = "fuel-macro-hero",
}: MacroHeroProps) {
  const t = useT();
  return (
    <Card
      pad={20}
      radius={20}
      glow={celebrate ? "gold" : undefined}
      testID={testID}
    >
      <View flexDirection="row" alignItems="center" gap={20}>
        <Ring
          pct={ringPct}
          size={120}
          stroke={11}
          color={GOLD}
          glow
          testID="fuel-hero-ring"
          accessibilityLabel={t("fuel:diary.hero.remainingLabel", {
            number: intl(remainingKcal),
          })}
        >
          <Stat
            value={intl(remainingKcal)}
            unit="kcal"
            label={
              celebrate
                ? t("fuel:diary.hero.goalHit")
                : t("fuel:diary.hero.remaining")
            }
            tone="gold"
            size="md"
            align="center"
            testID="fuel-hero-remaining"
          />
        </Ring>

        <View flex={1} gap={10}>
          {macros.map((m) => (
            <MacroLine key={m.label} {...m} />
          ))}
        </View>
      </View>

      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        marginTop={16}
        paddingTop={14}
        borderTopWidth={1}
        borderColor="$border"
      >
        <View>
          <View flexDirection="row" alignItems="center" gap={6}>
            <Text
              fontFamily="$display"
              fontSize={10.5}
              fontWeight="600"
              letterSpacing={1.5}
              textTransform="uppercase"
              color="$text3"
            >
              {t("fuel:diary.hero.consumedTarget")}
            </Text>
            <Btn
              variant="ghost"
              tone="primary"
              size="sm"
              icon={<IconEdit size={10} />}
              onPress={onOpenTargets}
              testID="fuel-hero-edit"
              accessibilityLabel={t("fuel:diary.hero.editTargets")}
            >
              {t("fuel:diary.hero.edit")}
            </Btn>
          </View>
          <View flexDirection="row" alignItems="baseline" gap={4} marginTop={4}>
            <Stat
              value={intl(consumedKcal)}
              unit={noTarget ? "/ — kcal" : `/ ${intl(targetKcal)} kcal`}
              size="md"
              testID="fuel-hero-consumed"
            />
          </View>
        </View>
        <Btn
          variant="filled"
          tone="primary"
          size="sm"
          icon={<IconPlus size={14} strokeWidth={2.5} />}
          onPress={onLog}
          testID="fuel-hero-log"
        >
          {t("fuel:diary.hero.log")}
        </Btn>
      </View>
    </Card>
  );
}
