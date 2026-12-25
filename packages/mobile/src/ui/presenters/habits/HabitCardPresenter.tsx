import { Text, View } from "@tamagui/core";
import type { ComponentType } from "react";
import { Pressable } from "react-native";

import { Card, Pill } from "@/ui/components/foundation";
import { CoachAttribution } from "@/ui/components/composite";
import { toneTokens, useToneColours } from "@/ui/components/foundation/tones";
import {
  IconChevronR,
  IconDroplet,
  IconDumbbell,
  IconFlame,
  IconMoon,
  IconSteps,
} from "@/ui/components/icons";
import {
  formatTarget,
  HABIT_CATEGORY_META,
  type HabitCategory,
  type HabitConfig,
} from "@/domain/models/habit-config";
import { LITRES_PER_CUP, litresToCups, type VolumeUnit } from "@/shared/utils";
import { Row, Stepper, Switch, WeekFreq } from "./HabitControls";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <HabitCardPresenter> — one habit's card on the setup screen (18-habit-setup,
 * Phase 18.7 — T-18.7.7). Pure port of the prototype `HabitCard`
 * (~/Downloads/habit_design/habit-setup.jsx): header (icon tile + name +
 * NUTRITION pill for Calories + sub + Switch), then, when enabled, inline
 * control Rows — target Stepper (or a gold deep-link button for the read-only
 * Calories goal), a WeekFreq days/week row (daily habits), and a leniency
 * Stepper (Calories). Disabled collapses to the header.
 *
 * States beyond the prototype (all spec-required, design.md § 9):
 *  - coach-assigned → a <CoachAttribution> badge with the coach's name (Phase
 *    11); while the relationship is active the habit is also locked (controls
 *    disabled) for the ATHLETE viewing their own habits. Attribution persists
 *    as history after the relationship ends;
 *  - pending → a "Starts Monday" tag on the changed control's row.
 *
 * Lock is coach-aware (QA-6 fix): `config.locked` means "coach-assigned +
 * relationship active" from the backend's point of view, without regard to
 * WHO is looking. The assigning coach editing their own client must still be
 * able to change the habit they just assigned (the write-side already allows
 * this — only a DIFFERENT coach's habit 403s) — only the athlete's self-view
 * should render it locked. Hence `locked = config.locked && !isCoach`.
 *
 * WATER is the only habit category with a unit ambiguity (device-QA #5/#7,
 * 2026-07-22): `targetValue` is always CANONICAL LITRES (`habit_configs`,
 * unit "l" — unchanged, no schema/migration). `volumeUnit` controls DISPLAY
 * only — "l" (default) renders/steps in litres exactly as before; "cups"
 * (imperial) renders the target as cups and steps by a full cup (0.25 L) per
 * tap instead of the raw 0.1 L grain, so the displayed cup count moves by a
 * whole cup each press. Every write still converts back to litres before
 * calling `onTargetChange` — the wire/storage contract never changes. Other
 * categories ignore `volumeUnit` entirely.
 */

const ICON_FOR: Record<
  HabitCategory,
  ComponentType<{ size?: number; color?: string }>
> = {
  water: IconDroplet,
  gym: IconDumbbell,
  steps: IconSteps,
  sleep: IconMoon,
  calories: IconFlame,
};

export type HabitCardProps = {
  config: HabitConfig;
  /** Toggle the habit on/off. */
  onToggle: (next: boolean) => void;
  /** Commit a new target value (already clamped to bounds). */
  onTargetChange: (next: number) => void;
  /** Commit a new days/week (daily habits). */
  onFreqChange: (next: number) => void;
  /** Commit a new leniency % (Calories). */
  onLeniencyChange: (next: number) => void;
  /** Calories deep-link → Fuel Targets editor. */
  onAdjustNutrition: () => void;
  /** The viewer is the assigning coach editing a client's habits — a
   *  coach-locked habit (`config.locked`) is never locked out for them, only
   *  for the athlete's own self-view. */
  isCoach?: boolean;
  /** Display unit for the WATER category's target only (device-QA #5/#7) —
   *  "l" (default) is unchanged; "cups" shows/steps the target in cups while
   *  `onTargetChange` still receives litres. Ignored by every other
   *  category. */
  volumeUnit?: VolumeUnit;
  testID?: string;
};

/** Round to 2dp to avoid FP drift when stepping fractional targets (0.1 l). */
function clampStep(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number(value.toFixed(2))));
}

export function HabitCardPresenter({
  config,
  onToggle,
  onTargetChange,
  onFreqChange,
  onLeniencyChange,
  onAdjustNutrition,
  isCoach = false,
  volumeUnit = "l",
  testID,
}: HabitCardProps) {
  const t = useT();
  const meta = HABIT_CATEGORY_META[config.category];
  const tone = meta.tone;
  const colors = toneTokens(tone);
  const tones = useToneColours();
  const { color, pick } = usePalette();
  const on = config.enabled;
  // Coach-aware lock (QA-6): the assigning coach can always edit; only the
  // athlete's self-view is locked out of a coach-assigned habit.
  const locked = config.locked && !isCoach;
  const Glyph = ICON_FOR[config.category];

  // Display value: while a pending edit is queued, the UI shows the NEW value
  // with a "Starts Monday" tag (the live value still scores this week).
  const pendingTarget = config.pending?.targetValue;
  const displayTarget = pendingTarget ?? config.targetValue;
  const pendingDays = config.pending?.daysPerWeek;
  const displayDays =
    (pendingDays === undefined ? config.daysPerWeek : pendingDays) ??
    meta.freq?.default ??
    0;
  const pendingTol = config.pending?.tolerancePct;
  const displayTol =
    (pendingTol === undefined ? config.tolerancePct : pendingTol) ??
    meta.leniency?.default ??
    0;

  const startsMonday = (field: "target" | "days" | "tol"): boolean => {
    if (!config.pending) return false;
    if (field === "target") return pendingTarget !== undefined;
    if (field === "days") return pendingDays !== undefined;
    return pendingTol !== undefined;
  };

  // Water + imperial: step by a full cup (0.25 L) instead of the raw 0.1 L
  // grain, so the cups DISPLAY moves by exactly 1 whole cup per tap. Every
  // other category/unit combination keeps the metadata-defined step
  // unchanged. `displayTarget` (and what's sent to `onTargetChange`) stays
  // canonical litres either way — only the step SIZE changes.
  const isWaterCups = config.category === "water" && volumeUnit === "cups";
  const targetStep = isWaterCups ? LITRES_PER_CUP : meta.target.step;

  const stepTarget = (dir: number) =>
    onTargetChange(
      clampStep(
        displayTarget + dir * targetStep,
        meta.target.min,
        meta.target.max,
      ),
    );

  // Stepper display: water+cups renders/steps the litres value as a whole
  // cup count (`litresToCups` rounds — exact for any target that's a
  // multiple of 0.25 L, which the cup-aligned step above guarantees going
  // forward). Every other case renders the canonical litres value via the
  // existing `formatTarget`.
  const targetDisplayValue = isWaterCups
    ? litresToCups(displayTarget)
    : displayTarget;
  const targetFormat = isWaterCups
    ? (v: number) => String(v)
    : (v: number) => formatTarget(config.category, v);
  const targetUnit = isWaterCups
    ? t("train:habits.unit.cups")
    : meta.unit === "steps"
      ? t("train:habits.unit.steps")
      : meta.unit;

  return (
    <Card
      pad={0}
      radius={18}
      accent={on ? tone : undefined}
      testID={testID}
      style={{ overflow: "hidden", opacity: on ? 1 : 0.9 }}
    >
      {/* Header */}
      <View flexDirection="row" alignItems="center" gap={12} padding={15}>
        <View
          width={42}
          height={42}
          borderRadius={12}
          alignItems="center"
          justifyContent="center"
          borderWidth={1}
          backgroundColor={on ? colors.dim : "$surface3"}
          borderColor={on ? colors.dim : "$border"}
          style={{ flexShrink: 0 }}
        >
          <Glyph
            size={21}
            color={on ? tones[tone].text : pick("#5A5A66", color.$text3)}
          />
        </View>
        <View flex={1} style={{ minWidth: 0 }}>
          <View flexDirection="row" alignItems="center" gap={7}>
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={18}
              color={on ? "$text" : "$text2"}
            >
              {meta.name}
            </Text>
            {meta.target.readOnly ? (
              <Pill tone="gold" size="xs">
                {t("train:habits.card.nutrition")}
              </Pill>
            ) : null}
          </View>
          <Text fontFamily="$body" fontSize={11.5} color="$text3" marginTop={1}>
            {meta.sub}
          </Text>
          {config.assignedByCoach ? (
            <View
              marginTop={2}
              testID={testID ? `${testID}-attribution` : undefined}
            >
              {config.assignedByName ? (
                <CoachAttribution name={config.assignedByName} />
              ) : (
                <Text
                  fontFamily="$body"
                  fontSize={11}
                  color="$accentTrainerText"
                >
                  {t("train:habits.card.byCoach")}
                </Text>
              )}
            </View>
          ) : null}
        </View>
        <Switch
          on={on}
          onChange={onToggle}
          tone={tone}
          disabled={locked}
          testID={testID ? `${testID}-switch` : undefined}
          accessibilityLabel={t("train:habits.card.label", { name: meta.name })}
        />
      </View>

      {/* Inline controls — only when enabled */}
      {on ? (
        <View paddingHorizontal={15} paddingBottom={6}>
          {/* Target */}
          {meta.target.readOnly ? (
            <Row label={meta.target.label} first>
              <View alignItems="flex-end" gap={2}>
                <Pressable
                  testID={testID ? `${testID}-nutrition-link` : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={t("train:habits.card.adjust")}
                  onPress={onAdjustNutrition}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={6}
                    paddingVertical={7}
                    paddingHorizontal={11}
                    borderRadius={10}
                    backgroundColor="$goldDim"
                    borderWidth={1}
                    borderColor="$goldDim"
                  >
                    <Text
                      fontFamily="$mono"
                      fontWeight="600"
                      fontSize={14}
                      color="$goldText"
                    >
                      {formatTarget(config.category, displayTarget)}
                    </Text>
                    <Text fontFamily="$mono" fontSize={11} color="$goldText">
                      {t("train:habits.unit.kcal")}
                    </Text>
                    <IconChevronR
                      size={13}
                      strokeWidth={2.5}
                      color={color.$goldText}
                    />
                  </View>
                </Pressable>
                {startsMonday("target") ? (
                  <StartsMonday testID={testID} />
                ) : null}
              </View>
            </Row>
          ) : (
            <Row label={meta.target.label} first>
              <View alignItems="flex-end" gap={2}>
                <Stepper
                  value={targetDisplayValue}
                  unit={targetUnit}
                  format={targetFormat}
                  tone={tone}
                  onDec={() => stepTarget(-1)}
                  onInc={() => stepTarget(1)}
                  atMin={locked || displayTarget <= meta.target.min}
                  atMax={locked || displayTarget >= meta.target.max}
                  testID={testID ? `${testID}-target` : undefined}
                />
                {startsMonday("target") ? (
                  <StartsMonday testID={testID} />
                ) : null}
              </View>
            </Row>
          )}

          {/* Days / week */}
          {meta.freq ? (
            <Row label={meta.freq.label}>
              <View alignItems="flex-end" gap={2}>
                <WeekFreq
                  value={displayDays}
                  tone={tone}
                  onChange={onFreqChange}
                  disabled={locked}
                  testID={testID ? `${testID}-freq` : undefined}
                />
                {startsMonday("days") ? <StartsMonday testID={testID} /> : null}
              </View>
            </Row>
          ) : null}

          {/* Leniency (Calories) */}
          {meta.leniency ? (
            <Row label={meta.leniency.label}>
              <View alignItems="flex-end" gap={2}>
                <Stepper
                  value={displayTol}
                  unit="%"
                  format={(v) => `±${v}`}
                  tone={tone}
                  onDec={() =>
                    onLeniencyChange(
                      Math.max(
                        meta.leniency!.min,
                        displayTol - meta.leniency!.step,
                      ),
                    )
                  }
                  onInc={() =>
                    onLeniencyChange(
                      Math.min(
                        meta.leniency!.max,
                        displayTol + meta.leniency!.step,
                      ),
                    )
                  }
                  atMin={locked || displayTol <= meta.leniency.min}
                  atMax={locked || displayTol >= meta.leniency.max}
                  testID={testID ? `${testID}-leniency` : undefined}
                />
                {startsMonday("tol") ? <StartsMonday testID={testID} /> : null}
              </View>
            </Row>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

/** The "Starts Monday" tag shown next to a control with a queued edit. */
function StartsMonday({ testID }: { testID?: string }) {
  const t = useT();
  return (
    <Text
      fontFamily="$mono"
      fontSize={10}
      color="$placeholder"
      testID={testID ? `${testID}-starts-monday` : undefined}
    >
      {t("train:habits.card.startsMonday")}
    </Text>
  );
}
