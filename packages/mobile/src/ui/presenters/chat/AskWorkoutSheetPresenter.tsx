import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { BottomSheet } from "@/ui/components/foundation";
import { IconChevronR } from "@/ui/components/icons";
import type { ChatExercise } from "@/domain/models/chat";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

export type AskWorkoutRow = {
  key: string;
  name: string;
  /** "7 exercises", "Thu 23 Oct · 52 min"; null until it's known. */
  line: string | null;
  /** The next workout: its line is in the client's colour. */
  isNext?: boolean;
};

export type AskWorkoutSection = {
  key: string;
  title: string;
  rows: readonly AskWorkoutRow[];
};

export type AskWorkoutStep =
  /** C15b: which workout. */
  | { kind: "workouts"; sections: readonly AskWorkoutSection[] }
  | { kind: "loading" }
  /** C15j: nothing to pick. `body` says when there will be. */
  | { kind: "none"; body: string | null }
  /** C15c: which exercise. `selected` null is the whole workout. */
  | {
      kind: "exercises";
      workout: string;
      exercises: readonly ChatExercise[];
      selected: string | null;
    };

export type AskWorkoutSheetPresenterProps = {
  visible: boolean;
  step: AskWorkoutStep;
  onClose(): void;
  onPickWorkout(key: string): void;
  onSelectExercise(id: string | null): void;
  onAdd(): void;
};

function Title(p: { title: string; body?: string | null }) {
  return (
    <>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={21}
        lineHeight={27}
        color="$text"
        accessibilityRole="header"
      >
        {p.title}
      </Text>
      {p.body ? (
        <Text
          marginTop={4}
          fontFamily="$body"
          fontSize={13}
          lineHeight={19}
          color="$text2"
        >
          {p.body}
        </Text>
      ) : null}
    </>
  );
}

function PrimaryButton(p: { label: string; onPress(): void; testID: string }) {
  return (
    <Pressable onPress={p.onPress} accessibilityRole="button" testID={p.testID}>
      <View
        minHeight={52}
        paddingHorizontal={16}
        paddingVertical={10}
        borderRadius={14}
        backgroundColor="$primary"
        outlineWidth={1}
        outlineColor="$primaryEdge"
        outlineOffset={-1}
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={15}
          color="$primaryInk"
          textAlign="center"
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

function ExerciseOption(p: {
  label: string;
  selected: boolean;
  onPress(): void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="radio"
      accessibilityLabel={p.label}
      accessibilityState={{ checked: p.selected }}
      testID={p.testID}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        minHeight={48}
        paddingVertical={8}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        <View
          width={22}
          height={22}
          borderRadius={9999}
          borderWidth={2}
          borderColor={p.selected ? "$primaryLine" : "$controlLine"}
          alignItems="center"
          justifyContent="center"
        >
          {p.selected ? (
            <View
              width={10}
              height={10}
              borderRadius={9999}
              backgroundColor="$primaryLine"
            />
          ) : null}
        </View>
        <Text
          flex={1}
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color="$text"
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * The athlete asks their coach about a workout, or shares a finished one
 * (PER-262, C15b, C15c, C15j): which workout, then what it's about, with "The
 * whole workout" picked to begin with. Nothing is sent from here.
 */
export function AskWorkoutSheetPresenter(p: AskWorkoutSheetPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const { step } = p;
  return (
    <BottomSheet
      visible={p.visible}
      onClose={p.onClose}
      height={step.kind === "none" ? "content" : "default"}
      contentPadding={{ top: 8, bottom: 28 }}
      footer={
        step.kind === "exercises" ? (
          <PrimaryButton
            label={t("together:chat.attachTitle")}
            onPress={p.onAdd}
            testID="ask-workout-add"
          />
        ) : undefined
      }
      testID="ask-workout-sheet"
    >
      {step.kind === "none" ? (
        <View gap={18}>
          <View>
            <Title title={t("together:chat.workout.none")} body={step.body} />
          </View>
          <PrimaryButton
            label={t("close")}
            onPress={p.onClose}
            testID="ask-workout-close"
          />
        </View>
      ) : null}
      {step.kind === "loading" ? (
        <>
          <Title title={t("together:chat.workout.which")} />
          <Text
            marginTop={14}
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            testID="ask-workout-loading"
          >
            {t("loadingEllipsis")}
          </Text>
        </>
      ) : null}
      {step.kind === "workouts" ? (
        <>
          <Title title={t("together:chat.workout.which")} />
          {step.sections.map((s, i) => (
            <View key={s.key} marginTop={i === 0 ? 14 : 18}>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={11}
                letterSpacing={1.7}
                color="$text3"
                textTransform="uppercase"
                accessibilityRole="header"
              >
                {s.title}
              </Text>
              {s.rows.map((row) => (
                <Pressable
                  key={row.key}
                  onPress={() => p.onPickWorkout(row.key)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    row.line ? `${row.name}. ${row.line}` : row.name
                  }
                  testID={`ask-workout-${row.key}`}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={12}
                    minHeight={56}
                    paddingVertical={9}
                    borderBottomWidth={1}
                    borderBottomColor="$border"
                  >
                    <View flex={1} gap={2}>
                      <Text
                        fontFamily="$body"
                        fontWeight="500"
                        fontSize={15}
                        lineHeight={20}
                        color="$text"
                      >
                        {row.name}
                      </Text>
                      {row.line ? (
                        <Text
                          fontFamily="$body"
                          fontSize={12}
                          lineHeight={16}
                          color={row.isNext ? "$primaryBright" : "$text3"}
                        >
                          {row.line}
                        </Text>
                      ) : null}
                    </View>
                    <IconChevronR size={18} color={color.$text3} />
                  </View>
                </Pressable>
              ))}
            </View>
          ))}
        </>
      ) : null}
      {step.kind === "exercises" ? (
        <>
          <Title
            title={t("together:chat.workout.aboutTitle")}
            body={step.workout}
          />
          <View marginTop={8} accessibilityRole="radiogroup">
            <ExerciseOption
              label={t("together:chat.workout.whole")}
              selected={step.selected === null}
              onPress={() => p.onSelectExercise(null)}
              testID="ask-workout-exercise-whole"
            />
            {step.exercises.map((e) => (
              <ExerciseOption
                key={e.id}
                label={e.name}
                selected={step.selected === e.id}
                onPress={() => p.onSelectExercise(e.id)}
                testID={`ask-workout-exercise-${e.id}`}
              />
            ))}
          </View>
        </>
      ) : null}
    </BottomSheet>
  );
}
