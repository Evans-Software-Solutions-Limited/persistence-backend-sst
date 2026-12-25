import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { Avatar, Pill } from "@/ui/components/foundation";
import { IconPlay, IconPlus, IconSwap } from "@/ui/components/icons";
import type { WorkoutRow } from "@/domain/services/clientWorkoutView.service";
import { useT } from "@/ui/hooks/useT";
import {
  useLineColours,
  RoundButton,
  TextLink,
  VersionPill,
} from "./clientWorkoutParts";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-262 (canvas C14b, C14f, C14k, C14l): a client's workout as their coach
 * opens and changes it. It grew from Quick edit (C5d), which opens this same
 * screen for the next workout. Pure: the container owns the reads, the form
 * and the save.
 *
 * Programme work has no dates, so the eyebrow reads "SAM PATEL · NEXT".
 */

export type AskedVM =
  | { kind: "message"; initials: string; lead: string; text: string }
  | {
      kind: "checkIn";
      initials: string;
      answers: { id: string; prompt: string; answer: string }[];
    };

export type WorkoutRowVM = WorkoutRow & {
  /** A refusal that names this exercise. */
  error: string | null;
};

export type CoachQuickEditPresenterProps = {
  status: "loading" | "problem" | "empty" | "ready";
  /** "Sam Patel · Next"; the name alone when it isn't their next. */
  eyebrow: string;
  workoutName: string;
  /** "Sam's version", when the client has their own. */
  versionLabel: string | null;
  /** "Lean bulk · week 6 · 7 exercises". */
  line: string;
  /** Why it couldn't be read, with what the coach can do about it. */
  problem: {
    title: string | null;
    text: string;
    action: { label: string; onPress: () => void } | null;
  } | null;
  /** What the client said, in view while the coach edits. */
  asked: AskedVM | null;
  /** Training now, offline, or changed on another device. */
  banner: {
    tone: "info" | "warning";
    text: string;
    action: { label: string; onPress: () => void } | null;
  } | null;
  /** How the client's version differs; the first line is a sentence. */
  versionLines: string[];
  /** Back to the Library copy; null when there is none to go back to. */
  onBackToLibrary: (() => void) | null;
  rows: WorkoutRowVM[];
  canSave: boolean;
  backLabel: string;
  onBack: () => void;
  onSave: () => void;
  onOpenExercise: (index: number) => void;
  onSwapExercise: (index: number) => void;
  onAddExercise: () => void;
  /** The coach runs this workout with the client; null while it can't start. */
  onStartSession: (() => void) | null;
  /** The sheets, mounted by the container. */
  sheet?: ReactNode;
};

export function CoachQuickEditPresenter(p: CoachQuickEditPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <ScreenShell
      template="pushed"
      title={t("coach:quickEdit.title")}
      onBack={p.onBack}
      backLabel={p.backLabel}
      backTestID="coach-quick-edit-back"
      action={
        p.status === "ready" ? (
          <HeaderTextButton
            label={t("coach:clientWorkout.save.action")}
            tone="trainer"
            disabled={!p.canSave}
            onPress={p.onSave}
            testID="coach-quick-edit-save"
          />
        ) : undefined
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
          color="$accentTrainerText"
          testID="coach-quick-edit-eyebrow"
        >
          {p.eyebrow}
        </Text>
        {p.workoutName ? (
          <View
            flexDirection="row"
            flexWrap="wrap"
            alignItems="center"
            columnGap={10}
            rowGap={4}
            marginTop={4}
          >
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={28}
              lineHeight={34}
              letterSpacing={-1}
              color="$text"
              flexShrink={1}
              accessibilityRole="header"
              testID="coach-quick-edit-name"
            >
              {p.workoutName}
            </Text>
            {p.versionLabel ? (
              <VersionPill testID="coach-quick-edit-version">
                {p.versionLabel}
              </VersionPill>
            ) : null}
          </View>
        ) : null}
        {p.line ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={18}
            color="$text3"
            marginTop={2}
            testID="coach-quick-edit-line"
          >
            {p.line}
          </Text>
        ) : null}
        {p.banner ? <Banner {...p.banner} /> : null}
        {p.asked ? <Asked {...p.asked} /> : null}
        {p.versionLines.length > 0 ? (
          <VersionLines lines={p.versionLines} onBack={p.onBackToLibrary} />
        ) : null}

        {p.status === "loading" ? (
          <Text fontFamily="$body" fontSize={13} color="$text3" marginTop={16}>
            {t("coach:quickEdit.loading")}
          </Text>
        ) : p.status === "problem" ? (
          p.problem ? (
            <Problem {...p.problem} />
          ) : null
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
          <View marginTop={4}>
            {p.rows.map((row, i) => (
              <ExerciseRow
                key={row.key}
                index={i}
                row={row}
                onOpen={() => p.onOpenExercise(i)}
                onSwap={() => p.onSwapExercise(i)}
              />
            ))}
            <View
              flexDirection="row"
              flexWrap="wrap"
              justifyContent="space-between"
              columnGap={16}
              marginTop={6}
            >
              <IconLink
                icon={<IconPlus size={14} color={color.$accentTrainerText} />}
                label={t("coach:quickEdit.addExercise")}
                onPress={p.onAddExercise}
                testID="coach-quick-edit-add"
              />
              {p.onStartSession ? (
                <IconLink
                  icon={<IconPlay size={14} color={color.$accentTrainerText} />}
                  label={t("coachTools:programme.startSession")}
                  onPress={p.onStartSession}
                  testID="coach-quick-edit-start"
                />
              ) : null}
            </View>
          </View>
        )}
      </ScrollView>
      {p.sheet ?? null}
    </ScreenShell>
  );
}

/** A violet text action with its icon. */
function IconLink(p: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable onPress={p.onPress} accessibilityRole="button" testID={p.testID}>
      <View flexDirection="row" alignItems="center" gap={6} minHeight={44}>
        {p.icon}
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          lineHeight={18}
          color="$accentTrainerText"
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

function Problem(p: NonNullable<CoachQuickEditPresenterProps["problem"]>) {
  return (
    <View gap={6} marginTop={16} testID="coach-quick-edit-problem">
      {p.title ? (
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={15}
          lineHeight={20}
          color="$text"
          accessibilityRole="header"
        >
          {p.title}
        </Text>
      ) : null}
      <Text fontFamily="$body" fontSize={13} lineHeight={18} color="$text2">
        {p.text}
      </Text>
      {p.action ? (
        <TextLink {...p.action} testID="coach-quick-edit-problem-action" />
      ) : null}
    </View>
  );
}

function Banner(p: NonNullable<CoachQuickEditPresenterProps["banner"]>) {
  const { color, pick, wash } = usePalette();
  const textColor =
    p.tone === "info"
      ? pick("#DDD6FE", color.$accentTrainerText)
      : pick("#FDE68A", color.$warningText);
  return (
    <View
      marginTop={12}
      paddingVertical={11}
      paddingHorizontal={14}
      borderRadius={12}
      backgroundColor={
        p.tone === "info" ? wash("accentTrainer", 0.12) : wash("warning", 0.1)
      }
      testID="coach-quick-edit-banner"
    >
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={13}
        lineHeight={19}
        color={textColor}
        accessibilityRole="alert"
      >
        {p.text}
      </Text>
      {p.action ? (
        <TextLink {...p.action} testID="coach-quick-edit-banner-action" />
      ) : null}
    </View>
  );
}

function Asked(p: AskedVM) {
  const { edge } = usePalette();
  return (
    <View
      flexDirection="row"
      alignItems={p.kind === "message" ? "center" : "flex-start"}
      gap={12}
      marginTop={12}
      paddingVertical={12}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor={edge("accentTrainer", 0.35)}
      testID="coach-quick-edit-asked"
    >
      <View accessibilityElementsHidden importantForAccessibility="no">
        <Avatar initials={p.initials} size={32} tone="trainer" />
      </View>
      <View flex={1} minWidth={0} gap={p.kind === "message" ? 1 : 8}>
        {p.kind === "message" ? (
          <>
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              color="$text3"
            >
              {p.lead}
            </Text>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={14}
              lineHeight={19}
              color="$text"
            >
              {p.text}
            </Text>
          </>
        ) : (
          p.answers.map((a) => (
            <View key={a.id}>
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={16}
                color="$text3"
              >
                {a.prompt}
              </Text>
              <Text
                fontFamily="$body"
                fontWeight="500"
                fontSize={14}
                lineHeight={19}
                color="$text"
              >
                {a.answer}
              </Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}

function VersionLines(p: { lines: string[]; onBack: (() => void) | null }) {
  const t = useT();
  return (
    <View
      marginTop={12}
      paddingTop={12}
      borderTopWidth={1}
      borderColor="$border"
      testID="coach-quick-edit-differences"
    >
      {p.lines.map((line, i) => (
        <Text
          key={`${i}-${line}`}
          fontFamily="$body"
          fontSize={13}
          lineHeight={19}
          color={i === 0 ? "$text2" : "$text3"}
        >
          {line}
        </Text>
      ))}
      {p.onBack ? (
        <TextLink
          label={t("coach:clientWorkout.backToLibrary")}
          onPress={p.onBack}
          testID="coach-quick-edit-back-to-library"
        />
      ) : null}
    </View>
  );
}

function ExerciseRow({
  index,
  row,
  onOpen,
  onSwap,
}: {
  index: number;
  row: WorkoutRowVM;
  onOpen: () => void;
  onSwap: () => void;
}) {
  const { color, wash } = usePalette();
  const lineColours = useLineColours();
  const t = useT();
  const id = `coach-quick-edit-row-${index}`;
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      borderBottomWidth={1}
      borderColor="$border"
      marginHorizontal={row.changed ? -20 : 0}
      paddingHorizontal={row.changed ? 20 : 0}
      backgroundColor={
        row.changed ? wash("accentTrainer", 0.08) : "transparent"
      }
      testID={id}
    >
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t("coach:quickEdit.editRow", {
          name: row.name,
          line: [row.planned, row.detail?.text, row.error]
            .filter(Boolean)
            .join(", "),
        })}
        style={{ flex: 1, minWidth: 0, paddingVertical: 9, minHeight: 44 }}
        testID={`${id}-open`}
      >
        <Text
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color="$text"
        >
          {row.name}
        </Text>
        <Text
          fontFamily="$mono"
          fontSize={12}
          lineHeight={17}
          color="$text2"
          testID={`${id}-planned`}
        >
          {row.planned}
        </Text>
        {row.detail ? (
          <Text
            fontFamily="$mono"
            fontSize={12}
            lineHeight={17}
            color={lineColours[row.detail.tone]}
            testID={`${id}-detail`}
          >
            {row.detail.text}
          </Text>
        ) : null}
        {row.error ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$errorText"
            testID={`${id}-error`}
          >
            {row.error}
          </Text>
        ) : null}
      </Pressable>
      <RoundButton
        label={t("coach:quickEdit.swapRow", { name: row.name })}
        onPress={onSwap}
        testID={`${id}-swap`}
      >
        <IconSwap size={16} color={color.$text} />
      </RoundButton>
    </View>
  );
}
