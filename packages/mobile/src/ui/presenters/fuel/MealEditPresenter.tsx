import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { IconX } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * <MealEditPresenter> — Edit meal: the saved meal's name and its foods and
 * recipes, each a number of servings, in the visual language of "Save a
 * meal". Add from food search or your own recipes; remove a row; Save sends
 * the whole list (the container queues `PUT /meals/:id`).
 */

export type MealEditRowVM = {
  key: string;
  name: string;
  /** "Food" / "Recipe · per portion". */
  kind: string;
  /** What the typed servings hold, e.g. "412 kcal"; "—" until a number. */
  kcal: string;
  servingsText: string;
};

export type MealEditResultVM = {
  key: string;
  name: string;
  /** "Your recipe · 612 kcal a portion" / "Per 100 g · 206 kcal". */
  detail: string;
};

const LABEL = {
  fontFamily: "$display",
  fontWeight: "600",
  fontSize: 10.5,
  letterSpacing: 1.5,
  textTransform: "uppercase",
  color: "$text3",
} as const;

const useField = themed(
  ({ color, pick }) =>
    ({
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: color.$surface3,
      backgroundColor: pick("#181B26", color.$surface2),
      paddingHorizontal: 12,
      color: color.$text,
      fontFamily: "Geist",
      fontSize: 13,
    }) as const,
);

export function MealEditPresenter({
  name,
  onNameChange,
  rows,
  onServingsChange,
  onRemove,
  total,
  query,
  onQueryChange,
  results,
  isSearching,
  onAdd,
  canSave,
  isSaving,
  onSave,
  onBack,
  testID = "meal-edit-screen",
}: {
  name: string;
  onNameChange: (name: string) => void;
  rows: readonly MealEditRowVM[];
  onServingsChange: (key: string, text: string) => void;
  onRemove: (key: string) => void;
  /** "1,024 kcal · 84P 60C 38F". */
  total: string;
  query: string;
  onQueryChange: (q: string) => void;
  results: readonly MealEditResultVM[];
  isSearching: boolean;
  onAdd: (key: string) => void;
  canSave: boolean;
  isSaving: boolean;
  onSave: () => void;
  onBack: () => void;
  testID?: string;
}) {
  const { color, pick } = usePalette();
  const FIELD = useField();
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={t("fuel:mealsEdit.title")}
      onBack={onBack}
      backTestID="meal-edit-back"
      action={
        <HeaderTextButton
          label={
            isSaving ? t("fuel:mealsEdit.saving") : t("fuel:mealsEdit.save")
          }
          onPress={onSave}
          disabled={!canSave || isSaving}
          testID="meal-edit-save"
        />
      }
      testID={testID}
      headerTestID="meal-edit-header"
    >
      <KeyboardAwareScroll
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 140,
          gap: 14,
        }}
      >
        <View gap={6}>
          <Text {...LABEL}>{t("fuel:mealsEdit.name")}</Text>
          <TextInput
            value={name}
            onChangeText={onNameChange}
            placeholder={t("fuel:mealsEdit.namePlaceholder")}
            placeholderTextColor={color.$text3}
            editable={!isSaving}
            accessibilityLabel={t("fuel:mealsEdit.nameLabel")}
            testID="meal-edit-name-input"
            style={FIELD}
          />
        </View>

        <View gap={8}>
          <Text {...LABEL}>{t("fuel:mealsEdit.foods")}</Text>
          <View
            borderWidth={1}
            borderColor="$border"
            backgroundColor="$cardRaised"
            borderRadius={14}
            padding={14}
            gap={6}
          >
            {rows.length === 0 ? (
              <Text
                fontFamily="$body"
                fontSize={12.5}
                color="$text2"
                testID="meal-edit-empty"
              >
                {t("fuel:mealsEdit.empty")}
              </Text>
            ) : (
              rows.map((row) => (
                <View
                  key={row.key}
                  flexDirection="row"
                  alignItems="center"
                  gap={10}
                  backgroundColor={pick(color.$surface3, color.$surface2)}
                  borderWidth={1}
                  borderColor="$border2"
                  borderRadius={10}
                  padding={10}
                  testID={`meal-edit-row-${row.key}`}
                >
                  <View flex={1} gap={2}>
                    <Text fontFamily="$body" fontSize={12.5} color="$text">
                      {row.name}
                    </Text>
                    <Text fontFamily="$body" fontSize={11.5} color="$text3">
                      {`${row.kind} · ${row.kcal}`}
                    </Text>
                  </View>
                  <TextInput
                    value={row.servingsText}
                    onChangeText={(text) => onServingsChange(row.key, text)}
                    keyboardType="decimal-pad"
                    editable={!isSaving}
                    accessibilityLabel={t("fuel:mealsEdit.servingsOf", {
                      name: row.name,
                    })}
                    testID={`meal-edit-servings-${row.key}`}
                    style={{ ...FIELD, height: 36, width: 64 }}
                  />
                  <Pressable
                    onPress={() => onRemove(row.key)}
                    disabled={isSaving}
                    accessibilityRole="button"
                    accessibilityLabel={t("fuel:mealsEdit.remove", {
                      name: row.name,
                    })}
                    testID={`meal-edit-remove-${row.key}`}
                    hitSlop={6}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <IconX size={16} color={color.$text3} />
                  </Pressable>
                </View>
              ))
            )}
            <Text
              fontFamily="$body"
              fontSize={12.5}
              color="$text2"
              testID="meal-edit-total"
            >
              {t("fuel:mealsEdit.totalLine", { total })}
            </Text>
          </View>
        </View>

        <View gap={8}>
          <Text {...LABEL}>{t("fuel:mealsEdit.add")}</Text>
          <TextInput
            value={query}
            onChangeText={onQueryChange}
            placeholder={t("fuel:mealsEdit.search")}
            placeholderTextColor={color.$text3}
            editable={!isSaving}
            accessibilityLabel={t("fuel:mealsEdit.search")}
            testID="meal-edit-search"
            style={FIELD}
          />
          {isSearching ? (
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {t("fuel:mealsEdit.searching")}
            </Text>
          ) : null}
          {results.map((r) => (
            <Pressable
              key={r.key}
              onPress={() => onAdd(r.key)}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel={t("fuel:mealsEdit.addNamed", {
                name: r.name,
              })}
              testID={`meal-edit-add-${r.key}`}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View
                backgroundColor={pick(color.$surface3, color.$surface2)}
                borderWidth={1}
                borderColor="$border2"
                borderRadius={10}
                padding={10}
                gap={2}
              >
                <Text fontFamily="$body" fontSize={12.5} color="$text">
                  {r.name}
                </Text>
                <Text fontFamily="$body" fontSize={11.5} color="$text3">
                  {r.detail}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
