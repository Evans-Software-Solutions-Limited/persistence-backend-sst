import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { IconBasket, IconCalendar, IconCheck } from "@/ui/components/icons";
import { PLAN_NAME_MAX } from "@/domain/models/nutritionPlans";
import {
  BigIcon,
  MealprintPage,
  MealprintTitle,
  StatStrip,
  fmtKcal,
} from "./MealprintChrome";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * The two ways out of a Mealprint day (PER-134), both pure:
 *
 * - <MealprintSavedPresenter> — canvas N21 "Saved to your plans": the plan
 *   is under Mine in Plan, its name can be changed here, then View in Plan
 *   or Add to shopping list. Plans have no days (product rule, 18 Nov), so
 *   the canvas's "Use on" day chips and their note are left out.
 * - <MealprintLoggedPresenter> — canvas N22 "N meals logged": what went into
 *   today's Log, what was skipped because it already had food, Eaten ·
 *   Target · Left, then View in Log or Undo.
 */

export type MealprintSavedProps = {
  name: string;
  onName: (name: string) => void;
  onNameDone: () => void;
  nameError: string | null;
  mealCount: number;
  kcal: number;
  proteinG: number;
  onClose: () => void;
  onViewInPlan: () => void;
  onShoppingList: () => void;
  /** True once the plan is on the shopping list. */
  inShoppingList: boolean;
  shoppingBusy: boolean;
  testID?: string;
};

export function MealprintSavedPresenter(p: MealprintSavedProps) {
  const { color } = usePalette();
  const t = useT();
  const testID = p.testID ?? "mealprint-saved";
  return (
    <MealprintPage
      testID={testID}
      title={t("fuel:mealprint.name")}
      onClose={p.onClose}
      closeTestID={`${testID}-close`}
      footer={
        <>
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={p.onViewInPlan}
            testID={`${testID}-view`}
          >
            {t("fuel:mealprintDone.viewInPlan")}
          </Btn>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            icon={<IconBasket size={16} color={color.$text} />}
            disabled={p.shoppingBusy}
            onPress={p.onShoppingList}
            testID={`${testID}-shopping`}
          >
            {p.inShoppingList
              ? t("fuel:mealprintDone.viewShopping")
              : t("fuel:mealprintDay.addToShopping")}
          </Btn>
        </>
      }
    >
      <BigIcon>
        <IconCalendar size={38} color={color.$primaryText} />
      </BigIcon>
      <MealprintTitle center marginTop={24}>
        {t("fuel:mealprintDone.savedTitle")}
      </MealprintTitle>
      <Text
        marginTop={8}
        textAlign="center"
        fontFamily="$body"
        fontSize={14}
        lineHeight={20}
        color="$text2"
      >
        {t("fuel:mealprintDone.savedBody")}
      </Text>
      <View
        marginTop={22}
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="$border"
      >
        <Text fontFamily="$body" fontSize={15} fontWeight="500" color="$text">
          {t("fuel:mealprintDone.name")}
        </Text>
        <TextInput
          value={p.name}
          onChangeText={p.onName}
          onSubmitEditing={p.onNameDone}
          onBlur={p.onNameDone}
          maxLength={PLAN_NAME_MAX}
          returnKeyType="done"
          accessibilityLabel={t("fuel:mealprintDone.name")}
          testID={`${testID}-name`}
          style={{
            height: 40,
            minWidth: 200,
            paddingHorizontal: 14,
            borderRadius: 12,
            backgroundColor: color.$surface2,
            borderWidth: 1,
            borderColor: p.nameError ? color.$errorLine : color.$hairline,
            color: color.$text,
            fontSize: 15,
            fontWeight: "600",
            textAlign: "right",
          }}
        />
      </View>
      {p.nameError ? (
        <Text
          marginTop={6}
          fontFamily="$body"
          fontSize={12}
          color="$errorText"
          textAlign="right"
          testID={`${testID}-name-error`}
        >
          {p.nameError}
        </Text>
      ) : null}
      <StatStrip
        marginTop={20}
        cells={[
          { value: String(p.mealCount), label: t("fuel:mealprintDone.meals") },
          { value: fmtKcal(p.kcal), label: t("fuel:mealprint.kcal") },
          {
            value: t("fuel:unit.grams", { number: Math.round(p.proteinG) }),
            label: t("fuel:macro.protein"),
            colour: "$successText",
          },
        ]}
      />
    </MealprintPage>
  );
}

export type LoggedRowVM = {
  key: string;
  mealName: string;
  /** The dish, or "Skipped · already has food". */
  detail: string;
  kcal: number | null;
  skipped: boolean;
};

export type MealprintLoggedProps = {
  loggedCount: number;
  /** "Breakfast and Snacks", or null when nothing was skipped. */
  skippedNames: string | null;
  /** How many meals `skippedNames` names; read from the names when absent. */
  skippedCount?: number;
  rows: readonly LoggedRowVM[];
  eatenKcal: number;
  targetKcal: number | null;
  onClose: () => void;
  onViewInLog: () => void;
  onUndo: () => void;
  undoing: boolean;
  /** Set after Undo: "Removed from today's Log." */
  undone: boolean;
  testID?: string;
};

export function MealprintLoggedPresenter(p: MealprintLoggedProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const testID = p.testID ?? "mealprint-logged";
  const title = p.undone
    ? t("fuel:mealprintDone.undone")
    : t("fuel:mealprintDone.logged", { count: p.loggedCount });
  const body = p.undone
    ? t("fuel:mealprintDone.undoneBody")
    : p.skippedNames
      ? t("fuel:mealprintDone.addedSkipped", {
          names: p.skippedNames,
          count:
            p.skippedCount ??
            (p.skippedNames.includes(` ${t("fuel:mealprint.list.andWord")} `)
              ? 2
              : 1),
        })
      : t("fuel:mealprintDone.added");
  const left = p.targetKcal === null ? null : p.targetKcal - p.eatenKcal;
  return (
    <MealprintPage
      testID={testID}
      title={t("fuel:mealprint.name")}
      onClose={p.onClose}
      closeTestID={`${testID}-close`}
      footer={
        <>
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={p.onViewInLog}
            testID={`${testID}-view`}
          >
            {t("fuel:mealprintDone.viewInLog")}
          </Btn>
          {p.undone ? null : (
            <Btn
              variant="ghost"
              tone="primary"
              size="lg"
              full
              disabled={p.undoing}
              onPress={p.onUndo}
              testID={`${testID}-undo`}
            >
              {t("fuel:mealprintDone.undo")}
            </Btn>
          )}
        </>
      }
    >
      <BigIcon tone="success">
        <IconCheck size={38} color={color.$successText} />
      </BigIcon>
      <MealprintTitle center marginTop={24}>
        {title}
      </MealprintTitle>
      <Text
        marginTop={8}
        textAlign="center"
        fontFamily="$body"
        fontSize={14}
        lineHeight={20}
        color="$text2"
        testID={`${testID}-body`}
      >
        {body}
      </Text>
      <View marginTop={22} borderTopWidth={1} borderColor="$border">
        {p.rows.map((r) => (
          <View
            key={r.key}
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={10}
            borderBottomWidth={1}
            borderColor="$border"
            testID={`${testID}-row-${r.key}`}
          >
            <Text
              width={24}
              textAlign="center"
              fontFamily="$body"
              fontSize={15}
              fontWeight="700"
              color={
                r.skipped || p.undone
                  ? pick(color.$text4, color.$text3)
                  : "$successText"
              }
            >
              {r.skipped ? "–" : "✓"}
            </Text>
            <View flex={1} gap={2}>
              <Text
                fontFamily="$body"
                fontSize={15}
                fontWeight="500"
                color={r.skipped ? "$text3" : "$text"}
              >
                {r.mealName}
              </Text>
              <Text fontFamily="$body" fontSize={12} color="$text3">
                {r.detail}
              </Text>
            </View>
            <Text
              fontFamily="$mono"
              fontSize={14}
              fontWeight="600"
              color={r.skipped ? "$text3" : "$text"}
            >
              {r.kcal === null ? "—" : fmtKcal(r.kcal)}
            </Text>
          </View>
        ))}
      </View>
      <StatStrip
        marginTop={18}
        cells={[
          { value: fmtKcal(p.eatenKcal), label: t("fuel:mealprintDone.eaten") },
          {
            value: p.targetKcal === null ? "—" : fmtKcal(p.targetKcal),
            label: t("fuel:mealprintDone.target"),
            colour: "$text2",
          },
          {
            value: left === null ? "—" : fmtKcal(Math.abs(left)),
            label:
              left !== null && left < 0
                ? t("fuel:mealprintDone.over")
                : t("fuel:mealprintDone.left"),
            colour:
              left !== null && left < 0 ? color.$errorText : color.$primaryText,
          },
        ]}
      />
    </MealprintPage>
  );
}
