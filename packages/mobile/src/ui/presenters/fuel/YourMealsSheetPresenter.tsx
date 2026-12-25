import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Pressable, View as RNView } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { IconPlus, IconX } from "@/ui/components/icons";
import { ReorderableList } from "@/ui/components/workouts/ReorderableList";
import { ExerciseReorderHandle } from "@/ui/components/workouts/ExerciseReorderHandle";
import { USER_MEAL_NAME_MAX } from "@/domain/models/userMeals";
import { mealNameResolver, type MealNameValues } from "@/ui/forms/fuelForms";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <YourMealsSheetPresenter> — canvas N1b "Your meals" (PER-132, PER-176):
 * the title with a close button, the canvas subtitle, then drag to reorder,
 * Rename, Remove (staging review, 10 Dec: an x beside Rename, styled like
 * it), Add a meal, Done. Every change is saved as it happens
 * (offline-first); Done just closes.
 *
 * PER-176: the canvas is the source of truth (Brad, 2 Dec), so the subtitle
 * is back and there's no offline line. Until the list has been fetched the
 * rows show their Rename buttons switched off and Add a meal is off.
 *
 * Pure: the container owns the list and the writes.
 */

export type YourMealRowVM = {
  id: string;
  name: string;
  /** "Default" or "Added by you". */
  sub: string;
  /** False for the last meal, or one added offline that hasn't synced yet. */
  removable: boolean;
};

export type YourMealsSheetProps = {
  visible: boolean;
  onClose: () => void;
  meals: readonly YourMealRowVM[];
  /** False while showing placeholders (the list was never fetched). */
  editable: boolean;
  /** True when the list is at the server's cap. */
  full: boolean;
  onRename: (id: string, name: string) => void;
  onReorder: (orderedIds: string[]) => void;
  onAdd: (name: string) => void;
  /** Asks to remove a meal; the container confirms and saves. */
  onRemove: (id: string) => void;
  testID?: string;
};

export const YOUR_MEAL_ROW_HEIGHT = 60;

function NameInput({
  initial,
  placeholder,
  onSubmit,
  onCancel,
  testID,
}: {
  initial: string;
  placeholder: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
  testID: string;
}) {
  const { color, edge } = usePalette();
  // A react-hook-form (PER-147): a name the schema refuses (blank) cancels,
  // as before; a good one is saved trimmed.
  const form = useForm<MealNameValues>({
    resolver: mealNameResolver,
    defaultValues: { name: initial },
  });
  const value = form.watch("name");
  // What the field opened with. Leaving it untouched saves nothing, so a
  // default name shown translated is never stored that way.
  const [opened] = useState(initial);
  // Return then blur both submit; the submit is async, so only the first
  // one counts.
  const done = useRef(false);
  const submit = () => {
    if (done.current) return;
    done.current = true;
    void form.handleSubmit(
      ({ name }) =>
        name.trim() === opened ? onCancel() : onSubmit(name.trim()),
      () => onCancel(),
    )();
  };
  return (
    <TextInput
      value={value}
      onChangeText={(v) => form.setValue("name", v, { shouldDirty: true })}
      onSubmitEditing={submit}
      onBlur={submit}
      autoFocus
      maxLength={USER_MEAL_NAME_MAX}
      placeholder={placeholder}
      placeholderTextColor={color.$text3}
      returnKeyType="done"
      accessibilityLabel={placeholder}
      testID={testID}
      style={{
        flex: 1,
        height: 40,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: color.$surface2,
        borderWidth: 1,
        borderColor: edge("primary", 0.55),
        color: color.$text,
        fontSize: 15,
      }}
    />
  );
}

export function YourMealsSheetPresenter({
  visible,
  onClose,
  meals,
  editable,
  full,
  onRename,
  onReorder,
  onAdd,
  onRemove,
  testID = "your-meals-sheet",
}: YourMealsSheetProps) {
  const { color, pick } = usePalette();
  const t = useT();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!visible) {
      setRenaming(null);
      setAdding(false);
    }
  }, [visible]);

  const ids = meals.map((m) => m.id);
  const move = (id: string, direction: -1 | 1) => {
    const from = ids.indexOf(id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    onReorder(next);
  };

  const listHeight = Math.min(meals.length, 6) * YOUR_MEAL_ROW_HEIGHT;
  const addOff = !editable || full || adding;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      scrollable={false}
      height="content"
      testID={testID}
    >
      <View gap={14}>
        <View
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
        >
          <Text
            fontFamily="$body"
            fontSize={22}
            lineHeight={28}
            fontWeight="700"
            color="$text"
            accessibilityRole="header"
          >
            {t("fuel:mealsYours.title")}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            testID={`${testID}-close`}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <View
              width={44}
              height={44}
              borderRadius={9999}
              backgroundColor={pick(color.$border, color.$surface2)}
              borderWidth={1}
              borderColor="$hairline"
              alignItems="center"
              justifyContent="center"
            >
              <IconX size={20} color={color.$text} />
            </View>
          </Pressable>
        </View>
        <Text
          fontFamily="$body"
          fontSize={13}
          lineHeight={18}
          color="$text2"
          testID={`${testID}-subtitle`}
        >
          {t("fuel:mealsYours.subtitle")}
        </Text>
        <RNView style={{ height: listHeight }}>
          <ReorderableList
            testID={`${testID}-list`}
            rowHeight={YOUR_MEAL_ROW_HEIGHT}
            data={meals.map((m) => ({ ...m }))}
            onReorder={(_moved, _to, orderedIds) => {
              if (editable) onReorder(orderedIds);
            }}
            renderRow={(meal, { index, wrapHandle }) => (
              <View
                height={YOUR_MEAL_ROW_HEIGHT}
                flexDirection="row"
                alignItems="center"
                gap={8}
                borderBottomWidth={1}
                borderColor="$border"
                testID={`your-meal-${meal.id}`}
              >
                {editable ? (
                  wrapHandle(
                    <ExerciseReorderHandle
                      label={meal.name}
                      position={index + 1}
                      total={meals.length}
                      onMove={(d) => move(meal.id, d)}
                      draggable
                    />,
                  )
                ) : (
                  <View width={8} />
                )}
                {renaming === meal.id ? (
                  <NameInput
                    initial={meal.name}
                    placeholder={t("fuel:mealsYours.renameNamed", {
                      name: meal.name,
                    })}
                    onSubmit={(name) => {
                      setRenaming(null);
                      if (name !== meal.name) onRename(meal.id, name);
                    }}
                    onCancel={() => setRenaming(null)}
                    testID={`your-meal-rename-input-${meal.id}`}
                  />
                ) : (
                  <>
                    <View flex={1} gap={2}>
                      <Text
                        fontFamily="$body"
                        fontSize={15}
                        fontWeight="500"
                        color="$text"
                        numberOfLines={1}
                      >
                        {meal.name}
                      </Text>
                      <Text fontFamily="$body" fontSize={12} color="$text3">
                        {meal.sub}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => setRenaming(meal.id)}
                      disabled={!editable}
                      accessibilityRole="button"
                      accessibilityLabel={t("fuel:mealsYours.renameNamed", {
                        name: meal.name,
                      })}
                      accessibilityState={{ disabled: !editable }}
                      testID={`your-meal-rename-${meal.id}`}
                      style={{ opacity: editable ? 1 : 0.4 }}
                    >
                      <View
                        height={32}
                        paddingHorizontal={12}
                        borderRadius={9999}
                        borderWidth={1}
                        borderColor="$border"
                        backgroundColor="$surface"
                        justifyContent="center"
                      >
                        <Text
                          fontFamily="$body"
                          fontSize={12}
                          fontWeight="600"
                          color="$text2"
                        >
                          {t("fuel:mealsYours.rename")}
                        </Text>
                      </View>
                    </Pressable>
                    {meal.removable ? (
                      <Pressable
                        onPress={() => onRemove(meal.id)}
                        disabled={!editable}
                        accessibilityRole="button"
                        accessibilityLabel={t("fuel:mealsYours.removeNamed", {
                          name: meal.name,
                        })}
                        accessibilityState={{ disabled: !editable }}
                        testID={`your-meal-remove-${meal.id}`}
                        hitSlop={6}
                        style={({ pressed }) => ({
                          opacity: !editable ? 0.4 : pressed ? 0.7 : 1,
                        })}
                      >
                        <View
                          width={32}
                          height={32}
                          borderRadius={9999}
                          borderWidth={1}
                          borderColor="$border"
                          backgroundColor="$surface"
                          alignItems="center"
                          justifyContent="center"
                        >
                          <IconX size={14} color={color.$text3} />
                        </View>
                      </Pressable>
                    ) : null}
                  </>
                )}
              </View>
            )}
          />
        </RNView>

        {editable && adding ? (
          <View flexDirection="row" gap={8} alignItems="center">
            <NameInput
              initial=""
              placeholder={t("fuel:mealsYours.newName")}
              onSubmit={(name) => {
                setAdding(false);
                onAdd(name);
              }}
              onCancel={() => setAdding(false)}
              testID={`${testID}-new-name`}
            />
          </View>
        ) : null}

        {/* Canvas `.btn.outline`: a white hairline button, not the cyan
            outline Btn. */}
        <Pressable
          onPress={() => setAdding(true)}
          disabled={addOff}
          accessibilityRole="button"
          accessibilityState={{ disabled: addOff }}
          testID={`${testID}-add`}
          style={({ pressed }) => ({
            height: 52,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: color.$border3,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            opacity: addOff ? 0.4 : pressed ? 0.7 : 1,
          })}
        >
          <IconPlus size={16} color={color.$text} />
          <Text fontFamily="$body" fontSize={15} fontWeight="600" color="$text">
            {t("fuel:mealsYours.addMeal")}
          </Text>
        </Pressable>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onClose}
          testID={`${testID}-done`}
        >
          {t("done")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
