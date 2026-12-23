import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { IconChevronR, IconPlus, IconSwap } from "@/ui/components/icons";
import type {
  ApplyOption,
  ApplyScope,
} from "@/domain/services/coachQuickEdit.service";
import { useT } from "@/ui/hooks/useT";

/**
 * C5d (PER-214): the coach's Quick edit of a client's Next workout, and C5e,
 * the sheet that changes one exercise and decides how far the change goes.
 * Pure: the container owns the reads, the react-hook-form and the saves.
 *
 * The eyebrow reads "SAM PATEL · NEXT" where the canvas draws "· THU 07:00"
 * (no dates on assigned programme work).
 */

export type QuickEditRow = {
  key: string;
  name: string;
  /** "4 sets · 8, 6, 6, 5 reps · 2:30 rest". */
  line: string;
};

export type CoachQuickEditPresenterProps = {
  status: "loading" | "error" | "empty" | "ready";
  /** "Sam Patel" (eyebrow, upper-cased by style). */
  clientName: string;
  workoutName: string;
  /** "Lean bulk · week 6 · 7 exercises · ~55 min". */
  line: string;
  rows: QuickEditRow[];
  /** Index of the row being edited (highlighted), if any. */
  activeIndex: number | null;
  /** A save that only partly applied, said plainly (amber). */
  notice?: string | null;
  onBack: () => void;
  onDone: () => void;
  onRetry: () => void;
  onOpenExercise: (index: number) => void;
  onSwapExercise: (index: number) => void;
  onAddExercise: () => void;
  /** The C5e sheet, mounted by the container. */
  sheet?: React.ReactNode;
};

export function CoachQuickEditPresenter(p: CoachQuickEditPresenterProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <ScreenShell
      template="pushed"
      title={t("coach:quickEdit.title")}
      onBack={p.onBack}
      backLabel={t("coach:quickEdit.back")}
      backTestID="coach-quick-edit-back"
      action={
        <HeaderTextButton
          label={t("done")}
          tone="trainer"
          onPress={p.onDone}
          testID="coach-quick-edit-done"
        />
      }
      testID="coach-quick-edit"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: insets.bottom + 40,
        }}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$accentTrainer"
          testID="coach-quick-edit-eyebrow"
        >
          {t("coach:quickEdit.clientNext", { name: p.clientName })}
        </Text>
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={28}
          lineHeight={34}
          letterSpacing={-1}
          color="$text"
          accessibilityRole="header"
          marginTop={4}
        >
          {p.workoutName}
        </Text>
        {p.line ? (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            marginTop={4}
            testID="coach-quick-edit-line"
          >
            {p.line}
          </Text>
        ) : null}
        {p.notice ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$warning"
            marginTop={12}
            accessibilityRole="alert"
            testID="coach-quick-edit-notice"
          >
            {p.notice}
          </Text>
        ) : null}

        {p.status === "loading" ? (
          <Text fontFamily="$body" fontSize={13} color="$text3" marginTop={16}>
            {t("coach:quickEdit.loading")}
          </Text>
        ) : p.status === "error" ? (
          <View gap={6} marginTop={16} testID="coach-quick-edit-error">
            <Text fontFamily="$body" fontSize={13} color="$text2">
              {t("coach:quickEdit.loadFailed")}
            </Text>
            <Pressable
              onPress={p.onRetry}
              accessibilityRole="button"
              hitSlop={12}
              testID="coach-quick-edit-retry"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$accentTrainer"
              >
                {t("tryAgain")}
              </Text>
            </Pressable>
          </View>
        ) : p.status === "empty" ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text2"
            marginTop={16}
            testID="coach-quick-edit-empty"
          >
            {t("coach:quickEdit.allDone")}
          </Text>
        ) : (
          <View marginTop={10}>
            {p.rows.map((row, i) => (
              <ExerciseRow
                key={row.key}
                index={i}
                row={row}
                active={p.activeIndex === i}
                onOpen={() => p.onOpenExercise(i)}
                onSwap={() => p.onSwapExercise(i)}
              />
            ))}
            <Pressable
              onPress={p.onAddExercise}
              accessibilityRole="button"
              testID="coach-quick-edit-add"
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={4}
                paddingTop={12}
              >
                <IconPlus size={14} color="#A78BFA" />
                <Text
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={13}
                  lineHeight={18}
                  color="$accentTrainer"
                >
                  {t("coach:quickEdit.addExercise")}
                </Text>
              </View>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {p.sheet ?? null}
    </ScreenShell>
  );
}

function ExerciseRow({
  index,
  row,
  active,
  onOpen,
  onSwap,
}: {
  index: number;
  row: QuickEditRow;
  active: boolean;
  onOpen: () => void;
  onSwap: () => void;
}) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      borderBottomWidth={1}
      borderColor="$border"
      marginHorizontal={active ? -20 : 0}
      paddingHorizontal={active ? 20 : 0}
      backgroundColor={active ? "rgba(167,139,250,0.08)" : "transparent"}
      testID={`coach-quick-edit-row-${index}`}
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t("coach:quickEdit.editRow", {
          name: row.name,
          line: row.line,
        })}
        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}
        testID={`coach-quick-edit-row-${index}-open`}
      >
        <Text fontFamily="$mono" fontSize={12} color="$text4" width={18}>
          {index + 1}
        </Text>
        <View flex={1} minWidth={0} gap={2}>
          <Text
            fontFamily="$body"
            fontWeight="500"
            fontSize={15}
            lineHeight={20}
            color="$text"
            numberOfLines={1}
          >
            {row.name}
          </Text>
          <Text
            fontFamily="$mono"
            fontSize={12}
            lineHeight={16}
            color="$text3"
            numberOfLines={1}
          >
            {row.line}
          </Text>
        </View>
      </Pressable>
      <IconButton
        label={t("coach:quickEdit.swapRow", { name: row.name })}
        onPress={onSwap}
        size={36}
        testID={`coach-quick-edit-row-${index}-swap`}
      >
        <IconSwap size={14} color="#F4F4F8" />
      </IconButton>
    </View>
  );
}

function IconButton({
  label,
  onPress,
  size,
  disabled,
  children,
  testID,
}: {
  label: string;
  onPress: () => void;
  size: number;
  disabled?: boolean;
  children: React.ReactNode;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={6}
      testID={testID}
    >
      <View
        width={size}
        height={size}
        borderRadius={9999}
        backgroundColor="rgba(255,255,255,0.06)"
        borderWidth={1}
        borderColor="rgba(255,255,255,0.08)"
        alignItems="center"
        justifyContent="center"
        opacity={disabled ? 0.4 : 1}
      >
        {children}
      </View>
    </Pressable>
  );
}

// ─── C5e ─────────────────────────────────────────────────────────────────────

export type QuickEditSheetProps = {
  visible: boolean;
  onClose: () => void;
  exerciseName: string;
  /** "Sam sets the weight". */
  subline: string;
  reps: number[];
  /** "2:30", or null with no rest set. */
  rest: string | null;
  onStep: (set: number, delta: number) => void;
  onAddSet: () => void;
  onSameReps: () => void;
  onSwapExercise: () => void;
  options: ApplyOption[];
  scope: ApplyScope;
  onScope: (scope: ApplyScope) => void;
  onSave: () => void;
  canSave: boolean;
  saving: boolean;
  error: string | null;
};

export function QuickEditSheet(p: QuickEditSheetProps) {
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
        <View gap={8}>
          {p.error ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$error"
              testID="quick-edit-sheet-error"
            >
              {p.error}
            </Text>
          ) : null}
          <Pressable
            onPress={p.onSave}
            disabled={!p.canSave || p.saving}
            accessibilityRole="button"
            accessibilityState={{ disabled: !p.canSave || p.saving }}
            testID="quick-edit-sheet-save"
          >
            <View
              height={52}
              borderRadius={14}
              backgroundColor="$accentTrainer"
              alignItems="center"
              justifyContent="center"
              opacity={!p.canSave || p.saving ? 0.5 : 1}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={15}
                color="$accentTrainerInk"
              >
                {p.saving
                  ? t("coach:quickEdit.saving")
                  : t("coach:quickEdit.saveChange")}
              </Text>
            </View>
          </Pressable>
        </View>
      }
    >
      <View gap={8}>
        <View gap={4}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={20}
            lineHeight={26}
            color="$text"
            accessibilityRole="header"
            testID="quick-edit-sheet-title"
          >
            {p.exerciseName}
          </Text>
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {p.subline}
          </Text>
        </View>

        <View>
          {p.reps.map((reps, i) => (
            <View
              key={i}
              flexDirection="row"
              alignItems="center"
              gap={10}
              paddingVertical={6}
              borderBottomWidth={1}
              borderColor="$border"
              testID={`quick-edit-set-${i + 1}`}
            >
              <Text fontFamily="$mono" fontSize={12} color="$text3" width={44}>
                {t("coach:quickEdit.set", { number: i + 1 })}
              </Text>
              <Text flex={1} fontFamily="$body" fontSize={12} color="$text3">
                {t("coach:quickEdit.repsTitle")}
              </Text>
              <IconButton
                label={t("coach:quickEdit.fewer", { number: i + 1 })}
                onPress={() => p.onStep(i, -1)}
                size={32}
                disabled={reps <= 1}
                testID={`quick-edit-set-${i + 1}-minus`}
              >
                <Text fontFamily="$body" fontSize={16} color="$text">
                  −
                </Text>
              </IconButton>
              <Text
                fontFamily="$mono"
                fontWeight="700"
                fontSize={16}
                width={26}
                textAlign="center"
                color="$text"
                testID={`quick-edit-set-${i + 1}-reps`}
              >
                {reps}
              </Text>
              <IconButton
                label={t("coach:quickEdit.more", { number: i + 1 })}
                onPress={() => p.onStep(i, 1)}
                size={32}
                disabled={reps >= 100}
                testID={`quick-edit-set-${i + 1}-plus`}
              >
                <Text fontFamily="$body" fontSize={16} color="$text">
                  +
                </Text>
              </IconButton>
            </View>
          ))}
          <View flexDirection="row" alignItems="center" gap={8} paddingTop={8}>
            <Chip
              onPress={p.onAddSet}
              disabled={p.reps.length >= 20}
              testID="quick-edit-add-set"
            >
              <IconPlus size={14} color="#C2C2CE" />
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$text2"
              >
                {t("coach:quickEdit.addSet")}
              </Text>
            </Chip>
            <Chip onPress={p.onSameReps} testID="quick-edit-same-reps">
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color="$text2"
              >
                {t("coach:quickEdit.sameReps")}
              </Text>
            </Chip>
            <View flex={1} />
            {p.rest ? (
              <Text
                fontFamily="$mono"
                fontSize={12}
                color="$text3"
                testID="quick-edit-rest"
              >
                {t("coach:quickEdit.rest", { time: p.rest })}
              </Text>
            ) : null}
          </View>
        </View>

        <Pressable
          onPress={p.onSwapExercise}
          accessibilityRole="button"
          testID="quick-edit-swap-exercise"
        >
          <View
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={12}
            borderBottomWidth={1}
            borderColor="$border"
          >
            <IconSwap size={18} color="#A78BFA" />
            <View flex={1} gap={2}>
              <Text
                fontFamily="$body"
                fontWeight="500"
                fontSize={15}
                lineHeight={20}
                color="$text"
              >
                {t("coach:quickEdit.swapExercise")}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={16}
                color="$text3"
              >
                {t("coach:quickEdit.sameMuscles")}
              </Text>
            </View>
            <IconChevronR size={16} color="#5C5C68" />
          </View>
        </Pressable>

        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$text3"
          marginTop={6}
        >
          {t("coach:quickEdit.applyTo")}
        </Text>
        <View gap={6} accessibilityRole="radiogroup">
          {p.options.map((o) => {
            const on = p.scope === o.scope;
            return (
              <Pressable
                key={o.scope}
                onPress={() => p.onScope(o.scope)}
                disabled={!o.enabled}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: !o.enabled }}
                accessibilityLabel={`${o.title}, ${o.detail}`}
                testID={`quick-edit-scope-${o.scope}`}
              >
                <View
                  flexDirection="row"
                  alignItems="center"
                  gap={10}
                  testID={`quick-edit-scope-${o.scope}-card`}
                  padding={12}
                  borderRadius={12}
                  borderWidth={1}
                  borderColor={on ? "$accentTrainer" : "rgba(255,255,255,0.08)"}
                  backgroundColor={on ? "$accentTrainerDim" : "transparent"}
                  opacity={o.enabled ? 1 : 0.5}
                >
                  <View
                    width={18}
                    height={18}
                    borderRadius={9999}
                    borderWidth={2}
                    borderColor={on ? "$accentTrainer" : "$text4"}
                    alignItems="center"
                    justifyContent="center"
                  >
                    {on ? (
                      <View
                        width={8}
                        height={8}
                        borderRadius={9999}
                        backgroundColor="$accentTrainer"
                      />
                    ) : null}
                  </View>
                  <View flex={1}>
                    <Text
                      fontFamily="$body"
                      fontWeight="600"
                      fontSize={14}
                      color="$text"
                    >
                      {o.title}
                    </Text>
                    <Text fontFamily="$body" fontSize={12} color="$text3">
                      {o.detail}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}

function Chip({
  onPress,
  disabled,
  children,
  testID,
}: {
  onPress: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
    >
      <View
        height={32}
        paddingHorizontal={13}
        borderRadius={9999}
        borderWidth={1}
        borderColor="$border2"
        backgroundColor="$surface"
        flexDirection="row"
        alignItems="center"
        gap={6}
        opacity={disabled ? 0.5 : 1}
      >
        {children}
      </View>
    </Pressable>
  );
}
