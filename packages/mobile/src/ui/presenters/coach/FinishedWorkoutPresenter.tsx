import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Btn } from "@/ui/components/foundation";
import type {
  FinishedRow,
  FinishedStat,
} from "@/domain/services/clientWorkoutView.service";
import { useT } from "@/ui/hooks/useT";
import { TextLink, useLineColours } from "./clientWorkoutParts";

/**
 * PER-262 (canvas C14g): a client's finished workout. Every set beside what
 * was planned, with the client's notes; orange is fewer reps than planned.
 * Finished workouts keep their dates. Pure.
 */

export type FinishedWorkoutPresenterProps = {
  status: "loading" | "problem" | "ready";
  /** "Sam Patel · Thu 23 Oct". */
  eyebrow: string;
  name: string;
  stats: FinishedStat[];
  rows: FinishedRow[];
  problem: { text: string; canRetry: boolean } | null;
  onRetry: () => void;
  /** Null when it ran no workout that could be changed. */
  onChange: (() => void) | null;
  onBack: () => void;
};

export function FinishedWorkoutPresenter(p: FinishedWorkoutPresenterProps) {
  const lineColours = useLineColours();
  const t = useT();
  const insets = useSafeAreaInsets();
  const anyShort = p.rows.some((r) =>
    r.runs.some((run) => run.sets.some((s) => s.short)),
  );
  return (
    <ScreenShell
      template="pushed"
      title={t("coach:clientWorkout.finishedTitle")}
      onBack={p.onBack}
      backTestID="finished-workout-back"
      testID="finished-workout"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 24 + (p.onChange ? 0 : insets.bottom),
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
          testID="finished-workout-eyebrow"
        >
          {p.eyebrow}
        </Text>
        {p.status === "loading" ? (
          <Text fontFamily="$body" fontSize={13} color="$text3" marginTop={16}>
            {t("coach:quickEdit.loading")}
          </Text>
        ) : null}
        {p.problem ? (
          <View marginTop={16} testID="finished-workout-problem">
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$text2"
            >
              {p.problem.text}
            </Text>
            {p.problem.canRetry ? (
              <TextLink
                label={t("tryAgain")}
                onPress={p.onRetry}
                testID="finished-workout-retry"
              />
            ) : null}
          </View>
        ) : null}
        {p.status === "ready" ? (
          <>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={28}
              lineHeight={34}
              letterSpacing={-1}
              color="$text"
              marginTop={4}
              accessibilityRole="header"
            >
              {p.name}
            </Text>
            <View
              flexDirection="row"
              flexWrap="wrap"
              rowGap={10}
              marginTop={12}
              paddingVertical={12}
              borderTopWidth={1}
              borderBottomWidth={1}
              borderColor="$border2"
              testID="finished-workout-stats"
            >
              {p.stats.map((s, i) => (
                <View
                  key={s.label}
                  // As wide as its words, so a long label or large text moves
                  // to the next line whole.
                  flexGrow={1}
                  flexShrink={0}
                  flexBasis="auto"
                  paddingLeft={i === 0 ? 0 : 14}
                  paddingRight={i === 0 ? 14 : 0}
                  borderLeftWidth={i === 0 ? 0 : 1}
                  borderColor="$border"
                  accessible
                  accessibilityLabel={`${s.label}, ${s.value} ${s.unit}`.trim()}
                >
                  <Text
                    fontFamily="$mono"
                    fontWeight="700"
                    fontSize={20}
                    lineHeight={26}
                    color="$text"
                  >
                    {s.value}
                    <Text
                      fontFamily="$mono"
                      fontWeight="400"
                      fontSize={12}
                      color="$text3"
                    >
                      {s.unit}
                    </Text>
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontWeight="600"
                    fontSize={10}
                    lineHeight={14}
                    letterSpacing={1.4}
                    textTransform="uppercase"
                    color="$text3"
                  >
                    {s.label}
                  </Text>
                </View>
              ))}
            </View>
            {p.rows.map((row) => (
              <Exercise key={row.key} row={row} />
            ))}
            {anyShort ? (
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
                marginTop={10}
                testID="finished-workout-legend"
              >
                <Text color={lineColours.short}>
                  {t("coach:clientWorkout.finished.short")}
                </Text>{" "}
                {t("coach:clientWorkout.finished.shortMeans")}
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      {p.onChange ? (
        <View
          paddingHorizontal={20}
          paddingTop={14}
          paddingBottom={14 + insets.bottom}
          borderTopWidth={1}
          borderColor="$border"
        >
          <Btn
            tone="trainer"
            size="lg"
            full
            onPress={p.onChange}
            testID="finished-workout-change"
          >
            {t("coach:clientWorkout.finished.change")}
          </Btn>
        </View>
      ) : null}
    </ScreenShell>
  );
}

function Exercise({ row }: { row: FinishedRow }) {
  const lineColours = useLineColours();
  return (
    <View
      paddingVertical={9}
      borderBottomWidth={1}
      borderColor="$border"
      accessible
      testID={`finished-exercise-${row.key}`}
    >
      <View
        flexDirection="row"
        flexWrap="wrap"
        justifyContent="space-between"
        columnGap={12}
      >
        <Text
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color="$text"
          flexShrink={1}
        >
          {row.name}
        </Text>
        <View alignItems="flex-end" flexShrink={1}>
          {row.runs.map((run, i) => (
            <Text
              key={i}
              fontFamily="$mono"
              fontSize={13}
              lineHeight={20}
              color="$text3"
            >
              {run.weight ? `${run.weight} × ` : ""}
              {run.sets.map((s, n) => (
                <Text
                  key={n}
                  fontFamily="$mono"
                  fontWeight="700"
                  fontSize={13}
                  color={s.short ? lineColours.short : "$text"}
                >
                  {n > 0 ? " " : ""}
                  {s.text}
                </Text>
              ))}
            </Text>
          ))}
        </View>
      </View>
      {row.planned ? (
        <Text fontFamily="$mono" fontSize={12} lineHeight={17} color="$text3">
          {row.planned}
        </Text>
      ) : null}
      {row.insteadOf ? (
        <Text fontFamily="$mono" fontSize={12} lineHeight={17} color="$text3">
          {row.insteadOf}
        </Text>
      ) : null}
      {row.note ? (
        <Text fontFamily="$body" fontSize={13} lineHeight={18} color="$text2">
          {row.note}
        </Text>
      ) : null}
    </View>
  );
}
