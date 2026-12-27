import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { useMacroColours } from "../FuelLogSummaryPresenter";
import { displayDefaultName } from "@/domain/services/userMeals.service";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <PlanQuickItemSheetPresenter> — Quick log in plan mode (PER-133, N30): the
 * same name / calories / macros form as N2e, but it adds a one-off item to
 * the plan instead of logging ("Add 450 kcal to Breakfast"). The Log sheet's
 * own presenter says "Log … to …", which would be wrong here.
 *
 * Pure.
 */

export type PlanQuickField = "name" | "kcal" | "protein" | "carbs" | "fat";

export type PlanQuickItemSheetProps = {
  visible: boolean;
  onClose: () => void;
  values: Record<PlanQuickField, string>;
  onChange: (field: PlanQuickField, value: string) => void;
  mealName: string;
  /** Kcal shown on the button, "" until typed. */
  kcalLabel: string;
  warning: string | null;
  canAdd: boolean;
  onAdd: () => void;
  testID?: string;
};

const ROWS = [
  { field: "name", labelKey: "fuel:planQuick.name", unit: "" },
  { field: "kcal", labelKey: "fuel:macro.calories", unit: "kcal" },
  { field: "protein", labelKey: "fuel:macro.protein", unit: "g" },
  { field: "carbs", labelKey: "fuel:macro.carbs", unit: "g" },
  { field: "fat", labelKey: "fuel:macro.fat", unit: "g" },
] as const;

export function PlanQuickItemSheetPresenter({
  visible,
  onClose,
  values,
  onChange,
  mealName,
  kcalLabel,
  warning,
  canAdd,
  onAdd,
  testID = "plan-quick",
}: PlanQuickItemSheetProps) {
  const { color } = usePalette();
  const labelColours: Partial<Record<PlanQuickField, string>> =
    useMacroColours().text;
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("fuel:planQuick.title")}
      testID={testID}
      footer={
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          disabled={!canAdd}
          onPress={onAdd}
          testID={`${testID}-add`}
        >
          {kcalLabel
            ? t("fuel:planQuick.addKcal", {
                kcal: kcalLabel,
                meal: displayDefaultName(mealName),
              })
            : t("fuel:planQuick.addTo", { meal: displayDefaultName(mealName) })}
        </Btn>
      }
    >
      <View gap={4}>
        {ROWS.map(({ field, labelKey, unit }) => (
          <View
            key={field}
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
            paddingVertical={10}
            borderBottomWidth={1}
            borderColor="$border"
          >
            <Text
              fontFamily="$body"
              fontSize={15}
              fontWeight="500"
              color={labelColours[field] ?? "$text"}
            >
              {t(labelKey)}
            </Text>
            <View flexDirection="row" alignItems="center" gap={6}>
              <TextInput
                value={values[field]}
                onChangeText={(v) => onChange(field, v)}
                keyboardType={field === "name" ? "default" : "decimal-pad"}
                placeholder={
                  field === "name" ? t("fuel:planQuick.optional") : "0"
                }
                placeholderTextColor={color.$text3}
                maxLength={field === "name" ? 80 : 7}
                accessibilityLabel={
                  unit
                    ? t("fuel:planQuick.fieldInUnit", {
                        label: t(labelKey),
                        unit,
                      })
                    : t(labelKey)
                }
                testID={`${testID}-${field}`}
                style={{
                  height: 40,
                  minWidth: field === "name" ? 190 : 88,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: color.$surface2,
                  borderWidth: 1,
                  borderColor: color.$hairline,
                  color: color.$text,
                  fontSize: 15,
                  fontWeight: "600",
                  textAlign: field === "name" ? "left" : "right",
                }}
              />
              {unit ? (
                <Text fontFamily="$body" fontSize={13} color="$text3">
                  {unit}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
        {warning ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$goldText"
            marginTop={12}
            testID={`${testID}-warning`}
          >
            {warning}
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}
