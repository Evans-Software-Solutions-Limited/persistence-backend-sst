import type { Translate } from "@persistence/i18n";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useState } from "react";
import { Pressable } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { Card } from "@/ui/components/foundation/Card";
import { IconBtn } from "@/ui/components/foundation/IconBtn";
import { Pill } from "@/ui/components/foundation/Pill";
import { Segmented } from "@/ui/components/foundation/Segmented";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import {
  IconChevronD,
  IconChevronUp,
  IconPlus,
  IconTrash,
} from "@/ui/components/icons";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import type { ApiError } from "@/shared/errors";
import type { ProgramAssignmentEntry } from "@/domain/models/program";
import { parseTypedInteger } from "@/shared/utils/typed-number";
import { useT } from "@/ui/hooks/useT";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";

/**
 * <ProgramEditorPresenter> — create/edit a programme (specs/19-programs
 * STORY-001). No prototype screen exists for the editor (audit-confirmed), so
 * this is a clean, on-brand composition of the foundation primitives per the
 * spec's field list — NOT a re-skin of an existing screen.
 *
 * Metadata (name, description, Fixed-weeks|Ongoing duration, days/wk stepper) →
 * the ordered workout cycle (add via picker, up/down reorder, remove,
 * duplicates allowed) → (edit mode) the assigned-clients list + "Assign to
 * client" CTA. A "changes apply to future weeks" note surfaces the v1
 * materialisation policy (AC 1.4).
 *
 * Pure presentational: all form state + async are owned by the container; the
 * only local state here is the workout-picker sheet's open flag (view state,
 * mirroring ClientsListPresenter's legend toggle).
 */

const useStyles = themedStyles(({ color }) => ({
  input: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: color.$surface3,
    backgroundColor: color.$surface2,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: color.$text,
    fontSize: 14,
  },
}));

export type EditorWorkout = { workoutId: string; name: string };

export type ProgramEditorPresenterProps = {
  mode: "create" | "edit";
  name: string;
  onNameChange: (v: string) => void;
  description: string;
  onDescriptionChange: (v: string) => void;
  durationMode: "fixed" | "ongoing";
  onDurationModeChange: (m: "fixed" | "ongoing") => void;
  /** Weeks when durationMode === "fixed". */
  durationWeeks: number;
  onDurationWeeksChange: (n: number) => void;
  daysPerWeek: number;
  onDaysPerWeekChange: (n: number) => void;

  workouts: EditorWorkout[];
  onMoveWorkout: (index: number, dir: -1 | 1) => void;
  onRemoveWorkout: (index: number) => void;
  /** The coach's own workouts (+ public) for the add picker. */
  availableWorkouts: { id: string; name: string }[];
  onAddWorkout: (id: string, name: string) => void;

  /** Edit mode only. */
  assignments?: ProgramAssignmentEntry[];
  onAssignClient?: () => void;

  onSave: () => void;
  saving: boolean;
  saveError?: string | null;
  canSave: boolean;

  onDelete?: () => void;
  deleting?: boolean;

  onBack: () => void;
  /** Edit-mode initial detail fetch. */
  isLoading?: boolean;
  loadError?: ApiError | null;
  onRetryLoad?: () => void;
  testID?: string;
};

function SectionLabel({ children }: { children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontSize={10.5}
      fontWeight="600"
      letterSpacing={1.7}
      textTransform="uppercase"
      color="$text3"
    >
      {children}
    </Text>
  );
}

function Stepper({
  value,
  min,
  max,
  onChange,
  testID,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  testID?: string;
}) {
  const step = (delta: number) => {
    const next = Math.min(max, Math.max(min, value + delta));
    if (next !== value) onChange(next);
  };
  return (
    <View flexDirection="row" alignItems="center" gap={12} testID={testID}>
      <StepBtn
        label="−"
        disabled={value <= min}
        onPress={() => step(-1)}
        testID={`${testID}-dec`}
      />
      <Text
        fontFamily="$mono"
        fontSize={16}
        fontWeight="700"
        color="$text"
        minWidth={24}
        textAlign="center"
      >
        {value}
      </Text>
      <StepBtn
        label="+"
        disabled={value >= max}
        onPress={() => step(1)}
        testID={`${testID}-inc`}
      />
    </View>
  );
}

function StepBtn({
  label,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const t = useT();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={
        label === "+"
          ? t("coachTools:programmeEditor.increase")
          : t("coachTools:programmeEditor.decrease")
      }
      testID={testID}
      style={({ pressed }) => ({
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <View
        width={34}
        height={34}
        borderRadius={10}
        borderWidth={1}
        borderColor="$border2"
        backgroundColor="$surface2"
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$display"
          fontSize={20}
          fontWeight="700"
          color="$text2"
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/** A stored assignment status, as the pill shows it. */
function statusLabel(status: string, t: Translate): string {
  switch (status) {
    case "assigned":
    case "started":
    case "completed":
    case "skipped":
      return t(`coachTools:programmeEditor.status.${status}`);
    default:
      return status.toUpperCase();
  }
}

export function ProgramEditorPresenter(props: ProgramEditorPresenterProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  const {
    mode,
    name,
    onNameChange,
    description,
    onDescriptionChange,
    durationMode,
    onDurationModeChange,
    durationWeeks,
    onDurationWeeksChange,
    daysPerWeek,
    onDaysPerWeekChange,
    workouts,
    onMoveWorkout,
    onRemoveWorkout,
    availableWorkouts,
    onAddWorkout,
    assignments = [],
    onAssignClient,
    onSave,
    saving,
    saveError,
    canSave,
    onDelete,
    deleting,
    onBack,
    isLoading,
    loadError,
    onRetryLoad,
    testID,
  } = props;

  const [pickerOpen, setPickerOpen] = useState(false);

  const shell = {
    template: "pushed",
    title:
      mode === "create"
        ? t("coachTools:library.newProgramme")
        : t("coachTools:programmeEditor.edit"),
    onBack,
    backTestID: "program-editor-back",
  } as const;

  if (isLoading) {
    return (
      <ScreenShell {...shell} testID="program-editor-loader">
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }
  if (loadError) {
    return (
      <ScreenShell {...shell} testID="program-editor-error">
        <ErrorState
          message={t("coachTools:programme.couldntLoadOne")}
          onRetry={onRetryLoad ?? onBack}
        />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell {...shell} testID={testID}>
      <KeyboardAwareScroll
        testID="program-editor-scroll"
        contentContainerStyle={{
          paddingTop: 12,
          paddingBottom: 160,
          paddingHorizontal: 16,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View gap={16}>
          {/* Metadata. */}
          <View gap={8}>
            <SectionLabel>{t("coachTools:programmeEditor.name")}</SectionLabel>
            <TextInput
              value={name}
              onChangeText={onNameChange}
              placeholder={t("coachTools:programmeEditor.namePlaceholder")}
              placeholderTextColor={color.$text3}
              testID="program-name"
              style={styles.input}
            />
          </View>

          <View gap={8}>
            <SectionLabel>
              {t("coachTools:programmeEditor.description")}
            </SectionLabel>
            <TextInput
              value={description}
              onChangeText={onDescriptionChange}
              placeholder={t(
                "coachTools:programmeEditor.descriptionPlaceholder",
              )}
              placeholderTextColor={color.$text3}
              multiline
              testID="program-description"
              style={styles.input}
            />
          </View>

          <View gap={8}>
            <SectionLabel>
              {t("coachTools:programmeEditor.duration")}
            </SectionLabel>
            <Segmented
              options={[
                {
                  value: "Fixed weeks",
                  label: t("coachTools:programmeEditor.fixedWeeks"),
                },
                { value: "Ongoing", label: t("coachTools:library.ongoing") },
              ]}
              value={durationMode === "fixed" ? "Fixed weeks" : "Ongoing"}
              onChange={(v) =>
                onDurationModeChange(v === "Fixed weeks" ? "fixed" : "ongoing")
              }
              accent="trainer"
              testID="program-duration-mode"
            />
            {durationMode === "fixed" ? (
              <View
                flexDirection="row"
                alignItems="center"
                gap={10}
                marginTop={4}
              >
                <TextInput
                  value={String(durationWeeks)}
                  onChangeText={(text) => {
                    const digits = text.replace(/[^0-9.,]/g, "");
                    onDurationWeeksChange(parseTypedInteger(digits) ?? 0);
                  }}
                  keyboardType="number-pad"
                  testID="program-duration-weeks"
                  style={[styles.input, { width: 80, textAlign: "center" }]}
                />
                <Text fontFamily="$body" fontSize={13} color="$text3">
                  {t("coachTools:programmeEditor.weeks")}
                </Text>
              </View>
            ) : (
              <Text
                fontFamily="$body"
                fontSize={12}
                color="$text3"
                marginTop={2}
              >
                {t("coachTools:programmeEditor.ongoingNote")}
              </Text>
            )}
          </View>

          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <SectionLabel>
              {t("coachTools:programmeEditor.daysPerWeek")}
            </SectionLabel>
            <Stepper
              value={daysPerWeek}
              min={1}
              max={7}
              onChange={onDaysPerWeekChange}
              testID="program-days"
            />
          </View>

          {/* Workout cycle. */}
          <View gap={8}>
            <View
              flexDirection="row"
              alignItems="center"
              justifyContent="space-between"
            >
              <SectionLabel>{t("coachTools:library.workouts")}</SectionLabel>
              <Text fontFamily="$body" fontSize={11} color="$text3">
                {t("coachTools:programmeEditor.cycle")}
              </Text>
            </View>

            {workouts.length === 0 ? (
              <Text fontFamily="$body" fontSize={13} color="$text3">
                {t("coachTools:programmeEditor.noWorkouts")}
              </Text>
            ) : (
              <View gap={8}>
                {workouts.map((w, i) => (
                  <Card
                    key={`${w.workoutId}-${i}`}
                    pad={12}
                    radius={12}
                    testID={`editor-workout-${i}`}
                  >
                    <View flexDirection="row" alignItems="center" gap={10}>
                      <Text
                        fontFamily="$mono"
                        fontSize={12}
                        color="$text3"
                        minWidth={20}
                      >
                        {i + 1}
                      </Text>
                      <Text
                        flex={1}
                        fontFamily="$display"
                        fontWeight="600"
                        fontSize={14}
                        color="$text"
                        numberOfLines={1}
                      >
                        {w.name}
                      </Text>
                      <IconBtn
                        icon={<IconChevronUp size={16} />}
                        tone="ghost"
                        size={30}
                        disabled={i === 0}
                        onPress={() => onMoveWorkout(i, -1)}
                        accessibilityLabel={t("coachTools:editor.moveUp")}
                        testID={`editor-workout-${i}-up`}
                      />
                      <IconBtn
                        icon={<IconChevronD size={16} />}
                        tone="ghost"
                        size={30}
                        disabled={i === workouts.length - 1}
                        onPress={() => onMoveWorkout(i, 1)}
                        accessibilityLabel={t("coachTools:editor.moveDown")}
                        testID={`editor-workout-${i}-down`}
                      />
                      <IconBtn
                        icon={<IconTrash size={16} />}
                        tone="ghost"
                        size={30}
                        onPress={() => onRemoveWorkout(i)}
                        accessibilityLabel={t(
                          "coachTools:programmeEditor.removeWorkout",
                        )}
                        testID={`editor-workout-${i}-remove`}
                      />
                    </View>
                  </Card>
                ))}
              </View>
            )}

            <Pressable
              onPress={() => setPickerOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={t("coachTools:programmeEditor.addWorkout")}
              testID="editor-add-workout"
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View
                paddingVertical={12}
                borderRadius={12}
                borderWidth={1.5}
                borderColor="$border2"
                alignItems="center"
                justifyContent="center"
                flexDirection="row"
                gap={8}
                style={{ borderStyle: "dashed" }}
              >
                <IconPlus
                  size={14}
                  strokeWidth={2.5}
                  color={color.$accentTrainerText}
                />
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={13}
                  color="$accentTrainerText"
                >
                  {t("coachTools:programmeEditor.addWorkout")}
                </Text>
              </View>
            </Pressable>

            <Text fontFamily="$body" fontSize={11} color="$text3">
              {t("coachTools:programmeEditor.futureOnly")}
            </Text>
          </View>

          {/* Assignments (edit mode). */}
          {mode === "edit" ? (
            <View gap={8}>
              <SectionLabel>
                {t("coachTools:programmeEditor.clients")}
              </SectionLabel>
              {assignments.length === 0 ? (
                <Text fontFamily="$body" fontSize={13} color="$text3">
                  {t("coachTools:programmeEditor.notAssigned")}
                </Text>
              ) : (
                <View gap={8}>
                  {assignments.map((a) => (
                    <Card
                      key={a.id}
                      pad={12}
                      radius={12}
                      testID={`editor-assignment-${a.id}`}
                    >
                      <View flexDirection="row" alignItems="center" gap={10}>
                        <Text
                          flex={1}
                          fontFamily="$display"
                          fontWeight="600"
                          fontSize={14}
                          color="$text"
                          numberOfLines={1}
                        >
                          {a.clientName}
                        </Text>
                        <Text fontFamily="$mono" fontSize={12} color="$text3">
                          {a.endDate
                            ? t("coachTools:programmeEditor.week", {
                                week: a.currentWeek,
                              })
                            : t("coachTools:programmeEditor.weekOngoing", {
                                week: a.currentWeek,
                              })}
                        </Text>
                        <Pill
                          tone={
                            a.status === "assigned" || a.status === "started"
                              ? "success"
                              : "neutral"
                          }
                          size="xs"
                        >
                          {statusLabel(a.status, t)}
                        </Pill>
                      </View>
                    </Card>
                  ))}
                </View>
              )}
              <Btn
                variant="soft"
                tone="trainer"
                onPress={onAssignClient ?? (() => {})}
                testID="editor-assign-client"
              >
                {t("coachTools:programmeEditor.assignClient")}
              </Btn>
            </View>
          ) : null}

          {saveError ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$errorText"
              testID="program-save-error"
            >
              {saveError}
            </Text>
          ) : null}

          <Btn
            variant="filled"
            tone="trainer"
            disabled={!canSave || saving}
            onPress={onSave}
            testID="program-save"
          >
            {saving
              ? t("coachTools:common.saving")
              : mode === "create"
                ? t("coachTools:programmeEditor.create")
                : t("coachTools:programmeEditor.save")}
          </Btn>

          {mode === "edit" && onDelete ? (
            <Btn
              variant="ghost"
              tone="error"
              disabled={deleting}
              onPress={onDelete}
              testID="program-delete"
            >
              {deleting
                ? t("coachTools:programmeEditor.deleting")
                : t("coachTools:programmeEditor.delete")}
            </Btn>
          ) : null}
        </View>
      </KeyboardAwareScroll>

      {/* Workout picker. */}
      <BottomSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t("coachTools:programmeEditor.addAWorkout")}
        accent="trainer"
        height="default"
      >
        <View gap={8} testID="editor-workout-picker">
          {availableWorkouts.length === 0 ? (
            <Text fontFamily="$body" fontSize={13} color="$text3">
              {t("coachTools:programmeEditor.noneToAdd")}
            </Text>
          ) : (
            availableWorkouts.map((w) => (
              <Pressable
                key={w.id}
                onPress={() => {
                  onAddWorkout(w.id, w.name);
                  setPickerOpen(false);
                }}
                accessibilityRole="button"
                testID={`picker-workout-${w.id}`}
                style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
              >
                <View
                  padding={12}
                  borderRadius={12}
                  borderWidth={1}
                  borderColor="$border"
                  backgroundColor="$surface2"
                >
                  <Text
                    fontFamily="$display"
                    fontWeight="600"
                    fontSize={14}
                    color="$text"
                    numberOfLines={1}
                  >
                    {w.name}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </View>
      </BottomSheet>
    </ScreenShell>
  );
}
