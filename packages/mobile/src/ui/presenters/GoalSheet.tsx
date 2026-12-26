import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { useGoalSheet } from "@/state/goal-sheet";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useAuth } from "@/ui/hooks/useAuth";
import { createGoalCommand, updateGoalCommand } from "@/application/commands";
import type { GoalType } from "@/domain/ports/api.port";
import { useT } from "@/ui/hooks/useT";
import { referenceName } from "@/shared/utils";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <GoalSheet> — the athlete adds a new goal or edits the target date of one it
 * set itself (M16 — Athlete Training page). Root-mounted; opened from the Train
 * overview's Goals section (coach-assigned goals are view-only and never open
 * it).
 *
 *  - create mode: pick a goal type from the `GET /goal-types` catalog (minus
 *    types already owned) + an optional target date → `createGoalCommand`
 *    (optimistic `POST /goals`).
 *  - edit mode: the goal type is fixed; edit the target date →
 *    `updateGoalCommand` (optimistic `PATCH /goals/:id`).
 *
 * Mirrors the coach <AssignGoalSheet> pattern/picker but on the athlete's own
 * primary accent and self (optimistic, cache-backed) commands.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Kept as keys, so a shown error follows the language. */
const ERRORS = {
  save: "train:goals.sheet.saveError",
  pick: "train:goals.sheet.pickType",
  add: "train:goals.sheet.addError",
} as const;

export function GoalSheet() {
  const t = useT();
  const { color, pick } = usePalette();
  const open = useGoalSheet((s) => s.open);
  const editGoal = useGoalSheet((s) => s.editGoal);
  const takenGoalTypeIds = useGoalSheet((s) => s.takenGoalTypeIds);
  const onChanged = useGoalSheet((s) => s.onChanged);
  const closeSheet = useGoalSheet((s) => s.closeSheet);
  const startSave = useCloseAfterSave(open, closeSheet);

  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;

  const isEdit = editGoal !== null;

  const [goalTypeId, setGoalTypeId] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [goalTypes, setGoalTypes] = useState<GoalType[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(false);
  const [typesError, setTypesError] = useState(false);

  useEffect(() => {
    if (!open) {
      setGoalTypeId("");
      setTargetDate("");
      setError(null);
      setSubmitting(false);
      return;
    }
    setGoalTypeId("");
    setTargetDate(editGoal?.targetDate ?? "");
    setError(null);
    setSubmitting(false);
  }, [open, editGoal]);

  // Load the goal-type catalog once per open, create mode only. A small static
  // catalog — no cache-first hook needed; a failure surfaces a retry.
  const loadGoalTypes = useCallback(async () => {
    setLoadingTypes(true);
    setTypesError(false);
    const result = await api.getGoalTypes();
    if (result.ok) {
      setGoalTypes(result.value);
    } else {
      setTypesError(true);
    }
    setLoadingTypes(false);
  }, [api]);

  useEffect(() => {
    if (open && !isEdit) void loadGoalTypes();
  }, [open, isEdit, loadGoalTypes]);

  // A user can hold only ONE goal per type (user_goals UNIQUE), so hide types
  // already owned — the create POST would 409 otherwise.
  const availableTypes = useMemo(
    () => goalTypes.filter((gt) => !takenGoalTypeIds.includes(gt.id)),
    [goalTypes, takenGoalTypeIds],
  );

  const dateValid = targetDate === "" || ISO_DATE.test(targetDate);
  const createReady = isEdit || goalTypeId.trim() !== "";
  const canSave = userId !== null && dateValid && createReady && !submitting;

  const handleSave = useCallback(async () => {
    if (!canSave || userId === null) return;
    setError(null);
    setSubmitting(true);
    const save = startSave();
    const targetDateArg = targetDate === "" ? undefined : targetDate;
    const deps = { storage, api, userId };

    if (isEdit && editGoal) {
      const result = await updateGoalCommand(deps, editGoal.goalId, {
        targetDate: targetDateArg ?? null,
      });
      setSubmitting(false);
      if (result.ok) {
        onChanged?.();
        save.close();
        return;
      }
      setError("save");
      return;
    }

    const goalType = availableTypes.find((gt) => gt.id === goalTypeId);
    if (!goalType) {
      setSubmitting(false);
      setError("pick");
      return;
    }
    const result = await createGoalCommand(deps, {
      goalType,
      targetDate: targetDateArg,
    });
    setSubmitting(false);
    if (result.ok) {
      onChanged?.();
      save.close();
      return;
    }
    setError("add");
  }, [
    api,
    storage,
    userId,
    canSave,
    isEdit,
    editGoal,
    availableTypes,
    goalTypeId,
    targetDate,
    onChanged,
    startSave,
  ]);

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={
        isEdit
          ? t("train:goals.sheet.editTitle")
          : t("train:goals.sheet.addTitle")
      }
      accent="primary"
      height="default"
    >
      <View gap={16} testID="goal-sheet">
        {isEdit ? (
          <View gap={4}>
            <Text
              fontFamily="$display"
              fontSize={10.5}
              fontWeight="600"
              letterSpacing={1.7}
              textTransform="uppercase"
              color="$text3"
            >
              {t("train:goals.goal")}
            </Text>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$text"
              testID="goal-sheet-title"
            >
              {editGoal?.goalTypeName
                ? referenceName("goal", editGoal.goalTypeName)
                : t("train:goals.goal")}
            </Text>
          </View>
        ) : (
          <View gap={8}>
            <Text
              fontFamily="$display"
              fontSize={10.5}
              fontWeight="600"
              letterSpacing={1.7}
              textTransform="uppercase"
              color="$text3"
            >
              {t("train:goals.sheet.type")}
            </Text>
            {loadingTypes ? (
              <View
                paddingVertical={20}
                alignItems="center"
                testID="goal-sheet-types-loading"
              >
                <LoadingSpinner
                  size="sm"
                  color={color.$primaryLine}
                  accessibilityLabel={t("train:goals.sheet.loadingTypes")}
                />
              </View>
            ) : typesError ? (
              <View gap={8} testID="goal-sheet-types-error">
                <Text fontFamily="$body" fontSize={13} color="$text3">
                  {t("train:goals.sheet.typesError")}
                </Text>
                <Btn
                  variant="soft"
                  tone="primary"
                  size="sm"
                  onPress={() => void loadGoalTypes()}
                  testID="goal-sheet-types-retry"
                >
                  {t("retry")}
                </Btn>
              </View>
            ) : availableTypes.length === 0 ? (
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text3"
                testID="goal-sheet-types-empty"
              >
                {t("train:goals.sheet.allUsed")}
              </Text>
            ) : (
              <ScrollView
                style={{ maxHeight: 260 }}
                keyboardShouldPersistTaps="handled"
                testID="goal-sheet-types-list"
              >
                <View gap={8}>
                  {availableTypes.map((gt) => {
                    const selected = gt.id === goalTypeId;
                    return (
                      <Pressable
                        key={gt.id}
                        onPress={() => setGoalTypeId(gt.id)}
                        testID={`goal-sheet-type-${gt.id}`}
                        accessibilityState={{ selected }}
                        style={{
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: selected
                            ? color.$primaryLine
                            : pick(color.$surface3, color.$border2),
                          backgroundColor: selected
                            ? color.$primaryDim
                            : color.$cardRaised,
                          paddingHorizontal: 14,
                          paddingVertical: 12,
                        }}
                      >
                        <Text
                          fontFamily="$display"
                          fontWeight="600"
                          fontSize={14}
                          color={selected ? "$primaryText" : "$text"}
                        >
                          {referenceName("goal", gt.name)}
                        </Text>
                        {gt.description ? (
                          <Text
                            fontFamily="$body"
                            fontSize={12}
                            color="$text3"
                            marginTop={2}
                          >
                            {referenceName(
                              "goalDescription",
                              gt.name,
                              gt.description,
                            )}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            )}
          </View>
        )}

        <View gap={8}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
          >
            {t("train:goals.sheet.targetDate")}
          </Text>
          <TextInput
            value={targetDate}
            onChangeText={setTargetDate}
            placeholder={t("train:goals.sheet.datePlaceholder")}
            placeholderTextColor={color.$text3}
            autoCapitalize="none"
            autoCorrect={false}
            testID="goal-sheet-target-date"
            style={{
              height: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: pick(color.$surface3, color.$border2),
              backgroundColor: color.$surface2,
              paddingHorizontal: 14,
              color: color.$text,
              fontSize: 14,
            }}
          />
        </View>

        {error ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            testID="goal-sheet-error"
          >
            {t(ERRORS[error])}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="primary"
          disabled={!canSave}
          onPress={handleSave}
          testID="goal-sheet-submit"
        >
          {submitting
            ? isEdit
              ? t("train:goals.sheet.saving")
              : t("train:goals.sheet.adding")
            : isEdit
              ? t("train:goals.sheet.save")
              : t("train:goals.sheet.add")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
