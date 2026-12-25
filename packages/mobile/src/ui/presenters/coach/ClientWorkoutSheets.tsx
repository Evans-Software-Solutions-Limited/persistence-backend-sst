import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { TextInput } from "@/ui/components/foundation/TextInput";
import {
  IconEdit,
  IconMinus,
  IconPlus,
  IconSearch,
  IconSwap,
  IconTrash,
} from "@/ui/components/icons";
import { NOTE_MAX } from "@/ui/forms/clientWorkoutForm";
import type { WorkoutChangeScope } from "@/domain/models/clientWorkout";
import type {
  AlsoSwapOption,
  SaveOption,
} from "@/domain/services/clientWorkoutView.service";
import { useT } from "@/ui/hooks/useT";
import {
  ChoiceRow,
  RoundButton,
  SheetLine,
  SheetTitle,
} from "./clientWorkoutParts";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-262: the three sheets over a client's workout. Pure.
 * - C14c `QuickEditSheet`: one exercise's sets, reps, rest and note.
 * - C14d `SwapExerciseSheet`: another exercise in its place.
 * - C14e `SaveChangeSheet`: who gets the change.
 */

const Sign = ({ children }: { children: string }) => (
  <Text fontFamily="$body" fontSize={16} color="$text">
    {children}
  </Text>
);

/** "+ Add set" and "− Remove set". */
function SetChip(p: {
  icon: ReactNode;
  text: string;
  /** Said by a screen reader, when it needs more than the text. */
  label?: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityLabel={p.label ?? p.text}
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
    >
      <View
        minHeight={44}
        paddingHorizontal={14}
        borderRadius={9999}
        borderWidth={1}
        borderColor="$border2"
        flexDirection="row"
        alignItems="center"
        gap={6}
        opacity={p.disabled ? 0.5 : 1}
      >
        {p.icon}
        <Text fontFamily="$body" fontWeight="600" fontSize={13} color="$text2">
          {p.text}
        </Text>
      </View>
    </Pressable>
  );
}

// ─── C14c ────────────────────────────────────────────────────────────────────

export type QuickEditSheetProps = {
  visible: boolean;
  onClose: () => void;
  exerciseName: string;
  /** "Last time 20 kg × 12, 8". */
  lastTime: string | null;
  /** "Sam: “Elbow was sore, stopped early.”" */
  clientNote: string | null;
  /** Reps per set: "12", or "8–10". */
  sets: { label: string; canStepDown: boolean; canStepUp: boolean }[];
  /** A timed exercise steps its seconds, not reps. */
  timed: boolean;
  canAddSet: boolean;
  /** "1:00". */
  rest: string;
  canRestDown: boolean;
  canRestUp: boolean;
  note: string;
  noteOpen: boolean;
  /** "Add a note for Sam". */
  noteLabel: string;
  canRemove: boolean;
  onStep: (set: number, delta: number) => void;
  onAddSet: () => void;
  onRemoveSet: () => void;
  onRest: (delta: number) => void;
  onSwapExercise: () => void;
  onOpenNote: () => void;
  onNote: (text: string) => void;
  onRemove: () => void;
};

export function QuickEditSheet(p: QuickEditSheetProps) {
  const { color } = usePalette();
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      height="tall"
      accent="trainer"
      contentPadding={{ top: 4, bottom: 28 }}
      testID="quick-edit-sheet"
      footer={
        <Btn
          tone="trainer"
          size="lg"
          full
          onPress={p.onClose}
          testID="quick-edit-sheet-done"
        >
          {t("done")}
        </Btn>
      }
    >
      <SheetTitle title={p.exerciseName} testID="quick-edit-sheet-title">
        {p.lastTime ? (
          <SheetLine testID="quick-edit-last-time">{p.lastTime}</SheetLine>
        ) : null}
        {p.clientNote ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$text2"
            testID="quick-edit-client-note"
          >
            {p.clientNote}
          </Text>
        ) : null}
      </SheetTitle>

      <View marginTop={10}>
        {p.sets.map((set, i) => (
          <View
            key={i}
            flexDirection="row"
            alignItems="center"
            gap={10}
            paddingVertical={5}
            borderBottomWidth={1}
            borderColor="$border"
            testID={`quick-edit-set-${i + 1}`}
          >
            <Text fontFamily="$mono" fontSize={13} color="$text3" minWidth={52}>
              {t("coach:quickEdit.set", { number: i + 1 })}
            </Text>
            <Text flex={1} fontFamily="$body" fontSize={13} color="$text3">
              {p.timed ? "" : t("coach:quickEdit.repsTitle")}
            </Text>
            <RoundButton
              label={t(
                p.timed
                  ? "coach:clientWorkout.lessTime"
                  : "coach:quickEdit.fewer",
                { number: i + 1 },
              )}
              onPress={() => p.onStep(i, -1)}
              disabled={!set.canStepDown}
              testID={`quick-edit-set-${i + 1}-minus`}
            >
              <Sign>−</Sign>
            </RoundButton>
            <Text
              fontFamily="$mono"
              fontWeight="700"
              fontSize={18}
              minWidth={30}
              textAlign="center"
              color="$text"
              testID={`quick-edit-set-${i + 1}-reps`}
            >
              {set.label}
            </Text>
            <RoundButton
              label={t(
                p.timed
                  ? "coach:clientWorkout.moreTime"
                  : "coach:quickEdit.more",
                { number: i + 1 },
              )}
              onPress={() => p.onStep(i, 1)}
              disabled={!set.canStepUp}
              testID={`quick-edit-set-${i + 1}-plus`}
            >
              <Sign>+</Sign>
            </RoundButton>
          </View>
        ))}
        <View
          flexDirection="row"
          flexWrap="wrap"
          alignItems="center"
          justifyContent="space-between"
          gap={8}
          paddingTop={14}
        >
          <View flexDirection="row" flexWrap="wrap" flexShrink={1} gap={8}>
            <SetChip
              icon={<IconPlus size={14} color={color.$text2} />}
              text={t("coach:quickEdit.addSet")}
              onPress={p.onAddSet}
              disabled={!p.canAddSet}
              testID="quick-edit-add-set"
            />
            {p.sets.length > 1 ? (
              <SetChip
                icon={<IconMinus size={14} color={color.$text2} />}
                text={t("coach:clientWorkout.removeSet")}
                label={t("coach:clientWorkout.removeSetNumber", {
                  number: p.sets.length,
                })}
                onPress={p.onRemoveSet}
                testID="quick-edit-remove-set"
              />
            ) : null}
          </View>
          <View
            flexDirection="row"
            alignItems="center"
            gap={8}
            marginLeft="auto"
          >
            <Text fontFamily="$body" fontSize={13} color="$text3">
              {t("coach:clientWorkout.restTitle")}
            </Text>
            <RoundButton
              label={t("coach:clientWorkout.lessRest")}
              onPress={() => p.onRest(-1)}
              disabled={!p.canRestDown}
              testID="quick-edit-rest-minus"
            >
              <Sign>−</Sign>
            </RoundButton>
            <Text
              fontFamily="$mono"
              fontWeight="700"
              fontSize={15}
              minWidth={38}
              textAlign="center"
              color="$text"
              testID="quick-edit-rest"
            >
              {p.rest}
            </Text>
            <RoundButton
              label={t("coach:clientWorkout.moreRest")}
              onPress={() => p.onRest(1)}
              disabled={!p.canRestUp}
              testID="quick-edit-rest-plus"
            >
              <Sign>+</Sign>
            </RoundButton>
          </View>
        </View>
      </View>

      <View marginTop={10}>
        <ActionRow
          icon={<IconSwap size={18} color={color.$accentTrainerText} />}
          label={t("coach:quickEdit.swapExercise")}
          onPress={p.onSwapExercise}
          testID="quick-edit-swap-exercise"
        />
        {p.noteOpen ? (
          <View
            paddingVertical={12}
            borderBottomWidth={1}
            borderColor="$border"
          >
            <TextInput
              value={p.note}
              onChangeText={p.onNote}
              placeholder={p.noteLabel}
              placeholderTextColor={color.$text3}
              accessibilityLabel={p.noteLabel}
              multiline
              maxLength={NOTE_MAX}
              testID="quick-edit-note"
              style={{
                minHeight: 72,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: color.$surface3,
                backgroundColor: color.$surface2,
                paddingHorizontal: 14,
                paddingVertical: 12,
                color: color.$text,
                fontSize: 15,
                textAlignVertical: "top",
              }}
            />
          </View>
        ) : (
          <ActionRow
            icon={<IconEdit size={18} color={color.$accentTrainerText} />}
            label={p.noteLabel}
            onPress={p.onOpenNote}
            testID="quick-edit-add-note"
          />
        )}
        <ActionRow
          icon={<IconTrash size={18} color={color.$errorText} />}
          label={t("coach:clientWorkout.remove")}
          danger
          disabled={!p.canRemove}
          onPress={p.onRemove}
          testID="quick-edit-remove"
        />
      </View>
    </BottomSheet>
  );
}

function ActionRow(p: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        minHeight={55}
        paddingVertical={12}
        borderBottomWidth={1}
        borderColor="$border"
        opacity={p.disabled ? 0.5 : 1}
      >
        {p.icon}
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color={p.danger ? "$errorText" : "$text"}
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

// ─── C14d ────────────────────────────────────────────────────────────────────

export type SwapChoice = {
  id: string;
  name: string;
  /** "Biceps · Dumbbell". */
  detail: string;
};

export type SwapExerciseSheetProps = {
  visible: boolean;
  onClose: () => void;
  exerciseName: string;
  query: string;
  onQuery: (text: string) => void;
  status: "loading" | "failed" | "ready";
  /** False while a search is showing instead of the close matches. */
  matches: boolean;
  choices: SwapChoice[];
  pickedId: string | null;
  onPick: (id: string) => void;
  onSwap: () => void;
  onRetry: () => void;
};

export function SwapExerciseSheet(p: SwapExerciseSheetProps) {
  const { color } = usePalette();
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      height="tall"
      accent="trainer"
      contentPadding={{ top: 4, bottom: 28 }}
      testID="swap-exercise-sheet"
      footer={
        <Btn
          tone="trainer"
          size="lg"
          full
          disabled={p.pickedId === null}
          onPress={p.onSwap}
          testID="swap-exercise-confirm"
        >
          {t("coach:quickEdit.swapExercise")}
        </Btn>
      }
    >
      <SheetTitle
        title={t("coach:clientWorkout.swapTitle", { name: p.exerciseName })}
        testID="swap-exercise-title"
      >
        <SheetLine>{t("coach:clientWorkout.carryOver")}</SheetLine>
      </SheetTitle>
      <View
        marginTop={14}
        flexDirection="row"
        alignItems="center"
        gap={10}
        minHeight={48}
        paddingHorizontal={14}
        borderRadius={12}
        borderWidth={1}
        borderColor="$border2"
        backgroundColor="$surface2"
      >
        <IconSearch size={16} color={color.$text3} />
        <TextInput
          value={p.query}
          onChangeText={p.onQuery}
          placeholder={t("coach:clientWorkout.searchAll")}
          placeholderTextColor={color.$text3}
          accessibilityLabel={t("coach:clientWorkout.searchAll")}
          autoCorrect={false}
          returnKeyType="search"
          testID="swap-exercise-search"
          style={{ flex: 1, minHeight: 46, color: color.$text, fontSize: 15 }}
        />
      </View>
      {p.matches && p.choices.length > 0 ? (
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={1.6}
          textTransform="uppercase"
          color="$text3"
          marginTop={16}
          accessibilityRole="header"
          testID="swap-exercise-matches"
        >
          {t("coach:clientWorkout.sameMuscles")}
        </Text>
      ) : null}
      {p.choices.length > 0 ? (
        <View accessibilityRole="radiogroup">
          {p.choices.map((c) => (
            <ChoiceRow
              key={c.id}
              kind="radio"
              on={p.pickedId === c.id}
              title={c.name}
              detail={c.detail}
              onPress={() => p.onPick(c.id)}
              testID={`swap-exercise-${c.id}`}
            />
          ))}
        </View>
      ) : p.status === "failed" ? (
        <View marginTop={16} gap={2} testID="swap-exercise-failed">
          <SheetLine>{t("account:swap.loadFailed")}</SheetLine>
          <Btn
            variant="ghost"
            tone="trainer"
            onPress={p.onRetry}
            testID="swap-exercise-retry"
          >
            {t("tryAgain")}
          </Btn>
        </View>
      ) : (
        <View marginTop={16}>
          <SheetLine testID={`swap-exercise-${p.status}`}>
            {p.status === "loading"
              ? t("loadingEllipsis")
              : t("train:workout.picker.none")}
          </SheetLine>
        </View>
      )}
    </BottomSheet>
  );
}

// ─── C14e ────────────────────────────────────────────────────────────────────

export type SaveChangeSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** "Cable curl becomes Incline DB curl". */
  summary: string;
  options: SaveOption[];
  scope: WorkoutChangeScope;
  onScope: (scope: WorkoutChangeScope) => void;
  /** Empty for "Everyone", which has no other workouts to swap in. */
  alsoSwap: AlsoSwapOption[];
  ticked: string[];
  onTick: (id: string) => void;
  /** Who hears about it. */
  note: string;
  saveLabel: string;
  saving: boolean;
  canSave: boolean;
  error: string | null;
  onSave: () => void;
};

export function SaveChangeSheet(p: SaveChangeSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      height="tall"
      accent="trainer"
      dismissible={!p.saving}
      contentPadding={{ top: 4, bottom: 28 }}
      testID="save-change-sheet"
      footer={
        <View gap={8}>
          {p.error ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$errorText"
              accessibilityRole="alert"
              testID="save-change-error"
            >
              {p.error}
            </Text>
          ) : null}
          <Btn
            tone="trainer"
            size="lg"
            full
            disabled={!p.canSave || p.saving}
            onPress={p.onSave}
            testID="save-change-save"
          >
            {p.saving ? t("coach:quickEdit.saving") : p.saveLabel}
          </Btn>
        </View>
      }
    >
      <SheetTitle
        title={t("coach:clientWorkout.save.title")}
        testID="save-change-title"
      >
        <SheetLine testID="save-change-summary">{p.summary}</SheetLine>
      </SheetTitle>
      <View accessibilityRole="radiogroup" marginTop={8}>
        {p.options.map((o, i) => (
          <ChoiceRow
            key={o.scope}
            kind="radio"
            on={p.scope === o.scope}
            title={o.title}
            detail={o.detail}
            disabled={!o.enabled || p.saving}
            last={i === p.options.length - 1 && p.alsoSwap.length === 0}
            onPress={() => p.onScope(o.scope)}
            testID={`save-change-${o.scope}`}
          />
        ))}
      </View>
      {p.alsoSwap.map((o) => (
        <ChoiceRow
          key={o.id}
          kind="checkbox"
          on={p.ticked.includes(o.id)}
          title={o.title}
          detail={o.detail}
          disabled={p.saving}
          last
          onPress={() => p.onTick(o.id)}
          testID={`save-change-also-${o.id}`}
        />
      ))}
      <View marginTop={6}>
        <SheetLine testID="save-change-note">{p.note}</SheetLine>
      </View>
    </BottomSheet>
  );
}
