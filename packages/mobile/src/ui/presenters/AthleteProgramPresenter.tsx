import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { Card } from "@/ui/components/foundation";
import { ProgrammeCard } from "@/ui/components/composite";
import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { IconChevronR, IconClock, IconDumbbell } from "@/ui/components/icons";
import type { AthleteProgramDetail } from "@/domain/models/program";
import type { ApiError } from "@/shared/errors";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <AthleteProgramPresenter> — read-only athlete view of an assigned programme
 * (specs/19-programs — athlete view). Shows the programme summary (name +
 * week progress) and the full ordered list of workouts in the plan; tapping a
 * workout opens it (where the athlete can start the session). A programme is
 * just a multi-workout plan, so this is the athlete's window into everything
 * it contains.
 *
 * Pure presentational; the container wires the direct fetch.
 */

export type AthleteProgramPresenterProps = {
  program: AthleteProgramDetail | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  onRefresh: () => void;
  onBack: () => void;
  /** Open a workout in the plan (workout detail → start session). */
  onOpenWorkout: (workoutId: string) => void;
};

export function AthleteProgramPresenter({
  program,
  isLoading,
  isRefreshing,
  error,
  onRefresh,
  onBack,
  onOpenWorkout,
}: AthleteProgramPresenterProps) {
  const { color } = usePalette();
  const read = useCoachText();
  const description = read({
    original: program?.description ?? "",
    translation: program?.translations?.description,
  });
  const t = useT();
  if (isLoading && program === null) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coachTools:programme.title")}
        onBack={onBack}
        backTestID="athlete-program-back"
        testID="athlete-program-loader"
      >
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }
  if (error && program === null) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coachTools:programme.title")}
        onBack={onBack}
        backTestID="athlete-program-back"
        testID="athlete-program-error"
      >
        <ErrorState
          message={t("coachTools:programme.couldntLoadOne")}
          onRetry={onRefresh}
        />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("coachTools:programme.title")}
      onBack={onBack}
      backTestID="athlete-program-back"
      testID="athlete-program"
    >
      <ScrollView
        testID="athlete-program-scroll"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
        }
      >
        <View paddingHorizontal={16} gap={16}>
          {program ? (
            <ProgrammeCard
              programName={program.name}
              week={program.week}
              totalWeeks={program.durationWeeks}
              accent="primary"
              testID="athlete-program-card"
            />
          ) : null}

          {program?.description ? (
            <CoachText shown={description} authorName={null}>
              <Text
                fontFamily="$body"
                fontSize={13.5}
                lineHeight={20}
                color="$text2"
                testID="athlete-program-description"
              >
                {description.texts[0]}
              </Text>
            </CoachText>
          ) : null}

          <View>
            <Text
              fontFamily="$display"
              fontSize={10.5}
              fontWeight="600"
              letterSpacing={1.7}
              textTransform="uppercase"
              color="$text3"
              marginBottom={10}
              paddingHorizontal={2}
            >
              {t("coachTools:programme.workoutsInPlan")}
            </Text>

            {program && program.workouts.length > 0 ? (
              <Card pad={0} radius={16} testID="athlete-program-workouts">
                {program.workouts.map((w, i) => (
                  <Pressable
                    key={w.id}
                    onPress={() => onOpenWorkout(w.workoutId)}
                    accessibilityRole="button"
                    accessibilityLabel={t("coachTools:programme.open", {
                      name: w.name,
                    })}
                    testID={`athlete-program-workout-${w.workoutId}`}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    <View
                      flexDirection="row"
                      alignItems="center"
                      gap={12}
                      paddingHorizontal={16}
                      paddingVertical={14}
                      borderTopWidth={i === 0 ? 0 : 1}
                      borderColor="$border"
                    >
                      <IconDumbbell size={18} color={color.$primaryText} />
                      <View flex={1}>
                        <Text
                          fontFamily="$display"
                          fontWeight="600"
                          fontSize={15}
                          color="$text"
                          numberOfLines={1}
                        >
                          {w.name}
                        </Text>
                        {w.estimatedDurationMinutes != null ? (
                          <View
                            flexDirection="row"
                            alignItems="center"
                            gap={4}
                            marginTop={2}
                          >
                            <IconClock size={11} color={color.$text3} />
                            <Text
                              fontFamily="$body"
                              fontSize={11.5}
                              color="$text3"
                            >
                              {t("coachTools:common.minutes", {
                                number: w.estimatedDurationMinutes,
                              })}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <IconChevronR size={18} color={color.$text3} />
                    </View>
                  </Pressable>
                ))}
              </Card>
            ) : (
              <Card pad={16} radius={16}>
                <Text
                  fontFamily="$body"
                  fontSize={13}
                  color="$text3"
                  testID="athlete-program-empty"
                >
                  {t("coachTools:programme.empty")}
                </Text>
              </Card>
            )}
          </View>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
