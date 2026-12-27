import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";
import { displayDefaultName } from "@/domain/services/userMeals.service";

/**
 * <MealOptionsSheetPresenter> — a meal's ⋯ menu (canvas N1, PER-132): Copy
 * from earlier days · Save as a meal · Edit your meals · Clear <meal>.
 */

export type MealOptionsSheetProps = {
  visible: boolean;
  onClose: () => void;
  mealName: string;
  /** False when the meal has nothing logged: Save and Clear are hidden. */
  hasEntries: boolean;
  /** Some entry is a food or recipe (a saved meal can only hold those). */
  canSaveAsMeal: boolean;
  onCopy: () => void;
  onSaveAsMeal: () => void;
  onEditMeals: () => void;
  onClear: () => void;
  testID?: string;
};

function Option({
  title,
  sub,
  onPress,
  destructive = false,
  testID,
}: {
  title: string;
  sub?: string;
  onPress: () => void;
  destructive?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        paddingVertical={12}
        borderBottomWidth={1}
        borderColor="$border"
        gap={2}
      >
        <Text
          fontFamily="$body"
          fontSize={15}
          fontWeight="500"
          color={destructive ? "$errorText" : "$text"}
        >
          {title}
        </Text>
        {sub ? (
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function MealOptionsSheetPresenter({
  visible,
  onClose,
  mealName,
  hasEntries,
  canSaveAsMeal,
  onCopy,
  onSaveAsMeal,
  onEditMeals,
  onClear,
  testID = "meal-options-sheet",
}: MealOptionsSheetProps) {
  const t = useT();
  const shownName = displayDefaultName(mealName);
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={shownName}
      height="content"
      testID={testID}
    >
      <View>
        <Option
          title={t("fuel:mealsOptions.copy")}
          sub={t("fuel:mealsOptions.copySub")}
          onPress={onCopy}
          testID={`${testID}-copy`}
        />
        {canSaveAsMeal ? (
          <Option
            title={t("fuel:mealsOptions.save")}
            sub={t("fuel:mealsOptions.saveSub")}
            onPress={onSaveAsMeal}
            testID={`${testID}-save`}
          />
        ) : null}
        <Option
          title={t("fuel:mealsOptions.edit")}
          sub={t("fuel:mealsOptions.editSub")}
          onPress={onEditMeals}
          testID={`${testID}-edit`}
        />
        {hasEntries ? (
          <Option
            title={t("fuel:mealsOptions.clear", { name: shownName })}
            onPress={onClear}
            destructive
            testID={`${testID}-clear`}
          />
        ) : null}
        <View marginTop={14}>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onClose}
            testID={`${testID}-cancel`}
          >
            {t("cancel")}
          </Btn>
        </View>
      </View>
    </BottomSheet>
  );
}
