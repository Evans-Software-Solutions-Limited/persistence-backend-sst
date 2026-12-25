import { useMacroColours } from "@/ui/presenters/fuel/FuelLogSummaryPresenter";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Utensils } from "lucide-react-native";
import {
  IconBasket,
  IconCheck,
  IconChevronD,
  IconChevronR,
  IconEdit,
  IconPlus,
  IconSparkles,
} from "@/ui/components/icons";
import { useToneColours } from "@/ui/components/foundation/tones";
import type { TargetComparison } from "@/domain/services/nutritionPlans.service";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import { displayLocale } from "@/shared/utils/locale";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * <PlanTabPresenter> — Fuel → Plan (canvas N6 coach plan, N8 my plan, N10 no
 * plan yet; PER-133). Rendered under the shared Fuel header.
 *
 * Plans have no days or dates (Brad, 17–18 Nov): the canvas's "Mon · Wed ·
 * Fri" line is gone. The strip compares the plan with the person's OWN
 * target. Mine are cyan and editable; a coach's are violet and read-only.
 * Pure: <PlanTabContainer> builds the view model.
 */

function useMacro() {
  const { chip, text } = useMacroColours();
  return {
    C: { bg: chip.carbs, fg: text.carbs },
    F: { bg: chip.fat, fg: text.fat },
    P: { bg: chip.protein, fg: text.protein },
  } as const;
}

export type PlanMealVM = {
  id: string;
  /** "BREAKFAST" eyebrow text: the slot the meal logs into. */
  slot: string;
  kcal: string;
  /**
   * The card title: the meal's own name ("Post-workout shake"), else what's
   * in it ("Bagel, egg and chicken sausage").
   */
  name: string;
  carbsG: number;
  fatG: number;
  proteinG: number;
};

export type PlanViewVM = {
  id: string;
  name: string;
  kind: "mine" | "coach";
  /** Coach plans: the coach changed it since it was last opened. */
  updated: boolean;
  ownerInitial: string;
  ownerText: string;
  comparison: TargetComparison;
  /** "181 / 178g P"-style chips, in P · C · F order. */
  macroChips: { letter: "P" | "C" | "F"; text: string }[];
  meals: PlanMealVM[];
  /** The first empty meal's name (the gap row), or null. */
  gapMeal: string | null;
  inShoppingList: boolean;
  /** The edit lost to another device; the server's copy is shown. */
  conflict: boolean;
};

export type PlanTabProps = {
  state: "loading" | "empty" | "plan";
  plan: PlanViewVM | null;
  /** A short confirmation after adding to today (not on the canvas). */
  notice: string | null;
  onOpenSwitch: () => void;
  onOwnerAction: () => void;
  onLogMeal: (mealId: string) => void;
  /**
   * My plans: tapping a meal opens the plan to change it. A coach's plan:
   * it opens the meal read-only.
   */
  onOpenMeal: (mealId: string) => void;
  onLogAll: () => void;
  onAddFood: () => void;
  onFillWithMealprint: () => void;
  /** Add this plan to the shopping list (if it isn't yet) and open it. */
  onShoppingList: () => void;
  /** True when any plan is on the shopping list. */
  shoppingListHasPlans: boolean;
  /** Open the shopping list as it is (staging review, 11 Dec). */
  onOpenShoppingList: () => void;
  onDismissConflict: () => void;
  onBuildOwn: () => void;
  onStartFromDay: () => void;
  onMealprintBuild: () => void;
  testID?: string;
};

const fmt = (n: number) => Math.round(n).toLocaleString(displayLocale("en-GB"));

function Chip({
  label,
  icon,
  onPress,
  testID,
  color = "$text2",
  borderColor = "$border2",
  disabled = false,
  flex,
}: {
  label: string;
  icon?: React.ReactNode;
  onPress: () => void;
  testID: string;
  color?: string;
  borderColor?: string;
  disabled?: boolean;
  flex?: number;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={flex ? { flex } : undefined}
    >
      <View
        height={40}
        paddingHorizontal={12}
        borderRadius={9999}
        borderWidth={1}
        borderColor={borderColor}
        backgroundColor="$surface"
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={6}
      >
        {icon}
        <Text fontFamily="$body" fontSize={12} fontWeight="600" color={color}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function MacroChip({
  letter,
  text,
}: {
  letter: "P" | "C" | "F";
  text: string;
}) {
  const MACRO = useMacro();
  return (
    <View
      height={22}
      paddingHorizontal={8}
      borderRadius={9999}
      justifyContent="center"
      backgroundColor={MACRO[letter].bg}
    >
      <Text
        fontFamily="$mono"
        fontSize={11}
        fontWeight="600"
        color={MACRO[letter].fg}
      >
        {text}
      </Text>
    </View>
  );
}

function StripCell({
  value,
  label,
  color,
  first,
  testID,
}: {
  value: string;
  label: string;
  color: string;
  first?: boolean;
  testID: string;
}) {
  return (
    <View
      flex={1}
      gap={2}
      paddingLeft={first ? 0 : 12}
      borderLeftWidth={first ? 0 : 1}
      borderLeftColor="$hairline"
      testID={testID}
    >
      <Text fontFamily="$mono" fontSize={16} fontWeight="700" color={color}>
        {value}
      </Text>
      <Text
        fontFamily="$body"
        fontSize={10}
        fontWeight="600"
        letterSpacing={1.6}
        textTransform="uppercase"
        color="$text3"
      >
        {label}
      </Text>
    </View>
  );
}

function EmptyRow({
  title,
  sub,
  onPress,
  testID,
  gold,
}: {
  title: string;
  sub: string;
  onPress: () => void;
  testID: string;
  gold?: boolean;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        <View flex={1} gap={2}>
          <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
            {title}
          </Text>
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {gold ? (
              <Text color="$goldText" fontWeight="600">
                {t("fuel:planUnit.premiumPlus")}
              </Text>
            ) : null}
            {sub}
          </Text>
        </View>
        <IconChevronR size={16} color={color.$text3} />
      </View>
    </Pressable>
  );
}

function NoPlan(p: PlanTabProps) {
  const t = useT();
  return (
    <View testID="plan-tab-empty">
      <View marginTop={40} gap={10}>
        <Text
          fontFamily="$body"
          fontSize={11}
          fontWeight="600"
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$text3"
        >
          {t("fuel:planTab.eyebrow")}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={28}
          lineHeight={34}
          fontWeight="800"
          letterSpacing={-0.6}
          color="$text"
          accessibilityRole="header"
        >
          {t("fuel:planTab.emptyTitle")}
        </Text>
        <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
          {t("fuel:planTab.emptyBody")}
        </Text>
      </View>
      <View marginTop={18}>
        <EmptyRow
          title={t("fuel:planTab.buildOwn")}
          sub={t("fuel:planTab.buildOwnSub")}
          onPress={p.onBuildOwn}
          testID="plan-empty-build"
        />
        <EmptyRow
          title={t("fuel:planTab.fromDay")}
          sub={t("fuel:planTab.fromDaySub")}
          onPress={p.onStartFromDay}
          testID="plan-empty-day"
        />
        <EmptyRow
          title={t("fuel:planTab.mealprint")}
          sub={t("fuel:planTab.mealprintSub")}
          onPress={p.onMealprintBuild}
          testID="plan-empty-mealprint"
          gold
        />
        <EmptyRow
          title={t("fuel:planTab.shoppingList")}
          sub={
            p.shoppingListHasPlans
              ? t("fuel:planTab.shoppingSub")
              : t("fuel:planTab.shoppingSubEmpty")
          }
          onPress={p.onOpenShoppingList}
          testID="plan-empty-shopping"
        />
      </View>
      <Text
        marginTop={18}
        fontFamily="$body"
        fontSize={12.5}
        lineHeight={18}
        color="$text3"
      >
        {t("fuel:planTab.haveCoach")}
      </Text>
    </View>
  );
}

function stripValues(
  c: TargetComparison,
  t: ReturnType<typeof useT>,
): {
  target: string;
  toPlan: string;
  toPlanLabel: string;
} {
  if (c.targetKcal === null) {
    return {
      target: "—",
      toPlan: "—",
      toPlanLabel: t("fuel:planSummary.toPlan"),
    };
  }
  const left = c.toPlanKcal ?? 0;
  return {
    target: fmt(c.targetKcal),
    toPlan: left < 0 ? `+${fmt(-left)}` : fmt(left),
    toPlanLabel:
      left < 0 ? t("fuel:planSummary.over") : t("fuel:planSummary.toPlan"),
  };
}

export function PlanTabPresenter(props: PlanTabProps) {
  const tones = useToneColours();
  const { color, edge, pick, wash } = usePalette();
  const t = useT();
  const { state, plan, testID = "plan-tab" } = props;
  if (state === "loading") {
    return (
      <View testID={`${testID}-loading`} marginTop={40} alignItems="center">
        <Text fontFamily="$body" fontSize={13} color="$text3">
          {t("fuel:planTab.loading")}
        </Text>
      </View>
    );
  }
  if (state === "empty" || plan === null) return <NoPlan {...props} />;

  const coach = plan.kind === "coach";
  const accent = coach ? tones.trainer : tones.primary;
  const mealprintEdge = coach ? color.$border2 : edge("gold", 0.35);
  const strip = stripValues(plan.comparison, t);
  const gapKcal =
    plan.comparison.toPlanKcal !== null && plan.comparison.toPlanKcal > 0
      ? fmt(plan.comparison.toPlanKcal)
      : null;

  return (
    <View testID={testID}>
      <Pressable
        onPress={props.onOpenSwitch}
        accessibilityRole="button"
        accessibilityLabel={t("fuel:planTab.switch", { name: plan.name })}
        testID="plan-tab-switch"
      >
        <View
          flexDirection="row"
          alignItems="center"
          gap={8}
          marginTop={18}
          minHeight={44}
        >
          <Text
            fontFamily="$display"
            fontSize={26}
            lineHeight={32}
            fontWeight="800"
            letterSpacing={-0.6}
            color="$text"
            flexShrink={1}
          >
            {plan.name}
          </Text>
          <IconChevronD size={20} color={color.$text3} />
          {plan.updated ? (
            <View
              height={22}
              paddingHorizontal={8}
              borderRadius={9999}
              justifyContent="center"
              backgroundColor={wash("accentTrainer", 0.14)}
              testID="plan-tab-updated"
            >
              <Text
                fontFamily="$body"
                fontSize={11}
                fontWeight="600"
                color="$accentTrainerText"
              >
                {t("fuel:planTab.updated")}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>

      {plan.conflict ? (
        <Pressable
          onPress={props.onDismissConflict}
          accessibilityRole="button"
          accessibilityLabel={t("fuel:planTab.dismiss")}
          testID="plan-tab-conflict"
        >
          <Text
            marginTop={6}
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={17}
            color="$warningText"
          >
            {t("fuel:planTab.conflict")}
          </Text>
        </Pressable>
      ) : null}

      <View
        flexDirection="row"
        alignItems="center"
        gap={10}
        paddingVertical={10}
        paddingHorizontal={12}
        borderRadius={14}
        marginTop={12}
        backgroundColor={
          coach ? wash("accentTrainer", 0.1) : wash("primary", 0.06)
        }
        borderWidth={1}
        borderColor={coach ? edge("accentTrainer", 0.3) : edge("primary", 0.2)}
        testID="plan-tab-owner"
      >
        <View
          width={30}
          height={30}
          borderRadius={9999}
          backgroundColor="$bg"
          borderWidth={1.5}
          borderColor={accent.line}
          alignItems="center"
          justifyContent="center"
        >
          <Text
            fontFamily="$body"
            fontSize={12}
            fontWeight="600"
            color={accent.text}
          >
            {plan.ownerInitial}
          </Text>
        </View>
        <Text
          flex={1}
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={17}
          color="$text2"
        >
          {plan.ownerText}
        </Text>
        <Pressable
          onPress={props.onOwnerAction}
          accessibilityRole="button"
          accessibilityLabel={
            coach ? t("fuel:planTab.duplicate") : t("fuel:planTab.edit")
          }
          testID="plan-tab-owner-action"
        >
          <View
            height={32}
            paddingHorizontal={12}
            borderRadius={9999}
            borderWidth={1}
            borderColor={
              coach ? edge("accentTrainer", 0.4) : edge("primary", 0.4)
            }
            backgroundColor="$surface"
            justifyContent="center"
          >
            <Text
              fontFamily="$body"
              fontSize={12}
              fontWeight="600"
              color={accent.text}
            >
              {coach ? t("fuel:planTab.duplicate") : t("fuel:planTab.edit")}
            </Text>
          </View>
        </Pressable>
      </View>

      <View
        flexDirection="row"
        marginTop={14}
        paddingVertical={10}
        borderTopWidth={1}
        borderBottomWidth={1}
        borderColor="$border2"
        testID="plan-tab-strip"
      >
        <StripCell
          first
          value={strip.target}
          label={t("fuel:planSummary.target")}
          color={color.$text2}
          testID="plan-strip-target"
        />
        <StripCell
          value={fmt(plan.comparison.plannedKcal)}
          label={t("fuel:planSummary.planned")}
          color={color.$text}
          testID="plan-strip-planned"
        />
        <StripCell
          value={strip.toPlan}
          label={strip.toPlanLabel}
          color={color.$primaryText}
          testID="plan-strip-to-plan"
        />
      </View>
      <View flexDirection="row" gap={6} marginTop={10}>
        {plan.macroChips.map((m) => (
          <MacroChip key={m.letter} letter={m.letter} text={m.text} />
        ))}
      </View>

      {plan.meals.map((m) => (
        <Pressable
          key={m.id}
          onPress={() => props.onOpenMeal(m.id)}
          accessibilityRole="button"
          accessibilityLabel={
            coach
              ? t("fuel:planTab.seeMeal", { name: m.name })
              : t("fuel:planTab.changeMeal", {
                  name: m.name,
                })
          }
          testID={`plan-meal-open-${m.id}`}
        >
          <View
            flexDirection="row"
            alignItems="center"
            gap={12}
            padding={12}
            marginTop={10}
            borderRadius={16}
            backgroundColor={pick("rgba(18,20,29,0.85)", color.$cardRaised)}
            borderWidth={1}
            borderColor="$border"
            testID={`plan-meal-${m.id}`}
          >
            <View
              width={64}
              height={64}
              borderRadius={14}
              backgroundColor="$surface3"
              alignItems="center"
              justifyContent="center"
            >
              <Utensils size={22} color={color.$text4} />
            </View>
            <View flex={1} gap={6}>
              <Text
                fontFamily="$body"
                fontSize={10.5}
                fontWeight="600"
                letterSpacing={1.6}
                textTransform="uppercase"
                color="$text3"
              >
                {t("fuel:planTab.mealEyebrow", {
                  slot: m.slot,
                  kcal: m.kcal,
                })}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={15}
                fontWeight="600"
                color="$text"
              >
                {m.name}
              </Text>
              <View flexDirection="row" gap={6}>
                <MacroChip
                  letter="C"
                  text={t("fuel:planTab.macroChip", {
                    grams: m.carbsG,
                    letter: t("fuel:macro.carbsLetter"),
                  })}
                />
                <MacroChip
                  letter="F"
                  text={t("fuel:planTab.macroChip", {
                    grams: m.fatG,
                    letter: t("fuel:macro.fatLetter"),
                  })}
                />
                <MacroChip
                  letter="P"
                  text={t("fuel:planTab.macroChip", {
                    grams: m.proteinG,
                    letter: t("fuel:macro.proteinLetter"),
                  })}
                />
              </View>
            </View>
            <Pressable
              onPress={() => props.onLogMeal(m.id)}
              accessibilityRole="button"
              accessibilityLabel={t("fuel:planTab.logMeal", {
                name: m.name,
              })}
              testID={`plan-meal-log-${m.id}`}
              hitSlop={6}
            >
              <View
                width={32}
                height={32}
                borderRadius={10}
                backgroundColor="$surface2"
                borderWidth={1}
                borderColor="$hairline"
                alignItems="center"
                justifyContent="center"
              >
                <IconPlus size={16} color={color.$primaryText} />
              </View>
            </Pressable>
          </View>
        </Pressable>
      ))}

      {plan.gapMeal !== null && gapKcal !== null ? (
        <View
          padding={12}
          marginTop={10}
          gap={10}
          borderRadius={16}
          borderWidth={1}
          borderStyle="dashed"
          borderColor="$border3"
          testID="plan-tab-gap"
        >
          <Text
            fontFamily="$body"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.6}
            textTransform="uppercase"
            color="$text3"
          >
            {t("fuel:planTab.gap", {
              meal: displayDefaultName(plan.gapMeal),
              kcal: gapKcal,
            })}
          </Text>
          <View flexDirection="row" gap={8}>
            <Chip
              flex={1}
              label={t("fuel:planTab.addFood")}
              icon={<IconPlus size={14} color={color.$text2} />}
              onPress={props.onAddFood}
              testID="plan-gap-add-food"
              disabled={coach}
            />
            <Chip
              flex={1}
              label={t("fuel:planTab.fill")}
              icon={
                <IconSparkles
                  size={14}
                  color={coach ? color.$text4 : color.$goldText}
                />
              }
              onPress={props.onFillWithMealprint}
              testID="plan-gap-mealprint"
              color={coach ? color.$text4 : color.$goldText}
              borderColor={mealprintEdge}
              disabled={coach}
            />
          </View>
        </View>
      ) : null}

      <View flexDirection="row" gap={8} marginTop={12} flexWrap="wrap">
        <Chip
          label={
            plan.inShoppingList
              ? t("fuel:planTab.viewShopping")
              : t("fuel:planTab.addShopping")
          }
          icon={
            plan.inShoppingList ? (
              <IconCheck size={14} color={color.$successText} />
            ) : (
              <IconBasket size={14} color={color.$text2} />
            )
          }
          onPress={props.onShoppingList}
          testID="plan-tab-shopping"
        />
        {/* Always a way in, even with nothing on the list yet (staging
            review, 13 Dec); "View shopping list" covers it when this plan's in. */}
        {!plan.inShoppingList ? (
          <Chip
            label={t("fuel:planTab.shoppingList")}
            icon={<IconBasket size={14} color={color.$text2} />}
            onPress={props.onOpenShoppingList}
            testID="plan-tab-open-shopping"
          />
        ) : null}
        <Chip
          label={t("fuel:planTab.addAll")}
          icon={<IconEdit size={14} color={color.$text2} />}
          onPress={props.onLogAll}
          testID="plan-tab-log-all"
          disabled={plan.meals.every((m) => m.kcal === "0")}
        />
      </View>
      {props.notice ? (
        <Text
          marginTop={10}
          fontFamily="$body"
          fontSize={12.5}
          color="$successText"
          testID="plan-tab-notice"
          accessibilityLiveRegion="polite"
        >
          {props.notice}
        </Text>
      ) : null}
    </View>
  );
}
