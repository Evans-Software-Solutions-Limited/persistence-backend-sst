import { useState } from "react";
import { Text, View } from "@tamagui/core";
import { Controller, get, type UseFormReturn } from "react-hook-form";
import type { SentWorkout } from "@/domain/ports/onePhone.port";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { IconEdit, IconLock } from "@/ui/components/icons";
import { messageAt } from "@/shared/form";
import type { ReviewValues } from "@/ui/forms/onePhoneReviewForms";
import { reviewVolumeKg } from "@/ui/forms/onePhoneReviewForms";
import { volumeInUnit, type WeightUnit } from "@/shared/utils/units";
import { usePalette } from "@/ui/theme/ColourMode";
import { TogetherAthleteAvatar } from "../TogetherAthleteAvatar";
import { TogetherBtn } from "../TogetherBtn";
import { TogetherPill } from "../TogetherPill";
import {
  getDifficultyMessage,
  useDifficultyColours,
} from "../WorkoutRatingPresenter";
import {
  Footer,
  GhostBtn,
  Notice,
  RowTitle,
  Small,
  TimeChip,
  useHairline,
} from "./onePhoneKit";
import { duration, personNames, workoutWhen } from "./onePhoneCopy";
import { useT } from "@/ui/hooks/useT";
import { displayLocale } from "@/shared/utils/locale";

function Stat(p: { value: string; label: string; first?: boolean }) {
  const hairline = useHairline();
  return (
    <View
      flex={1}
      gap={2}
      paddingLeft={p.first ? 0 : 12}
      borderLeftWidth={p.first ? 0 : 1}
      borderColor={hairline}
    >
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={18}
        lineHeight={22}
        color="$text"
      >
        {p.value}
      </Text>
      <TableHead>{p.label}</TableHead>
    </View>
  );
}
function TableHead(p: { children: string; center?: boolean; width?: number }) {
  return (
    <Text
      fontFamily="$display"
      fontWeight="600"
      fontSize={9.5}
      lineHeight={12}
      letterSpacing={1.2}
      textTransform="uppercase"
      color="$text3"
      width={p.width}
      textAlign={p.center ? "center" : undefined}
    >
      {p.children}
    </Text>
  );
}

/** One reps or weight cell: cyan outline while focused or once changed. */
function Cell(p: {
  value: string;
  edited: boolean;
  invalid: boolean;
  decimal?: boolean;
  disabled: boolean;
  label: string;
  onChange(value: string): void;
  onBlur(): void;
}) {
  const { color, wash } = usePalette();
  const [focused, setFocused] = useState(false);
  const lit = focused || p.edited;
  const outline = p.invalid
    ? color.$errorLine
    : lit
      ? color.$primaryLine
      : "transparent";
  return (
    <TextInput
      value={p.value}
      onChangeText={p.onChange}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        p.onBlur();
      }}
      editable={!p.disabled}
      selectTextOnFocus
      keyboardType={p.decimal ? "decimal-pad" : "number-pad"}
      accessibilityLabel={p.label}
      hitSlop={6}
      style={{
        width: 64,
        height: 32,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: outline,
        backgroundColor: lit ? wash("primary", 0.08) : color.$surface3,
        color: color.$text,
        fontFamily: "GeistMono_500Medium",
        fontSize: 14,
        textAlign: "center",
        padding: 0,
      }}
    />
  );
}

/** Canvas P6 and P10: the workout a partner logged for me, every set editable. */
export function SentWorkoutReviewPresenter(p: {
  detail: SentWorkout & { workout: NonNullable<SentWorkout["workout"]> };
  form: UseFormReturn<ReviewValues>;
  unit: WeightUnit;
  now: number;
  busy: boolean;
  notice?: string;
  onBack(): void;
  onChangeEffort(): void;
  onSave(): void;
  onSubscribe(): void;
  onDecline(): void;
}) {
  const { color } = usePalette();
  const hairline = useHairline();
  const difficulty = useDifficultyColours();
  const t = useT();
  const { detail, form, unit } = p;
  const { workout } = detail;
  const sender = personNames(detail.sender?.displayName);
  const values = form.watch();
  const { errors, dirtyFields } = form.formState;
  const effort = values.effort;
  const planned = new Map(
    workout.plan.exercises.map((e) => [e.planExerciseId, e.exerciseId]),
  );
  const swapped = new Map(
    workout.execution.exercises.map((e) => [
      e.planExerciseId,
      e.substituteExerciseId,
    ]),
  );
  const nameOf = (planExerciseId: string) => {
    const id = swapped.get(planExerciseId) ?? planned.get(planExerciseId);
    return (id && workout.exercises[id]?.name) || t("together:exercise");
  };
  const weightLabel =
    unit === "lb" ? t("together:unit.lb") : t("together:unit.kg");
  return (
    <ScreenShell
      template="pushed"
      onBack={p.onBack}
      backLabel={t("together:back.together")}
      testID="sent-workout-review"
    >
      <KeyboardAvoider style={{ flex: 1 }}>
        <KeyboardAwareScroll
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 8,
            paddingBottom: 24,
            gap: 10,
          }}
        >
          <View flexDirection="row" alignItems="center" gap={10}>
            <TogetherAthleteAvatar
              name={sender.full}
              avatarUrl={detail.sender?.avatarUrl}
              size={28}
            />
            <View flex={1}>
              <Small>
                {t("together:review.loggedBy", { name: sender.first })}
              </Small>
            </View>
            <TimeChip expiresAt={detail.expiresAt} now={p.now} />
          </View>
          <View gap={2}>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={30}
              lineHeight={36}
              letterSpacing={-1}
              color="$text"
              accessibilityRole="header"
            >
              {detail.workoutName}
            </Text>
            <Small>{workoutWhen(detail.startedAt, detail.completedAt)}</Small>
          </View>
          {!detail.canSave && (
            <View
              flexDirection="row"
              gap={10}
              padding={12}
              borderRadius={12}
              borderWidth={1}
              borderColor="$border2"
              backgroundColor="$surface"
              testID="sent-workout-access-ended"
            >
              <IconLock size={16} color={color.$text2} strokeWidth={1.75} />
              <Text
                flex={1}
                fontFamily="$body"
                fontSize={12.5}
                lineHeight={18}
                color="$text2"
              >
                {t("together:review.accessEnded")}
              </Text>
            </View>
          )}
          <View
            flexDirection="row"
            paddingVertical={10}
            borderTopWidth={1}
            borderBottomWidth={1}
            borderColor={hairline}
          >
            <Stat
              first
              value={duration(detail.startedAt, detail.completedAt)}
              label={t("together:onePhone.time")}
            />
            <Stat
              value={volumeInUnit(
                reviewVolumeKg(values, unit),
                unit,
              ).toLocaleString(displayLocale("en-GB"))}
              label={t("together:onePhone.volume", { unit: weightLabel })}
            />
            <Stat
              value={String(values.exercises.length)}
              label={t("together:onePhone.exercises")}
            />
          </View>
          <View
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={10}
            borderTopWidth={1}
            borderBottomWidth={1}
            borderColor={hairline}
          >
            {effort !== null && (
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={26}
                style={{ color: difficulty(effort).text }}
                testID="sent-workout-effort"
              >
                {String(effort)}
              </Text>
            )}
            <View flex={1} gap={2}>
              <RowTitle>
                {effort === null
                  ? t("together:review.effort")
                  : t("together:review.effortIs", {
                      effort: getDifficultyMessage(effort),
                    })}
              </RowTitle>
              {effort !== null && (
                <Small>
                  {dirtyFields.effort
                    ? t("together:review.edited")
                    : t("together:review.ratedOn", { name: sender.first })}
                </Small>
              )}
            </View>
            <TogetherPill
              icon={<IconEdit size={14} strokeWidth={1.75} />}
              onPress={p.onChangeEffort}
              disabled={p.busy}
              accessibilityLabel={t("together:review.changeEffort")}
            >
              {t("together:change")}
            </TogetherPill>
          </View>
          {values.exercises.map((exercise, i) => {
            const name = nameOf(exercise.planExerciseId);
            const count = exercise.sets.length;
            return (
              <View
                key={exercise.planExerciseId}
                gap={6}
                paddingTop={12}
                borderTopWidth={1}
                borderColor={hairline}
              >
                <View
                  flexDirection="row"
                  justifyContent="space-between"
                  alignItems="baseline"
                  gap={12}
                >
                  <View flex={1}>
                    <RowTitle>{name}</RowTitle>
                  </View>
                  <Small>{t("together:count.sets", { count })}</Small>
                </View>
                <View flexDirection="row" gap={8}>
                  <View flex={1}>
                    <TableHead>{t("together:review.set")}</TableHead>
                  </View>
                  <TableHead center width={64}>
                    {t("together:review.reps")}
                  </TableHead>
                  <TableHead center width={64}>
                    {weightLabel}
                  </TableHead>
                </View>
                {exercise.sets.map((set, j) => {
                  const base = `exercises.${i}.sets.${j}` as const;
                  const repsEdited = !!get(dirtyFields, `${base}.reps`);
                  const weightEdited = !!get(dirtyFields, `${base}.weight`);
                  const repsError = messageAt(errors, `${base}.reps`);
                  const weightError = messageAt(errors, `${base}.weight`);
                  return (
                    <View key={set.setId} gap={4}>
                      <View flexDirection="row" alignItems="center" gap={8}>
                        <Text
                          width={28}
                          fontFamily="$mono"
                          fontWeight="500"
                          fontSize={13}
                          color="$text2"
                        >
                          {String(j + 1)}
                        </Text>
                        <View flex={1}>
                          {(repsEdited || weightEdited) && (
                            <Small>{t("together:review.edited")}</Small>
                          )}
                        </View>
                        <Controller
                          control={form.control}
                          name={`${base}.reps`}
                          render={({ field }) => (
                            <Cell
                              value={field.value}
                              onChange={field.onChange}
                              onBlur={field.onBlur}
                              edited={repsEdited}
                              invalid={!!repsError}
                              disabled={p.busy}
                              label={t("together:review.repsLabel", {
                                exercise: name,
                                number: j + 1,
                              })}
                            />
                          )}
                        />
                        <Controller
                          control={form.control}
                          name={`${base}.weight`}
                          render={({ field }) => (
                            <Cell
                              value={field.value}
                              onChange={field.onChange}
                              onBlur={field.onBlur}
                              edited={weightEdited}
                              invalid={!!weightError}
                              decimal
                              disabled={p.busy}
                              label={t("together:review.weightLabel", {
                                exercise: name,
                                number: j + 1,
                                unit: weightLabel.toLowerCase(),
                              })}
                            />
                          )}
                        />
                      </View>
                      <Notice>{repsError ?? weightError}</Notice>
                    </View>
                  );
                })}
              </View>
            );
          })}
        </KeyboardAwareScroll>
        <Footer>
          <Notice>{p.notice}</Notice>
          {detail.canSave ? (
            <TogetherBtn
              onPress={p.onSave}
              disabled={p.busy}
              testID="sent-workout-save"
            >
              {t("together:review.accept")}
            </TogetherBtn>
          ) : (
            <TogetherBtn
              onPress={p.onSubscribe}
              disabled={p.busy}
              testID="sent-workout-subscribe"
            >
              {t("together:review.subscribe")}
            </TogetherBtn>
          )}
          <GhostBtn
            onPress={p.onDecline}
            disabled={p.busy}
            testID="sent-workout-decline"
          >
            {t("together:review.dontSave")}
          </GhostBtn>
        </Footer>
      </KeyboardAvoider>
    </ScreenShell>
  );
}
