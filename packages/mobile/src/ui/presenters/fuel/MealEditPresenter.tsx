import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Btn, HeaderBar } from "@/ui/components/foundation";
import { IconBack, IconX } from "@/ui/components/icons";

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

const FIELD = {
  height: 44,
  borderRadius: 10,
  borderWidth: 1,
  borderColor: "#232735",
  backgroundColor: "#181B26",
  paddingHorizontal: 12,
  color: "#F4F4F8",
  fontFamily: "Geist",
  fontSize: 13,
} as const;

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
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID={testID}>
      <HeaderBar
        title="Edit meal"
        eyebrow="SAVED MEAL"
        leading={
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="meal-edit-back"
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <IconBack size={18} color="#B8B8C4" />
          </Pressable>
        }
        trailing={
          <Btn
            variant="filled"
            tone="primary"
            size="sm"
            onPress={onSave}
            disabled={!canSave || isSaving}
            testID="meal-edit-save"
          >
            {isSaving ? "Saving…" : "Save"}
          </Btn>
        }
        testID="meal-edit-header"
      />
      <KeyboardAwareScroll
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 140,
          gap: 14,
        }}
      >
        <View gap={6}>
          <Text {...LABEL}>Name</Text>
          <TextInput
            value={name}
            onChangeText={onNameChange}
            placeholder="e.g. Lunch prep — Mon batch"
            placeholderTextColor="#8A8A98"
            editable={!isSaving}
            accessibilityLabel="Meal name"
            testID="meal-edit-name-input"
            style={FIELD}
          />
        </View>

        <View gap={8}>
          <Text {...LABEL}>Foods</Text>
          <View
            borderWidth={1}
            borderColor="$border"
            backgroundColor="$surface2"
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
                Add a food or one of your recipes.
              </Text>
            ) : (
              rows.map((row) => (
                <View
                  key={row.key}
                  flexDirection="row"
                  alignItems="center"
                  gap={10}
                  backgroundColor="$surface3"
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
                    onChangeText={(t) => onServingsChange(row.key, t)}
                    keyboardType="decimal-pad"
                    editable={!isSaving}
                    accessibilityLabel={`Servings of ${row.name}`}
                    testID={`meal-edit-servings-${row.key}`}
                    style={{ ...FIELD, height: 36, width: 64 }}
                  />
                  <Pressable
                    onPress={() => onRemove(row.key)}
                    disabled={isSaving}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${row.name}`}
                    testID={`meal-edit-remove-${row.key}`}
                    hitSlop={6}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <IconX size={16} color="#8A8A98" />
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
              {`Total · ${total}`}
            </Text>
          </View>
        </View>

        <View gap={8}>
          <Text {...LABEL}>Add</Text>
          <TextInput
            value={query}
            onChangeText={onQueryChange}
            placeholder="Search foods and your recipes"
            placeholderTextColor="#8A8A98"
            editable={!isSaving}
            accessibilityLabel="Search foods and your recipes"
            testID="meal-edit-search"
            style={FIELD}
          />
          {isSearching ? (
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              Searching…
            </Text>
          ) : null}
          {results.map((r) => (
            <Pressable
              key={r.key}
              onPress={() => onAdd(r.key)}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel={`Add ${r.name}`}
              testID={`meal-edit-add-${r.key}`}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View
                backgroundColor="$surface3"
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
    </View>
  );
}
