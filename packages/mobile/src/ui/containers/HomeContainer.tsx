import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { useScrollToTopOnTabPress } from "@/ui/hooks/useScrollToTopOnTabPress";
import { useAuth } from "@/ui/hooks/useAuth";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { useHealthData } from "@/ui/hooks/useHealthData";
import { useReflectStepsHabit } from "@/ui/hooks/useReflectStepsHabit";
import { useHomeSheets } from "@/state/home-sheets";
import { useUnreadNotificationCount } from "@/ui/hooks/useUnreadNotificationCount";
import { useHealthSync } from "@/state/health-sync";
import { useGetHabits } from "@/ui/hooks/useGetHabits";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { readShowTemplateWorkouts } from "@/application/queries/show-template-workouts";
import { homeCarouselWorkouts } from "@/domain/services/homeWorkoutCarousel";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { useStaggeredEntry } from "@/ui/hooks/useStaggeredEntry";
import { useUserMode } from "@/state/user-mode";
import { useDrawer } from "@/state/drawer";
import { initialsOf, localDayISO, timeGreeting } from "@/shared/utils";
import type { RingDatum } from "@/domain/models/progress";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useFuelSheets } from "@/state/fuel-sheets";
import { HomePresenter } from "@/ui/presenters/HomePresenter";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useMyCoachSessions } from "@/ui/hooks/useCoachCalendar";
import { useMyCoachSessionsSection } from "./coachCalendar/useMyCoachSessionsSection";

/**
 * V2 Home container (06-progress-goals, STORY-001/002). Wires the cache-first
 * Home aggregate + habits grid + toggle into <HomePresenter>. Replaces the M1
 * dashboard wiring per the migration re-skin.
 *
 * Follow-ups (flagged): user display name (needs profile join). The weigh-in
 * sheet (06.9) and the workout carousel (`useWorkouts` → WorkoutCarousel) are
 * now wired.
 */
export function HomeContainer() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { storage } = useAdapters();
  const openDrawer = useDrawer((s) => s.openDrawer);
  const mode = useUserMode((s) => s.mode);

  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTopOnTabPress(scrollRef);

  const home = useGetHome();
  const health = useHealthData();
  const notificationCount = useUnreadNotificationCount();
  const habitsState = useGetHabits();
  const workoutsState = useWorkouts();
  const loadoutGate = useLoadoutGate();
  const profile = useProfilePage();
  const openQuickAdd = useFuelSheets((s) => s.openQuickAdd);
  const setFuelActiveDate = useFuelSheets((s) => s.setDate);

  // Home carousel: own workouts, then coach-assigned, then templates while
  // the "Show template workouts" preference is on (a new account has none of
  // its own, so without templates the section stayed empty). The preference
  // is re-read on focus, as on Train > Workouts.
  const [showTemplateWorkouts, setShowTemplateWorkouts] = useState(() =>
    session?.userId ? readShowTemplateWorkouts(storage, session.userId) : true,
  );
  useFocusEffect(
    useCallback(() => {
      if (session?.userId) {
        setShowTemplateWorkouts(
          readShowTemplateWorkouts(storage, session.userId),
        );
      }
    }, [storage, session?.userId]),
  );
  const workoutItems = useMemo(
    () =>
      homeCarouselWorkouts({
        mine: workoutsState.mine.workouts,
        assigned: workoutsState.assigned.workouts,
        templates: workoutsState.default.workouts,
        showTemplates: showTemplateWorkouts,
        loadoutAllowed: loadoutGate.allowed,
      }),
    [
      loadoutGate.allowed,
      showTemplateWorkouts,
      workoutsState.mine.workouts,
      workoutsState.assigned.workouts,
      workoutsState.default.workouts,
    ],
  );
  // Loading posture: actively fetching, OR stale with no error yet (cold
  // start). Crucially NOT "stale && empty" — useWorkouts leaves `isStale: true`
  // when a fetch FAILS (it only clears on success), so that would spin the
  // carousel skeleton forever on a failing GET. Gating on `isRefreshing` /
  // `error` means a resolved fetch (success OR failure) falls back to the
  // empty state instead. (The presenter only shows the skeleton when also
  // empty, so a refresh with cached workouts still renders them.)
  const workoutsLoading =
    workoutsState.isRefreshing ||
    (workoutsState.mine.isStale && workoutsState.error === null);

  // Overlay the HealthKit readings onto the MOVE and TRAIN rings. The backend
  // derives both from `daily_activity_data` (empty unless something writes to
  // it), so the device's HealthKit reading is the live source for each. When a
  // reading isn't available (not granted / simulator / Android stub) we keep
  // the backend value untouched. Recompute pct here; TodayHero recomputes the
  // centre % from the ring pcts, so the dial follows automatically.
  // Spec: 07-health-integration/design.md § "Values merge into the presenter
  // view-model beside the backend payload".
  const healthSteps = health.stepsToday;
  // BRIEF-7 QA-1..QA-4: steps is HealthKit-only (device-tracked, read-only —
  // design.md § 7.3), so there's no explicit "log steps" action to bridge
  // from. This is the reactive trigger point instead: whenever the steps
  // reading changes (mount/foreground/focus re-reads via useHealthData),
  // reflect it into the Steps habit completion so the grid ticks the same
  // way a real completion would. Best-effort + idempotent — a no-op when no
  // steps habit is configured, or once the day is already ticked/un-ticked.
  useReflectStepsHabit(healthSteps);
  const healthActiveKcal = health.activeCaloriesToday;
  const homeData = useMemo(() => {
    const data = home.data;
    if (!data) return data;
    if (healthSteps == null && healthActiveKcal == null) return data;

    // The overlay replaces `current`/`pct` but inherits `target` and `unit`
    // from the payload, so it is only meaningful when the payload's ring is
    // the shape we're writing into. `cached_home` is an unversioned JSON blob
    // and Train changed meaning (weekly `kg`/20000 → daily `kcal`/500), so an
    // install opening on a pre-change cache would otherwise render a live kcal
    // figure against the old kg scale — "410 · kg" at 2%. Mismatched unit ⇒
    // leave the cached ring alone; it's stale but internally consistent, and
    // the first successful /users/me/home replaces it.
    const overlay = (
      datum: RingDatum,
      current: number,
      expectedUnit: string,
    ): RingDatum =>
      datum.unit !== expectedUnit
        ? datum
        : {
            ...datum,
            current,
            pct:
              datum.target > 0
                ? Math.min(1, Math.max(0, current / datum.target))
                : 0,
          };

    return {
      ...data,
      rings: {
        ...data.rings,
        ...(healthSteps != null
          ? { move: overlay(data.rings.move, healthSteps, "steps") }
          : {}),
        ...(healthActiveKcal != null
          ? { train: overlay(data.rings.train, healthActiveKcal, "kcal") }
          : {}),
      },
    };
  }, [home.data, healthSteps, healthActiveKcal]);

  // Re-read HealthKit on focus so the rings stay current. Two guards keep this
  // from defeating the hook's 5-min rate limit (AC 7.6):
  //   • The first focus (= mount) is skipped — useHealthData's own mount
  //     effect already does the initial read, so firing here too would double
  //     it (~16 native calls + racing setState pairs).
  //   • Ordinary tab returns use the rate-limited `read()`; only a focus that
  //     follows a fresh permission grant (signalled via useHealthSync.revision)
  //     forces the bypassing `refresh()`, so the just-connected rings light up
  //     immediately without otherwise burning the window on every return.
  const readHealth = health.read;
  const refreshHealth = health.refresh;
  const healthRevision = useHealthSync((s) => s.revision);
  const firstFocusRef = useRef(true);
  const seenHealthRevisionRef = useRef(healthRevision);
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        return;
      }
      if (seenHealthRevisionRef.current !== healthRevision) {
        seenHealthRevisionRef.current = healthRevision;
        void refreshHealth();
      } else {
        void readHealth();
      }
    }, [healthRevision, readHealth, refreshHealth]),
  );

  // First name + initials from the cached profile (offline-first via
  // useProfilePage); null until it resolves, so the header shows just the
  // greeting meanwhile. Initials prefer the profile name (legacy parity) and
  // only fall back to the email until the profile lands.
  const fullName = profile.payload?.profile.fullName ?? null;
  const firstName = fullName?.trim().split(/\s+/)[0] ?? null;
  const user = useMemo(
    () => ({
      name: firstName,
      initials: initialsOf(fullName ?? session?.email ?? "") || "?",
    }),
    [firstName, fullName, session?.email],
  );
  const greeting = timeGreeting();

  // Per-section staggered entry (hero, workouts, habits, quicklog, volume,
  // prs, coach).
  const s0 = useStaggeredEntry(0);
  const s1 = useStaggeredEntry(1);
  const s2 = useStaggeredEntry(2);
  const s3 = useStaggeredEntry(3);
  const s4 = useStaggeredEntry(4);
  const s5 = useStaggeredEntry(5);
  const s6 = useStaggeredEntry(6);
  const animationStyles = useMemo(
    () => [s0, s1, s2, s3, s4, s5, s6],
    [s0, s1, s2, s3, s4, s5, s6],
  );

  // Pull out the stable refresh callbacks so onRefresh memoises on THOSE, not
  // the hook-result objects (fresh literals each render, which would defeat the
  // useCallback — bugbot regression on PR #37). exhaustive-deps can't see that
  // `home.refresh` is stable, so destructuring is what keeps it both correct
  // and lint-clean.
  const refreshHome = home.refresh;
  const refreshHabits = habitsState.refresh;
  const reloadHabits = habitsState.reload;
  const refreshWorkouts = workoutsState.refresh;
  // PER-144: upcoming sessions with the athlete's coaches (only while
  // coached). Home asks for the coaches list itself in athlete mode: reading
  // only the cache left the sessions hidden whenever nothing else had filled
  // it yet (a fresh sign-in, a newly accepted coach).
  const myCoaches = useMyCoaches({ enabled: mode === "athlete" });
  const coached = mode === "athlete" && myCoaches.coaches.length > 0;
  const mySessions = useMyCoachSessions({ enabled: coached });
  const coachSessions = useMyCoachSessionsSection({
    sessions: mySessions,
    showCoach: true,
    enabled: coached,
    testID: "home-coach-sessions",
  });
  const refreshCoachSessions = coachSessions.refresh;
  const onRefresh = useCallback(() => {
    refreshCoachSessions();
    void Promise.all([refreshHome(), refreshHabits(), refreshWorkouts()]);
  }, [refreshHome, refreshHabits, refreshWorkouts, refreshCoachSessions]);

  // Escape hatch for a stuck Home error state (see HomePresenter's
  // `error && !home` branch): when the initial load fails hard (e.g. a 401
  // that Retry can't clear) the header/drawer avatar isn't rendered, so this
  // is the only route back out. `signOut` clears local state and AuthGate
  // redirects to the login screen; a thrown error is captured by useAuth.
  // The ref guards against a double-tap firing two concurrent teardowns while
  // the redirect is in flight (mirrors ProfileContainer's isSigningOutRef).
  const isSigningOutRef = useRef(false);
  const onSignOut = useCallback(() => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    void signOut()
      .catch(() => {})
      .finally(() => {
        isSigningOutRef.current = false;
      });
  }, [signOut]);

  // Tabs stay mounted, so without a focus refresh Home shows stale rings /
  // volume / PRs / workouts on every re-entry until a pull-to-refresh. Skips
  // the mount focus (the cache-first hooks already auto-fetch once there).
  // SILENT so it refreshes in the background without flashing the pull-to-
  // refresh spinner on every tab return.
  const onFocusRefresh = useCallback(() => {
    refreshCoachSessions();
    void Promise.all([
      refreshHome({ silent: true }),
      refreshHabits({ silent: true }),
      refreshWorkouts({ silent: true }),
    ]);
  }, [refreshHome, refreshHabits, refreshWorkouts, refreshCoachSessions]);
  useRefreshOnFocus(onFocusRefresh);

  // Steps has no explicit "log" action — it reflects into the Steps habit
  // reactively whenever the HealthKit read changes (useReflectStepsHabit
  // above). That write goes to the same cache the read-only grid reads, so
  // re-point the grid at it here (runs after the reflect effect) to tick the
  // Steps tile the moment the count crosses target — no pull-to-refresh.
  useEffect(() => {
    if (healthSteps == null) return;
    reloadHabits();
  }, [healthSteps, reloadHabits]);

  const onOpenWorkout = useCallback(
    (workoutId: string) => {
      router.push(`/(app)/workouts/${workoutId}` as never);
    },
    [router],
  );

  // Workouts "View all" → Train tab, pinned to the Workouts segment. The Train
  // hub persists its last segment (useTrainSegment), so without forcing it the
  // tab can open on Exercises if that was last viewed. Set a one-shot
  // pendingSegment that the hub consumes in a focus effect AND write the
  // segment now: the immediate write covers a still-live hub, the pending
  // value re-asserts "Workouts" when react-native-screens has frozen the
  // backgrounded hub on its last-rendered (Exercises) frame. (Not a route
  // param — tab params are sticky and would fight a later manual toggle.)
  const onOpenWorkoutsList = useCallback(() => {
    const train = useTrainSegment.getState();
    train.setPendingSegment("Workouts");
    train.setSegment("Workouts");
    router.push("/(app)/(tabs)/train" as never);
  }, [router]);

  const onOpenTab = useCallback(
    (tab: "train" | "fuel" | "you") => {
      // `fuel` has no dedicated tab until M9 — route to train for now.
      const path = tab === "you" ? "you" : "train";
      router.push(`/(app)/(tabs)/${path}` as never);
    },
    [router],
  );

  // The Home habits grid is READ-ONLY: it reflects what the user has actually
  // logged, it is not a toggle surface. Every category ticks from its own
  // logging flow — water/sleep reflect into the habit completion on log (see
  // reflectWaterHabit / reflectSleepHabit), steps reflects on the HealthKit
  // read (useReflectStepsHabit above), and gym/calories derive server-side.
  // All those flows write optimistically to the SAME cache the grid reads;
  // `reloadHabits()` (below) re-points the grid at that cache so the tick
  // shows immediately without a pull-to-refresh.

  // Habits section → the habit-setup screen (18-habit-setup STORY-007): the
  // empty-state CTA + the persistent "Manage" affordance. Pushes over the tabs.
  const onManageHabits = useCallback(() => {
    router.push("/(app)/habits-setup" as never);
  }, [router]);

  // "Your programme" card → the read-only athlete programme view (its full
  // workout list, each startable). Athlete-scoped route, not the coach editor.
  const activeProgrammeId = homeData?.activeProgramme?.programId ?? null;
  const onOpenProgramme = useCallback(() => {
    if (!activeProgrammeId) return;
    router.push(`/(app)/programs/view/${activeProgrammeId}` as never);
  }, [router, activeProgrammeId]);

  // Home bell → notifications list (home.jsx HomeHeader; the 09.5-intended
  // entry point — the route docstring at app/(app)/notifications.tsx names the
  // Home bell as its pusher). Pushes over the tab bar.
  const onOpenNotifications = useCallback(() => {
    router.push("/(app)/notifications" as never);
  }, [router]);

  const noop = useCallback(() => {}, []);
  // The three quick-log sheets are root-mounted (siblings of the tab Stack) so
  // they overlay the tab bar and gorhom measures the window rather than the
  // shorter tab scene. Home only opens them; the sheets close themselves.
  const openWeighIn = useHomeSheets((s) => s.openWeighIn);
  const openWater = useHomeSheets((s) => s.openWater);
  const openSleep = useHomeSheets((s) => s.openSleep);

  // Quick-log: "Log meal" jumps to the Fuel tab and opens the add-food sheet;
  // "Water" opens the water-log sheet (logs to the M9 water log). Home has no
  // day-nav concept — it always means "today" — so force the shared sheet
  // store's active day to today right before opening (QA-20 defence in
  // depth): the Fuel tab may already be mounted with an OLDER day left over
  // from a previous session's day-nav, and this quick-log must never
  // silently inherit that.
  const onOpenMealLog = useCallback(() => {
    router.push("/(app)/(tabs)/fuel" as never);
    setFuelActiveDate(localDayISO());
    openQuickAdd("breakfast");
  }, [router, openQuickAdd, setFuelActiveDate]);
  // Logging water/sleep reflects into the habit completion cache synchronously
  // (reflectWaterHabit / reflectSleepHabit). Re-point the read-only grid at that
  // cache once the sheet closes so the tick shows immediately — no
  // pull-to-refresh. The sheets are no longer our children, so this arrives as a
  // monotonic bump on the shared store (bumped for water/sleep only, matching
  // the previous close handlers); same bridge the drawer uses for health grants.
  const habitsRev = useHomeSheets((s) => s.habitsRev);
  const seenHabitsRev = useRef(habitsRev);
  useEffect(() => {
    if (seenHabitsRev.current === habitsRev) return;
    seenHabitsRev.current = habitsRev;
    reloadHabits();
  }, [habitsRev, reloadHabits]);

  return (
    <>
      <HomePresenter
        scrollRef={scrollRef}
        user={user}
        greeting={greeting}
        home={homeData}
        activeProgramme={homeData?.activeProgramme ?? null}
        todaysTraining={homeData?.todaysTraining ?? []}
        workouts={workoutItems}
        workoutsLoading={workoutsLoading}
        habits={habitsState.habits}
        weekDates={habitsState.weekDates}
        recentPRs={home.data?.recentPRs ?? []}
        weightUnit={profile.payload?.profile.weightUnit ?? "kg"}
        showCoachPeek={mode === "coach"}
        coachPeek={undefined}
        isLoading={
          (home.isRefreshing || (home.isStale && home.error === null)) &&
          home.data === null
        }
        isRefreshing={home.isRefreshing}
        error={home.error}
        animationStyles={animationStyles}
        onRefresh={onRefresh}
        onSignOut={onSignOut}
        onOpenDrawer={openDrawer}
        onOpenNotifications={onOpenNotifications}
        notificationCount={notificationCount}
        onOpenWorkout={onOpenWorkout}
        onOpenWorkoutsList={onOpenWorkoutsList}
        onOpenTab={onOpenTab}
        onOpenWeighIn={() => openWeighIn()}
        onOpenMealLog={onOpenMealLog}
        onLogWater={openWater}
        onOpenSleep={openSleep}
        onManageHabits={onManageHabits}
        onOpenProgramme={onOpenProgramme}
        onOpenCoach={noop}
        coachSessions={coachSessions.element}
      />
    </>
  );
}
