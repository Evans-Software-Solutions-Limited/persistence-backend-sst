import { type ReactNode, type RefObject } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { Text, View } from "@tamagui/core";
import { Pill } from "@/ui/components/foundation";
import {
  ProgrammeCard,
  Section,
  TodaysTrainingSection,
} from "@/ui/components/composite";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ApiError } from "@/shared/errors";
import type {
  ActiveProgramme,
  HomePayload,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import type { PersonalRecord } from "@/domain/models/record";
import { TodayHeroPresenter } from "./TodayHeroPresenter";
import { HabitsGridPresenter, type HabitVM } from "./HabitsGridPresenter";
import { QuickLogStripPresenter } from "./QuickLogStripPresenter";
import { WeeklyVolumePresenter } from "./WeeklyVolumePresenter";
import { PRCarouselPresenter } from "./PRCarouselPresenter";
import { CoachQuickPeekPresenter } from "./CoachQuickPeekPresenter";
import {
  WorkoutCarouselPresenter,
  type WorkoutCarouselItem,
} from "./WorkoutCarouselPresenter";

/**
 * <HomePresenter> — V2 Home re-skin (06-progress-goals, STORY-001/002;
 * home.jsx:21–63). Status-first dashboard: TodayHero rings → workouts carousel
 * → habits grid → quick-log strip → weekly volume → recent-PR carousel →
 * optional CoachQuickPeek. Pure presentational; the container wires the hooks.
 *
 * Cache-first: renders whatever `home` is present immediately; a background
 * refresh updates in place. Blocking loader/error only when there's no cache.
 *
 * (Replaces the M1 Greeting/Goals/Workouts/Progress/Activity composition per
 * the migration re-skin.)
 */

export type HomePresenterProps = {
  /** First name for the header greeting; null until the profile loads. */
  user: { name: string | null };
  /** Time-of-day greeting, e.g. "Morning" (container-computed). */
  greeting: string;
  home: HomePayload | null;
  /**
   * The athlete's live programme for the "Your programme" card (19-programs
   * STORY-005). Null/absent → the card is hidden. Rendered above the workouts.
   */
  activeProgramme?: ActiveProgramme | null;
  /**
   * Schedule-aware assigned occurrences (due-ordered, plan-visible) for the
   * "Today's training" section. Empty/absent → the section is hidden.
   */
  todaysTraining?: TodaysTrainingItem[];
  workouts: WorkoutCarouselItem[];
  workoutsLoading: boolean;
  habits: HabitVM[];
  weekDates: string[];
  recentPRs: PersonalRecord[];
  /** Athlete's weight-display preference. Defaults to "kg" when absent. */
  weightUnit?: "kg" | "lb";
  showCoachPeek: boolean;
  coachPeek?: { clientCount: number; needAttention: number; newPRs: number };

  isLoading: boolean;
  isRefreshing: boolean;
  error?: ApiError | null;
  /** Per-section staggered entry styles (container-computed). */
  animationStyles?: readonly object[];

  onRefresh: () => void;
  /**
   * Escape hatch for the "couldn't load your home" state. When the initial
   * load fails with nothing cached and Retry can't clear it (e.g. a hard
   * 401), this signs them out back to the login screen from the error itself.
   */
  onSignOut: () => void;
  onOpenWorkout: (workoutId: string) => void;
  /** Open the Train tab pinned to the Workouts segment (workouts "View all"). */
  onOpenWorkoutsList: () => void;
  onOpenTab: (tab: "train" | "fuel" | "you") => void;
  onOpenWeighIn: () => void;
  onOpenMealLog: () => void;
  onLogWater: () => void;
  /** Opens the Sleep quick-log sheet (specs/20-sleep-quicklog STORY-001 AC 1.1). */
  onOpenSleep: () => void;
  /** Open the habit-setup screen (18-habit-setup STORY-007). */
  onManageHabits: () => void;
  /** Open the athlete programme view (read-only) from the "Your programme"
   *  card. Absent → the card is not pressable. */
  onOpenProgramme?: () => void;
  onOpenCoach: () => void;
  /** Forwarded by the container for tab-press scroll-to-top. */
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** Injected today (YYYY-MM-DD) for deterministic due-label tests. */
  todayISO?: string;
  /** PER-144: upcoming sessions with the athlete's coaches; null hides it. */
  coachSessions?: ReactNode;
  /** "Waiting for you" (PER-254), under the rings. */
  waitingForYou?: ReactNode;
};

export function HomePresenter(props: HomePresenterProps) {
  const {
    user,
    greeting,
    home,
    activeProgramme = null,
    todaysTraining = [],
    workouts,
    workoutsLoading,
    habits,
    weekDates,
    recentPRs,
    weightUnit = "kg",
    showCoachPeek,
    coachPeek,
    isLoading,
    isRefreshing,
    error,
    animationStyles = [],
    onRefresh,
    onSignOut,
    onOpenWorkout,
    onOpenWorkoutsList,
    onOpenTab,
    onOpenWeighIn,
    onOpenMealLog,
    onLogWater,
    onOpenSleep,
    onManageHabits,
    onOpenProgramme,
    onOpenCoach,
    scrollRef,
    todayISO = new Date().toISOString().slice(0, 10),
  } = props;

  const style = (i: number) => animationStyles[i] ?? {};

  // Canvas FA1: "Morning, Brad", the name in cyan. The route clears the
  // status bar, because the sync banners sit above this page.
  const shell = (children: ReactNode) => (
    <ScreenShell
      template="tab"
      topInset={false}
      title={
        user.name ? (
          <>
            {`${greeting}, `}
            <Text color="$primary">{user.name}</Text>
          </>
        ) : (
          greeting
        )
      }
    >
      {children}
    </ScreenShell>
  );

  if (isLoading && !home) {
    return shell(
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="home-loader"
      >
        <PLogoDrawLoader />
      </View>,
    );
  }
  if (error && !home) {
    return shell(
      <View flex={1} testID="home-error-state">
        <ErrorState
          message="Couldn't load your home."
          onRetry={onRefresh}
          secondaryLabel="Sign out"
          onSecondary={onSignOut}
          testID="home-error"
        />
      </View>,
    );
  }

  return shell(
    <ScrollView
      ref={scrollRef}
      testID="home-scroll"
      contentContainerStyle={{ paddingBottom: 140 }}
      refreshControl={
        <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
      }
    >
      <View paddingHorizontal={16} paddingTop={16} gap={16}>
        {home && (
          <Animated.View style={style(0)} testID="home-hero">
            <TodayHeroPresenter rings={home.rings} micro={home.micro} />
          </Animated.View>
        )}

        {/* PER-254: workouts a partner logged for this athlete. Hidden when
            none wait. */}
        {props.waitingForYou ?? null}

        {/* "Your programme" card — hidden when the athlete has no live plan
            (specs/19-programs STORY-005 AC 5.1). Above the training section. */}
        {activeProgramme ? (
          <View testID="home-active-programme">
            <ProgrammeCard
              programName={activeProgramme.name}
              week={activeProgramme.week}
              totalWeeks={activeProgramme.totalWeeks}
              coachName={activeProgramme.assignedByName ?? null}
              accent="primary"
              onPress={onOpenProgramme}
              testID="home-programme-card"
            />
          </View>
        ) : null}

        {/* PER-144: booked sessions with a coach, with accept and decline.
            Hidden when there are none (or no coach). */}
        {props.coachSessions ?? null}

        {/* "Today's training" — schedule-aware assigned occurrences, due-order
            (specs/19-programs STORY-005 AC 5.2). Hidden when empty. Shared with
            the Train overview via <TodaysTrainingSection> (M16). */}
        <TodaysTrainingSection
          items={todaysTraining}
          onOpenWorkout={onOpenWorkout}
          todayISO={todayISO}
          testID="home-todays-training"
        />

        <Animated.View style={style(1)} testID="home-workouts">
          <Section
            eyebrow="TODAY"
            title="Your workouts"
            action={
              <Text fontSize={12} color="$primary" onPress={onOpenWorkoutsList}>
                View all
              </Text>
            }
          >
            <WorkoutCarouselPresenter
              workouts={workouts}
              isLoading={workoutsLoading}
              onOpenWorkout={onOpenWorkout}
            />
          </Section>
        </Animated.View>

        <Animated.View style={style(2)} testID="home-habits">
          <Section
            eyebrow="STREAK"
            title="This week"
            action={
              <Pill tone="ember" size="xs">
                🔥 {home?.micro.streak ?? 0}
              </Pill>
            }
          >
            <HabitsGridPresenter
              habits={habits}
              weekDates={weekDates}
              onManageHabits={onManageHabits}
            />
          </Section>
        </Animated.View>

        <Animated.View style={style(3)} testID="home-quicklog">
          <Section eyebrow="LOG" title="Quick capture" hideHr>
            <QuickLogStripPresenter
              onWeighIn={onOpenWeighIn}
              onLogMeal={onOpenMealLog}
              onLogWater={onLogWater}
              onSleep={onOpenSleep}
            />
          </Section>
        </Animated.View>

        {home && (
          <Animated.View style={style(4)} testID="home-volume">
            <Section
              eyebrow="THIS WEEK"
              title="Volume"
              action={
                <Text
                  fontSize={12}
                  color="$primary"
                  onPress={() => onOpenTab("you")}
                >
                  Details
                </Text>
              }
            >
              <WeeklyVolumePresenter
                weeklyVolume={home.weeklyVolume}
                weightUnit={weightUnit}
              />
            </Section>
          </Animated.View>
        )}

        <Animated.View style={style(5)} testID="home-prs">
          <Section
            eyebrow="ACHIEVEMENTS"
            title="Recent PRs"
            action={
              <Text
                fontSize={12}
                color="$primary"
                onPress={() => onOpenTab("you")}
              >
                All
              </Text>
            }
          >
            {recentPRs.length > 0 ? (
              <PRCarouselPresenter prs={recentPRs} weightUnit={weightUnit} />
            ) : (
              <View
                paddingVertical={18}
                alignItems="center"
                testID="home-prs-empty"
              >
                <Text fontFamily="$body" fontSize={13} color="$text3">
                  No PRs yet — finish a session to set your first.
                </Text>
              </View>
            )}
          </Section>
        </Animated.View>

        {showCoachPeek && coachPeek && (
          <Animated.View style={style(6)} testID="home-coach-peek">
            <CoachQuickPeekPresenter
              clientCount={coachPeek.clientCount}
              needAttention={coachPeek.needAttention}
              newPRs={coachPeek.newPRs}
              onOpenCoach={onOpenCoach}
            />
          </Animated.View>
        )}
      </View>
    </ScrollView>,
  );
}
