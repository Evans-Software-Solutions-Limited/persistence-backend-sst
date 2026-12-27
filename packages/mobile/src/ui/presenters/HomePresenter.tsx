import { type ReactNode, type RefObject } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";
import Animated from "react-native-reanimated";
import { Text, View } from "@tamagui/core";
import { SectionHeading } from "@/ui/components/composite";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ApiError } from "@/shared/errors";
import { useT } from "@/ui/hooks/useT";
import type { SessionAnswer } from "@/domain/models/coachCalendar";
import type { HomePayload } from "@/domain/models/progress";
import type { PersonalRecord } from "@/domain/models/record";
import type { HomeCoachSection } from "@/domain/services/homeCoach.service";
import { TodayHeroPresenter } from "./TodayHeroPresenter";
import {
  HabitsGridPresenter,
  type HabitLoggers,
  type HabitVM,
} from "./HabitsGridPresenter";
import { RecentPRsSection } from "./RecentPRsSection";
import { HomeCoachSections } from "./home/HomeCoachSections";
import {
  WorkoutCarouselPresenter,
  type WorkoutCarouselItem,
} from "./WorkoutCarouselPresenter";

/**
 * <HomePresenter> — Home, flat on the page (06-progress-goals STORY-001/002;
 * PER-247, canvas H1 to H5): the date, the rings, "From <coach>" while
 * coached, the Workouts carousel, this week's habits, then recent PRs. Pure;
 * the container wires the hooks.
 *
 * Cache-first: renders whatever `home` is present immediately; a background
 * refresh updates in place. Blocking loader/error only when there's no cache.
 */

export type HomePresenterProps = {
  /** First name for the header greeting; null until the profile loads. */
  user: { name: string | null };
  /** Time-of-day greeting, e.g. "Morning" (container-computed). */
  greeting: string;
  /** "Wed 16 Dec", above the rings. */
  dateLabel: string;
  home: HomePayload | null;
  /** One per coach; empty without a coach (canvas H4). */
  coachSections: readonly HomeCoachSection[];
  workouts: WorkoutCarouselItem[];
  workoutsLoading: boolean;
  habits: HabitVM[];
  weekDates: string[];
  recentPRs: PersonalRecord[];
  /** Athlete's weight-display preference. Defaults to "kg" when absent. */
  weightUnit?: "kg" | "lb";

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
  /** Open the habit-setup screen (18-habit-setup STORY-007). */
  onManageHabits: () => void;
  /** Open the water or sleep sheet from its row in "This week". */
  onLogHabit: HabitLoggers;
  /** "Your plan ›" for one coach. */
  onOpenPlan: (relationshipId: string) => void;
  onFillInForm: (requestId: string) => void;
  onAnswerSession: (sessionId: string, answer: SessionAnswer) => void;
  /** Forwarded by the container for tab-press scroll-to-top. */
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /** "Waiting for you" (PER-254), under the rings. */
  waitingForYou?: ReactNode;
};

export function HomePresenter(props: HomePresenterProps) {
  const t = useT();
  const {
    user,
    greeting,
    dateLabel,
    home,
    coachSections,
    workouts,
    workoutsLoading,
    habits,
    weekDates,
    recentPRs,
    weightUnit = "kg",
    isLoading,
    isRefreshing,
    error,
    animationStyles = [],
    onRefresh,
    onSignOut,
    onOpenWorkout,
    onOpenWorkoutsList,
    onOpenTab,
    onManageHabits,
    onLogHabit,
    onOpenPlan,
    onFillInForm,
    onAnswerSession,
    scrollRef,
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
            <Text color="$primaryText">{user.name}</Text>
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
          message={t("train:home.page.error")}
          onRetry={onRefresh}
          secondaryLabel={t("train:home.page.signOut")}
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
      <View paddingHorizontal={16} paddingTop={14} gap={22}>
        <View gap={10}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10.5}
            lineHeight={14}
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
            testID="home-date"
          >
            {t("train:home.page.dateToday", { date: dateLabel })}
          </Text>
          {home && (
            <Animated.View style={style(0)} testID="home-hero">
              <TodayHeroPresenter rings={home.rings} />
            </Animated.View>
          )}
        </View>

        {/* PER-254: workouts a partner logged for this athlete. They run out,
            so they sit above the coach (canvas HW2). Hidden when none wait. */}
        {props.waitingForYou}

        {coachSections.length > 0 && (
          <Animated.View style={[style(1), { gap: 22 }]} testID="home-coach">
            <HomeCoachSections
              sections={coachSections}
              onOpenPlan={onOpenPlan}
              onFillIn={onFillInForm}
              onAnswer={onAnswerSession}
            />
          </Animated.View>
        )}

        <Animated.View style={[style(2), { gap: 12 }]} testID="home-workouts">
          <SectionHeading
            title={t("train:home.page.workouts")}
            link={{
              label: t("train:home.page.viewAll"),
              onPress: onOpenWorkoutsList,
            }}
          />
          <WorkoutCarouselPresenter
            workouts={workouts}
            isLoading={workoutsLoading}
            onOpenWorkout={onOpenWorkout}
          />
        </Animated.View>

        <Animated.View style={[style(3), { gap: 12 }]} testID="home-habits">
          <SectionHeading
            title={t("train:home.page.thisWeek")}
            link={{
              label: t("train:home.page.manage"),
              accessibilityLabel: t("train:home.page.manageHabits"),
              onPress: onManageHabits,
              testID: "home-habits-manage",
            }}
          />
          <HabitsGridPresenter
            habits={habits}
            weekDates={weekDates}
            onManageHabits={onManageHabits}
            onLog={onLogHabit}
          />
        </Animated.View>

        <Animated.View style={style(4)} testID="home-prs">
          <RecentPRsSection
            prs={recentPRs}
            weightUnit={weightUnit}
            linkLabel={t("train:home.page.all")}
            onOpenAll={() => onOpenTab("you")}
            testID="home-prs"
          />
        </Animated.View>
      </View>
    </ScrollView>,
  );
}
