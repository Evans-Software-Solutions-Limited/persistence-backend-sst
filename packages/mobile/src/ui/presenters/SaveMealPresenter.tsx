import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { EmptyState } from "@/ui/components";
import { IconCheck, IconInfo } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <SaveMealPresenter> — "Save a meal" quick-save form (recipes.jsx
 * `CreateMealManual`). Builds a meal preset from already-logged entries
 * (today + yesterday); the container reads them from the cached day
 * aggregate. PR1 has no "start blank and add manually" path — every row is
 * a real logged entry.
 *
 * Implements: specs/milestones (Fuel → Recipes PR1 brief) § <SaveMealPresenter>
 */

export type SaveMealRowVM = {
  entryId: string;
  /** Pre-formatted "Today · Breakfast — Oatmeal · 480 kcal". */
  label: string;
  selected: boolean;
};

export type SaveMealPresenterProps = {
  name: string;
  onNameChange: (name: string) => void;
  rows: readonly SaveMealRowVM[];
  onToggleRow: (entryId: string) => void;
  canSave: boolean;
  isSaving: boolean;
  onSave: () => void;
  onBack: () => void;
  testID?: string;
};

export function SaveMealPresenter({
  name,
  onNameChange,
  rows,
  onToggleRow,
  canSave,
  isSaving,
  onSave,
  onBack,
  testID = "save-meal-screen",
}: SaveMealPresenterProps) {
  const { color, pick } = usePalette();
  const t = useT();

  return (
    <ScreenShell
      template="pushed"
      title={t("fuel:mealsSave.title")}
      onBack={onBack}
      backTestID="save-meal-back"
      action={
        <HeaderTextButton
          label={t("fuel:mealsSave.save")}
          onPress={onSave}
          disabled={!canSave || isSaving}
          testID="save-meal-save"
        />
      }
      testID={testID}
      headerTestID="save-meal-header"
    >
      <KeyboardAwareScroll
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 140,
          gap: 14,
        }}
      >
        <View gap={6}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10.5}
            letterSpacing={1.5}
            textTransform="uppercase"
            color="$text3"
          >
            {t("fuel:mealsSave.name")}
          </Text>
          <TextInput
            value={name}
            onChangeText={onNameChange}
            placeholder={t("fuel:mealsSave.namePlaceholder")}
            placeholderTextColor={color.$text3}
            editable={!isSaving}
            accessibilityLabel={t("fuel:mealsSave.nameLabel")}
            testID="save-meal-name-input"
            style={{
              height: 44,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: color.$surface3,
              backgroundColor: pick("#181B26", color.$surface2),
              paddingHorizontal: 12,
              color: color.$text,
              fontFamily: "Geist",
              fontSize: 13,
            }}
          />
        </View>

        <View gap={8}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10.5}
            letterSpacing={1.5}
            textTransform="uppercase"
            color="$text3"
          >
            {t("fuel:mealsSave.items")}
          </Text>

          {rows.length === 0 ? (
            <EmptyState
              icon={<IconInfo size={24} color={color.$text3} />}
              title={t("fuel:mealsSave.emptyTitle")}
              description={t("fuel:mealsSave.emptyBody")}
              testID="save-meal-empty"
            />
          ) : (
            <View
              borderWidth={1}
              borderColor="$border"
              backgroundColor="$cardRaised"
              borderRadius={14}
              padding={14}
              gap={6}
            >
              <Text fontFamily="$body" fontSize={12.5} color="$text2">
                {t("fuel:mealsSave.pick")}
              </Text>
              {rows.map((row) => (
                <Pressable
                  key={row.entryId}
                  onPress={
                    isSaving ? undefined : () => onToggleRow(row.entryId)
                  }
                  disabled={isSaving}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: row.selected }}
                  testID={`save-meal-row-${row.entryId}`}
                  style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={10}
                    backgroundColor={pick(color.$surface3, color.$surface2)}
                    borderWidth={1}
                    borderColor="$border2"
                    borderRadius={10}
                    padding={10}
                  >
                    <View
                      width={22}
                      height={22}
                      borderRadius={6}
                      alignItems="center"
                      justifyContent="center"
                      backgroundColor={
                        row.selected ? "$primaryDim" : "transparent"
                      }
                      borderWidth={row.selected ? 0 : 1}
                      borderColor="$border2"
                    >
                      {row.selected ? (
                        <IconCheck size={13} color={color.$primaryText} />
                      ) : null}
                    </View>
                    <Text
                      flex={1}
                      fontFamily="$body"
                      fontSize={12.5}
                      color="$text"
                    >
                      {row.label}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
