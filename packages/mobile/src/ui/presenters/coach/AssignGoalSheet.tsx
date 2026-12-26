import { t } from "@persistence/i18n";
import { useCallback, useEffect, useState } from "react";
import { Pressable } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { useToneColours } from "@/ui/components/foundation/tones";
import { useAssignGoalSheet } from "@/state/assign-goal-sheet";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import type { GoalApiError, GoalType } from "@/domain/ports/api.port";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <AssignGoalSheet> — the coach assigns a new goal to a client or edits one it
 * previously assigned (M8 Coach Phase 5). Root-mounted; opened from Client
 * Detail with the client fixed.
 *
 *  - create mode (no `editGoal`): `POST /trainers/me/clients/:id/goals` — needs
 *    a `goalTypeId` + an optional target date.
 *  - edit mode (`editGoal` set): `PUT …/goals/:goalId` with the new target date
 *    / active state. The server enforces edit-own (403 `not_assigner`); the
 *    sheet only offers edit when `assignedByCoach`, and surfaces the 403
 *    gracefully if the server disagrees.
 *
 * Create mode fetches the shared `goal_types` catalog (`GET /goal-types`) on
 * open and renders it as a selectable list — the coach picks a goal type rather
 * than typing a UUID. Edit mode shows the existing goal title (goal type is
 * immutable once assigned) and only edits the target date.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Map a goal write/edit failure to friendly copy. Exported for testing. */
export function assignGoalErrorCopy(
  goalCode: GoalApiError["goalCode"] | undefined,
): string {
  switch (goalCode) {
    case "not_assigner":
      return t("coachTools:goal.notAssigner");
    case "goal_not_found":
      return t("coachTools:goal.gone");
    case "no_fields":
      return t("coachTools:goal.noFields");
    default:
      return t("coachTools:goal.couldntSave");
  }
}

export function AssignGoalSheet() {
  const tones = useToneColours();
  const { color } = usePalette();
  const t = useT();
  const open = useAssignGoalSheet((s) => s.open);
  const clientId = useAssignGoalSheet((s) => s.clientId);
  const editGoal = useAssignGoalSheet((s) => s.editGoal);
  const onSaved = useAssignGoalSheet((s) => s.onSaved);
  const closeSheet = useAssignGoalSheet((s) => s.closeSheet);
  const startSave = useCloseAfterSave(open, closeSheet);

  const { api } = useAdapters();

  const isEdit = editGoal !== null;

  const [goalTypeId, setGoalTypeId] = useState("");
  const [targetDate, setTargetDate] = useState("");
  // The failure, not its text, so the text follows the language.
  const [error, setError] = useState<GoalApiError | null>(null);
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

  // Load the goal-type catalog once per open, create mode only (edit mode keeps
  // the existing goal type). Kept in the sheet — it's a small static catalog, no
  // cache-first hook needed; a failure surfaces a retry, never a blank picker.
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

  const dateValid = targetDate === "" || ISO_DATE.test(targetDate);
  const createReady = isEdit || goalTypeId.trim() !== "";
  const canSave = clientId !== null && dateValid && createReady && !submitting;

  // The Save button is disabled unless `canSave` holds (client set, date
  // valid, create-mode goal-type present), so the handler trusts those
  // preconditions rather than re-validating them.
  const handleSave = useCallback(async () => {
    if (!canSave || clientId === null) return;
    setError(null);
    setSubmitting(true);
    const save = startSave();
    const targetDateArg = targetDate === "" ? undefined : targetDate;

    if (isEdit && editGoal) {
      const result = await api.updateClientGoal(clientId, editGoal.goalId, {
        targetDate: targetDateArg,
      });
      setSubmitting(false);
      if (result.ok) {
        onSaved?.();
        save.close();
        return;
      }
      setError(result.error);
      return;
    }

    const result = await api.assignClientGoal(clientId, {
      goalTypeId: goalTypeId.trim(),
      targetDate: targetDateArg,
    });
    setSubmitting(false);
    if (result.ok) {
      onSaved?.();
      save.close();
      return;
    }
    setError(result.error);
  }, [
    api,
    canSave,
    clientId,
    isEdit,
    editGoal,
    goalTypeId,
    targetDate,
    onSaved,
    startSave,
  ]);

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={isEdit ? t("coachTools:goal.edit") : t("coachTools:goal.assignA")}
      accent="trainer"
      height="default"
    >
      <View gap={16} testID="assign-goal-sheet">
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
              {t("coachTools:goal.goal")}
            </Text>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$text"
              testID="assign-goal-title"
            >
              {editGoal?.title}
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
              {t("coachTools:goal.type")}
            </Text>
            {loadingTypes ? (
              <View
                paddingVertical={20}
                alignItems="center"
                testID="assign-goal-types-loading"
              >
                <LoadingSpinner
                  size="sm"
                  color={tones.trainer.text}
                  accessibilityLabel={t("coachTools:goal.loadingTypes")}
                />
              </View>
            ) : typesError ? (
              <View gap={8} testID="assign-goal-types-error">
                <Text fontFamily="$body" fontSize={13} color="$text3">
                  {t("coachTools:goal.typesError")}
                </Text>
                <Btn
                  variant="soft"
                  tone="trainer"
                  size="sm"
                  onPress={() => void loadGoalTypes()}
                  testID="assign-goal-types-retry"
                >
                  {t("retry")}
                </Btn>
              </View>
            ) : goalTypes.length === 0 ? (
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text3"
                testID="assign-goal-types-empty"
              >
                {t("coachTools:goal.noTypes")}
              </Text>
            ) : (
              // Render the goal-type list as a plain (non-scrolling) column.
              // The enclosing <BottomSheet> already wraps its children in
              // gorhom's gesture-aware BottomSheetScrollView, so the whole
              // sheet scrolls. A nested raw RN ScrollView here fought the
              // sheet's pan-down-to-close gesture — dragging to scroll the
              // picker flicked the drawer. Letting the sheet own the single
              // scroll axis removes the conflict.
              <View gap={8} testID="assign-goal-types-list">
                {goalTypes.map((gt) => {
                  const selected = gt.id === goalTypeId;
                  return (
                    <Pressable
                      key={gt.id}
                      onPress={() => setGoalTypeId(gt.id)}
                      testID={`assign-goal-type-${gt.id}`}
                      accessibilityState={{ selected }}
                      style={{
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: selected
                          ? tones.trainer.line
                          : color.$surface3,
                        backgroundColor: selected
                          ? tones.trainer.dim
                          : color.$surface2,
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                      }}
                    >
                      <Text
                        fontFamily="$display"
                        fontWeight="600"
                        fontSize={14}
                        color={selected ? "$accentTrainerText" : "$text"}
                      >
                        {gt.name}
                      </Text>
                      {gt.description ? (
                        <Text
                          fontFamily="$body"
                          fontSize={12}
                          color="$text3"
                          marginTop={2}
                        >
                          {gt.description}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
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
            {t("coachTools:goal.targetDate")}
          </Text>
          <TextInput
            value={targetDate}
            onChangeText={setTargetDate}
            placeholder={t("coachTools:common.isoDate")}
            placeholderTextColor={color.$text3}
            autoCapitalize="none"
            autoCorrect={false}
            testID="assign-goal-target-date"
            style={{
              height: 44,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: color.$surface3,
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
            testID="assign-goal-error"
          >
            {assignGoalErrorCopy(error.goalCode)}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="trainer"
          disabled={!canSave}
          onPress={handleSave}
          testID="assign-goal-submit"
        >
          {submitting
            ? isEdit
              ? t("coachTools:common.saving")
              : t("coachTools:common.assigning")
            : isEdit
              ? t("coachTools:goal.save")
              : t("coachTools:goal.assign")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
