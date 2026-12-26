import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import {
  IconBasket,
  IconCalendar,
  IconCheck,
  IconMinus,
  IconPlus,
  IconSparkles,
  IconSwap,
  IconWarning,
} from "@/ui/components/icons";
import { MAX_STEER_LENGTH } from "@/domain/models/mealprint";
import type { MealMacroGrams } from "@/domain/services/mealprintDay.service";
import {
  AiCaveats,
  HeroNumber,
  MealprintPage,
  StatStrip,
  fmtKcal,
} from "./MealprintChrome";
import { t as translate } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { useMacroColours } from "../fuel/FuelLogSummaryPresenter";

/**
 * <MealprintDayPresenter> — canvas N19 "Whole day" and N20 "Swap a meal"
 * (PER-134): a builder. Every meal has its own Swap button; the panel offers
 * three replacements with what's in them, kcal and the difference from the
 * current meal (amber past ±40 kcal), a feedback box, "Show 3 others" and
 * "Keep this meal" (the steer chips were dropped, Brad 15 Dec). One panel at
 * a time; the other meals shrink to one line meanwhile, and the open meal's
 * Swap button closes it again. Every meal and option shows its P / C / F
 * under its kcal. Tap a meal's name for its portion
 * (0.25–2), Undo swap and Remove. A flagged meal (CHECK) blocks the two ways
 * out until it is swapped. Pure.
 */

export type DayMealVM = {
  localId: string;
  /** The person's meal ("Breakfast"). */
  slot: string;
  name: string;
  /**
   * Each ingredient with how much of it this meal uses ("80 g", "1.5
   * servings"; null for one serving with no amount from the server). One row
   * each, so the amounts read before anything reaches the shopping list
   * (staging review, 11 Dec).
   */
  ingredients: readonly { name: string; amount: string | null }[];
  kcal: number;
  /** Protein / carbs / fat in grams; null when unknown (kcal alone shows). */
  macros: MealMacroGrams | null;
  flagged: boolean;
  swapped: boolean;
  /** "×1", "×1.25". */
  portionLabel: string;
  canLess: boolean;
  canMore: boolean;
};

export type SwapOptionVM = {
  name: string;
  items: string;
  kcal: number;
  macros: MealMacroGrams | null;
  /** "+12 kcal". */
  delta: string;
  /** Within ±40 kcal: grey, else amber. */
  deltaQuiet: boolean;
};

export type SwapPanelVM = {
  localId: string;
  feedback: string;
  onFeedback: (text: string) => void;
  feedbackError: string | null;
  /** The feedback the shown options were asked for, if any. */
  sentFor: string | null;
  options: readonly SwapOptionVM[];
  loading: boolean;
  error: string | null;
  onSend: () => void;
  onPick: (index: number) => void;
  onMore: () => void;
  moreDisabled: boolean;
  onClose: () => void;
  /** "Keep this meal", or "Close" for a flagged meal. */
  closeLabel: string;
};

export type MealprintDayProps = {
  totals: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  target: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  /** "Protein 22 g under · Fat 9 g over", or null when every macro is close. */
  macroNote: string | null;
  meals: readonly DayMealVM[];
  /** The meal whose portion controls are open. */
  openId: string | null;
  swap: SwapPanelVM | null;
  onTapMeal: (localId: string) => void;
  onSwap: (localId: string) => void;
  onLess: (localId: string) => void;
  onMore: (localId: string) => void;
  onUndo: (localId: string) => void;
  onRemove: (localId: string) => void;
  dietaryPatterns: readonly string[];
  /** Save / Log all are blocked (flagged meal, a swap open, no meals). */
  blockedLabel: string | null;
  busy: boolean;
  errorMessage: string | null;
  /** A way out of the error ("Replace it", "Start over"). */
  errorAction: { label: string; onPress: () => void } | null;
  onLogAll: () => void;
  onSave: () => void;
  onShoppingList: () => void;
  /** Open the shopping list as it is (header basket). */
  onOpenShoppingList: () => void;
  onBack: () => void;
  testID?: string;
};

function Ingredients({
  rows,
  testID,
}: {
  rows: DayMealVM["ingredients"];
  testID: string;
}) {
  return (
    <View gap={2} marginTop={2} testID={testID}>
      {rows.map((row, i) => (
        <View
          key={`${row.name}-${i}`}
          flexDirection="row"
          alignItems="baseline"
          gap={8}
        >
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12.5}
            lineHeight={17}
            color="$text2"
          >
            {row.name}
          </Text>
          {row.amount !== null ? (
            <Text
              fontFamily="$mono"
              fontSize={12.5}
              lineHeight={17}
              fontWeight="600"
              color="$text"
              testID={`${testID}-amount-${i}`}
            >
              {row.amount}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** "P 32 · C 45 · F 12" in the header row's macro colours. */
function MealMacros({
  macros,
  testID,
}: {
  macros: MealMacroGrams;
  testID: string;
}) {
  const { text: macroText } = useMacroColours();
  const t = useT();
  const parts = [
    {
      key: "P",
      letter: t("fuel:macro.proteinLetter"),
      value: macros.proteinG,
      colour: macroText.protein,
    },
    {
      key: "C",
      letter: t("fuel:macro.carbsLetter"),
      value: macros.carbsG,
      colour: macroText.carbs,
    },
    {
      key: "F",
      letter: t("fuel:macro.fatLetter"),
      value: macros.fatG,
      colour: macroText.fat,
    },
  ];
  return (
    <Text
      fontFamily="$mono"
      fontSize={11}
      lineHeight={14}
      color="$text3"
      numberOfLines={1}
      testID={testID}
    >
      {parts.map((part, i) => (
        <Text key={part.key}>
          {i > 0 ? " · " : ""}
          <Text color={part.colour}>{`${part.letter} ${part.value}`}</Text>
        </Text>
      ))}
    </Text>
  );
}

/** "32 g protein, 45 g carbs, 12 g fat" for screen readers. */
function macrosLabel(macros: MealMacroGrams | null): string {
  return macros === null
    ? ""
    : translate("fuel:mealprintDay.macrosSpoken", {
        protein: macros.proteinG,
        carbs: macros.carbsG,
        fat: macros.fatG,
      });
}

function Pill({ label, tone }: { label: string; tone: "amber" | "cyan" }) {
  const { wash } = usePalette();
  return (
    <View
      height={20}
      paddingHorizontal={8}
      borderRadius={6}
      backgroundColor={
        tone === "amber" ? wash("warning", 0.14) : wash("primary", 0.12)
      }
      justifyContent="center"
    >
      <Text
        fontFamily="$body"
        fontSize={10}
        fontWeight="700"
        letterSpacing={1.4}
        color={tone === "amber" ? "$warningText" : "$primaryText"}
      >
        {label}
      </Text>
    </View>
  );
}

function SmallBtn({
  label,
  onPress,
  danger = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  testID: string;
}) {
  const { line } = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID}>
      <View
        height={36}
        paddingHorizontal={12}
        borderRadius={10}
        borderWidth={1}
        borderColor={line(0.12)}
        justifyContent="center"
      >
        <Text
          fontFamily="$body"
          fontSize={12.5}
          fontWeight="600"
          color={danger ? "$errorText" : "$text"}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function SwapPanel({ panel, testID }: { panel: SwapPanelVM; testID: string }) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View gap={8} paddingTop={2} paddingBottom={4} testID={testID}>
      <View flexDirection="row" gap={8} alignItems="center">
        <TextInput
          value={panel.feedback}
          onChangeText={panel.onFeedback}
          placeholder={t("fuel:mealprintDay.feedbackPlaceholder")}
          placeholderTextColor={color.$placeholder}
          maxLength={MAX_STEER_LENGTH}
          returnKeyType="send"
          onSubmitEditing={panel.onSend}
          accessibilityLabel={t("fuel:mealprintDay.feedbackLabel")}
          testID={`${testID}-feedback`}
          style={{
            flex: 1,
            height: 44,
            borderRadius: 12,
            backgroundColor: color.$surface,
            borderWidth: 1,
            borderColor: panel.feedbackError
              ? color.$errorLine
              : color.$border2,
            paddingHorizontal: 12,
            color: color.$text,
            fontSize: 14,
          }}
        />
        <Pressable
          onPress={panel.onSend}
          disabled={panel.loading}
          accessibilityRole="button"
          accessibilityLabel={t("fuel:mealprintDay.feedbackSend")}
          accessibilityState={{ disabled: panel.loading }}
          testID={`${testID}-send`}
        >
          <View
            width={44}
            height={44}
            borderRadius={9999}
            backgroundColor="$primary"
            outlineWidth={1}
            outlineStyle="solid"
            outlineOffset={-1}
            outlineColor="$primaryEdge"
            alignItems="center"
            justifyContent="center"
            opacity={panel.loading ? 0.5 : 1}
          >
            <IconSparkles size={18} color={color.$primaryInk} />
          </View>
        </Pressable>
      </View>
      {panel.feedbackError ? (
        <Text fontFamily="$body" fontSize={12} color="$errorText">
          {panel.feedbackError}
        </Text>
      ) : null}
      {panel.sentFor ? (
        <View flexDirection="row" gap={6} alignItems="center">
          <IconCheck size={12} color={color.$text3} />
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={11.5}
            lineHeight={15}
            color="$text3"
            testID={`${testID}-sent`}
          >
            {t("fuel:mealprintDay.updatedFor", { text: panel.sentFor })}
          </Text>
        </View>
      ) : null}
      {panel.loading ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          paddingVertical={12}
          testID={`${testID}-loading`}
        >
          {t("fuel:mealprintDay.finding")}
        </Text>
      ) : panel.error ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$warningText"
          paddingVertical={8}
          testID={`${testID}-error`}
        >
          {panel.error}
        </Text>
      ) : (
        <View gap={6} accessibilityRole="radiogroup">
          {panel.options.map((o, i) => (
            <Pressable
              key={`${o.name}-${i}`}
              onPress={() => panel.onPick(i)}
              accessibilityRole="radio"
              accessibilityState={{ checked: false }}
              accessibilityLabel={t("fuel:mealprintDay.optionSpoken", {
                name: o.name,
                kcal: Math.round(o.kcal),
                macros: macrosLabel(o.macros),
                delta: o.delta,
              })}
              testID={`${testID}-option-${i}`}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={10}
                minHeight={52}
                paddingVertical={8}
                paddingHorizontal={12}
                borderRadius={12}
                backgroundColor="$surface"
                borderWidth={1}
                borderColor="$border"
              >
                <View flex={1} gap={2}>
                  <Text
                    fontFamily="$body"
                    fontSize={14}
                    fontWeight="600"
                    color="$text"
                  >
                    {o.name}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize={11.5}
                    color="$text3"
                    numberOfLines={1}
                  >
                    {o.items}
                  </Text>
                </View>
                <View alignItems="flex-end" gap={2}>
                  <Text
                    fontFamily="$mono"
                    fontSize={14}
                    fontWeight="600"
                    color="$text"
                  >
                    {fmtKcal(o.kcal)}
                  </Text>
                  {o.macros ? (
                    <MealMacros
                      macros={o.macros}
                      testID={`${testID}-option-${i}-macros`}
                    />
                  ) : null}
                  <Text
                    fontFamily="$mono"
                    fontSize={11}
                    color={o.deltaQuiet ? "$text3" : "$warningText"}
                  >
                    {o.delta}
                  </Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <View
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
      >
        <Pressable
          onPress={panel.onMore}
          disabled={panel.moreDisabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: panel.moreDisabled }}
          testID={`${testID}-more`}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <View flexDirection="row" alignItems="center" gap={6}>
            <IconSwap
              size={14}
              color={panel.moreDisabled ? color.$text4 : color.$primaryText}
            />
            <Text
              fontFamily="$body"
              fontSize={13}
              fontWeight="600"
              color={panel.moreDisabled ? "$text4" : "$primaryText"}
            >
              {t("fuel:mealprintDay.showOthers")}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={panel.onClose}
          accessibilityRole="button"
          testID={`${testID}-close`}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text
            fontFamily="$body"
            fontSize={13}
            fontWeight="600"
            color="$text2"
          >
            {panel.closeLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function MealprintDayPresenter(p: MealprintDayProps) {
  const { text: macroText } = useMacroColours();
  const { color, edge, line, wash } = usePalette();
  const t = useT();
  const testID = p.testID ?? "mealprint-day";
  const swappingId = p.swap?.localId ?? null;
  const pct =
    p.target.kcal > 0 ? Math.min(1, p.totals.kcal / p.target.kcal) : 0;

  return (
    <MealprintPage
      testID={testID}
      title={t("fuel:mealprintDay.title")}
      onBack={p.onBack}
      backTestID={`${testID}-back`}
      action={
        <HeaderIconButton
          icon={IconBasket}
          label={t("fuel:mealprintDay.shoppingList")}
          onPress={p.onOpenShoppingList}
          testID={`${testID}-open-shopping`}
        />
      }
      footer={
        <>
          {p.errorMessage ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$errorText"
              textAlign="center"
              testID={`${testID}-error`}
            >
              {p.errorMessage}
            </Text>
          ) : null}
          {p.errorAction ? (
            <Btn
              variant="soft"
              tone="primary"
              size="md"
              full
              onPress={p.errorAction.onPress}
              testID={`${testID}-error-action`}
            >
              {p.errorAction.label}
            </Btn>
          ) : null}
          {p.blockedLabel ? (
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              disabled
              onPress={() => undefined}
              testID={`${testID}-blocked`}
            >
              {p.blockedLabel}
            </Btn>
          ) : (
            <>
              <View flexDirection="row" gap={10}>
                <View flex={1}>
                  <Btn
                    variant="outline"
                    tone="primary"
                    size="lg"
                    full
                    icon={<IconCheck size={16} color={color.$text} />}
                    disabled={p.busy}
                    onPress={p.onLogAll}
                    testID={`${testID}-log-all`}
                  >
                    {t("fuel:mealprintDay.logAll")}
                  </Btn>
                </View>
                <View flex={1.2}>
                  <Btn
                    variant="filled"
                    tone="primary"
                    size="lg"
                    full
                    icon={<IconCalendar size={16} />}
                    disabled={p.busy}
                    onPress={p.onSave}
                    testID={`${testID}-save`}
                  >
                    {t("fuel:mealprintDay.saveAsPlan")}
                  </Btn>
                </View>
              </View>
              <Pressable
                onPress={p.onShoppingList}
                disabled={p.busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: p.busy }}
                testID={`${testID}-shopping`}
                style={{
                  minHeight: 44,
                  alignSelf: "center",
                  justifyContent: "center",
                }}
              >
                <View flexDirection="row" alignItems="center" gap={6}>
                  <IconBasket size={16} color={color.$primaryText} />
                  <Text
                    fontFamily="$body"
                    fontSize={15}
                    fontWeight="600"
                    color="$primaryText"
                  >
                    {t("fuel:mealprintDay.addToShopping")}
                  </Text>
                </View>
              </Pressable>
              {/* PER-157 (Brad, 29 Nov): the builder saves the day as a plan
                  before adding it to the list, so the screen says so. */}
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={16}
                color="$text3"
                textAlign="center"
                testID={`${testID}-shopping-note`}
              >
                {t("fuel:mealprintDay.shoppingNote")}
              </Text>
            </>
          )}
        </>
      }
    >
      <HeroNumber
        value={fmtKcal(p.totals.kcal)}
        unit={t("fuel:mealprintDay.ofKcal", {
          number: fmtKcal(p.target.kcal),
        })}
        size={48}
        testID={`${testID}-total`}
      />
      <View
        marginTop={8}
        height={6}
        borderRadius={9999}
        backgroundColor="$surface3"
        overflow="hidden"
      >
        <View
          height={6}
          width={`${(pct * 100).toFixed(1)}%`}
          borderRadius={9999}
          backgroundColor="$primaryLine"
        />
      </View>
      <StatStrip
        marginTop={8}
        borderTop={false}
        cells={[
          {
            value: `${Math.round(p.totals.proteinG)}/${Math.round(p.target.proteinG)}`,
            label: t("fuel:macro.protein"),
            colour: macroText.protein,
          },
          {
            value: `${Math.round(p.totals.carbsG)}/${Math.round(p.target.carbsG)}`,
            label: t("fuel:macro.carbs"),
            colour: macroText.carbs,
          },
          {
            value: `${Math.round(p.totals.fatG)}/${Math.round(p.target.fatG)}`,
            label: t("fuel:macro.fat"),
            colour: macroText.fat,
          },
        ]}
      />
      {p.macroNote ? (
        <View
          flexDirection="row"
          gap={6}
          marginTop={4}
          alignItems="center"
          testID={`${testID}-macro-note`}
        >
          <IconWarning size={13} color={color.$warningText} />
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color="$text3"
          >
            {t("fuel:mealprintDay.offTarget", { note: p.macroNote })}
          </Text>
        </View>
      ) : null}

      <View>
        {p.meals.map((m) => {
          const swapping = swappingId === m.localId;
          const open = p.openId === m.localId && !swapping;
          const showItems = swappingId === null || swapping;
          return (
            <View
              key={m.localId}
              paddingVertical={6}
              borderBottomWidth={1}
              borderColor={swapping ? edge("primary", 0.35) : "$border2"}
              gap={6}
              testID={`${testID}-meal-${m.localId}`}
            >
              <View flexDirection="row" alignItems="center" gap={6}>
                <Pressable
                  onPress={() => p.onTapMeal(m.localId)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={t("fuel:mealprintDay.mealSpoken", {
                    slot: m.slot,
                    name: m.name,
                    kcal: Math.round(m.kcal),
                    macros: macrosLabel(m.macros),
                    ingredients: m.ingredients
                      .map((i) => (i.amount ? `${i.name} ${i.amount}` : i.name))
                      .join(", "),
                  })}
                  testID={`${testID}-meal-${m.localId}-tap`}
                  style={{ flex: 1, minHeight: 44, justifyContent: "center" }}
                >
                  <View flexDirection="row" alignItems="center" gap={8}>
                    <View flex={1} gap={3}>
                      <View flexDirection="row" gap={8} alignItems="center">
                        <Text
                          fontFamily="$display"
                          fontSize={10}
                          fontWeight="600"
                          letterSpacing={2}
                          textTransform="uppercase"
                          color="$text3"
                        >
                          {m.slot}
                        </Text>
                        {m.flagged ? (
                          <Pill
                            label={t("fuel:mealprintDay.check")}
                            tone="amber"
                          />
                        ) : null}
                        {m.swapped ? (
                          <Pill
                            label={t("fuel:mealprintDay.swapped")}
                            tone="cyan"
                          />
                        ) : null}
                      </View>
                      <Text
                        fontFamily="$body"
                        fontSize={15}
                        fontWeight="600"
                        color="$text"
                      >
                        {m.name}
                      </Text>
                      {showItems ? (
                        <Ingredients
                          rows={m.ingredients}
                          testID={`${testID}-meal-${m.localId}-items`}
                        />
                      ) : null}
                    </View>
                    <View alignItems="flex-end" gap={2}>
                      <Text
                        fontFamily="$mono"
                        fontSize={15}
                        fontWeight="600"
                        color="$text"
                      >
                        {fmtKcal(m.kcal)}
                      </Text>
                      {m.macros ? (
                        <MealMacros
                          macros={m.macros}
                          testID={`${testID}-meal-${m.localId}-macros`}
                        />
                      ) : null}
                    </View>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => p.onSwap(m.localId)}
                  accessibilityRole="button"
                  accessibilityLabel={t("fuel:mealprintDay.swapSlot", {
                    slot: m.slot,
                  })}
                  accessibilityState={{ selected: swapping }}
                  testID={`${testID}-meal-${m.localId}-swap`}
                >
                  <View
                    width={44}
                    height={44}
                    borderRadius={9999}
                    alignItems="center"
                    justifyContent="center"
                    borderWidth={1}
                    backgroundColor={
                      swapping ? wash("primary", 0.14) : "$border"
                    }
                    borderColor={
                      swapping
                        ? edge("primary", 0.5)
                        : m.flagged
                          ? edge("warning", 0.45)
                          : "$hairline"
                    }
                  >
                    <IconSwap
                      size={18}
                      color={
                        swapping
                          ? color.$primaryText
                          : m.flagged
                            ? color.$warningText
                            : color.$text2
                      }
                    />
                  </View>
                </Pressable>
              </View>
              {m.flagged && !swapping ? (
                <View flexDirection="row" gap={6}>
                  <IconWarning size={14} color={color.$warningText} />
                  <Text
                    flex={1}
                    fontFamily="$body"
                    fontSize={12.5}
                    lineHeight={17}
                    color="$warningText"
                  >
                    {t("fuel:mealprintDay.needsSwap")}
                  </Text>
                </View>
              ) : null}
              {open ? (
                <View
                  flexDirection="row"
                  gap={8}
                  alignItems="center"
                  testID={`${testID}-meal-${m.localId}-controls`}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    height={36}
                    borderRadius={9999}
                    borderWidth={1}
                    borderColor={line(0.12)}
                    accessibilityLabel={t("fuel:mealprintDay.portion")}
                  >
                    <Pressable
                      onPress={() => p.onLess(m.localId)}
                      disabled={!m.canLess}
                      accessibilityRole="button"
                      accessibilityLabel={t("fuel:mealprintDay.less")}
                      accessibilityState={{ disabled: !m.canLess }}
                      testID={`${testID}-meal-${m.localId}-less`}
                      style={{
                        width: 40,
                        height: 36,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconMinus
                        size={16}
                        color={m.canLess ? color.$primaryText : color.$text4}
                      />
                    </Pressable>
                    <Text
                      fontFamily="$mono"
                      fontSize={13}
                      fontWeight="600"
                      minWidth={44}
                      textAlign="center"
                      color="$text"
                      testID={`${testID}-meal-${m.localId}-portion`}
                    >
                      {m.portionLabel}
                    </Text>
                    <Pressable
                      onPress={() => p.onMore(m.localId)}
                      disabled={!m.canMore}
                      accessibilityRole="button"
                      accessibilityLabel={t("fuel:mealprintDay.more")}
                      accessibilityState={{ disabled: !m.canMore }}
                      testID={`${testID}-meal-${m.localId}-more`}
                      style={{
                        width: 40,
                        height: 36,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconPlus
                        size={16}
                        color={m.canMore ? color.$primaryText : color.$text4}
                      />
                    </Pressable>
                  </View>
                  <View flex={1} />
                  {m.swapped ? (
                    <SmallBtn
                      label={t("fuel:mealprintDay.undoSwap")}
                      onPress={() => p.onUndo(m.localId)}
                      testID={`${testID}-meal-${m.localId}-undo`}
                    />
                  ) : null}
                  <SmallBtn
                    label={t("fuel:mealprintDay.remove")}
                    danger
                    onPress={() => p.onRemove(m.localId)}
                    testID={`${testID}-meal-${m.localId}-remove`}
                  />
                </View>
              ) : null}
              {swapping && p.swap ? (
                <SwapPanel panel={p.swap} testID={`${testID}-swap`} />
              ) : null}
            </View>
          );
        })}
      </View>
      <AiCaveats
        dietaryPatterns={p.dietaryPatterns}
        testID={`${testID}-caveat`}
      />
    </MealprintPage>
  );
}
