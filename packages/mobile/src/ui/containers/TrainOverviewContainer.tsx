import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "expo-router";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { useGetHabitConfig } from "@/ui/hooks/useGetHabitConfig";
import { useGetHabits } from "@/ui/hooks/useGetHabits";
import type { HabitConfig } from "@/domain/models/habit-config";
import { RELATIONSHIP_UPCOMING_WORKOUTS_CAP } from "@/domain/models/clientRelationship";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import { TrainOverviewPresenter } from "@/ui/presenters/TrainOverviewPresenter";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useTranslationConsents } from "@/ui/hooks/useTranslationConsents";
import {
  agreedOnly,
  consentWith,
} from "@/domain/services/translationConsent.service";
import { useTrainingLog } from "@/ui/hooks/useTrainingLog";
import { useWorkoutTotalCapGate } from "@/ui/hooks/useWorkoutTotalCapGate";
import { homeWorkFromCoach } from "@/domain/services/homeCoach.service";
import {
  homeReadSentAt,
  isUnsettledRead,
  programmeAllDone,
  programmeOrder,
  readSentAt,
  withSyncTimes,
} from "@/domain/services/programmeOrder.service";

/** A coach, as Train › Plan knows them. */
type PlanCoachRef = { trainerId: string; name: string };
const NO_COACHES: readonly PlanCoachRef[] = [];

/** How far back the training log is read for workouts done offline. */
const RECENT_DAYS = 14;

/**
 * <TrainOverviewContainer> — the training part of Train › Plan (M16, PER-242):
 * inside the coach's page while coached (`coach`), and the whole of Plan for a
 * programme the athlete set themselves. Wires the
 * cache-first Home payload (active programme + today's training) into
 * <TrainOverviewPresenter>.
 *
 * Reuses `useGetHome` (both Home and Train read the same cached payload) rather
 * than a bespoke endpoint.
 *
 * Also surfaces the athlete's habit configs via `useGetHabitConfig` so the
 * Training tab acts as an informative "what should I aim for" sheet — showing
 * the targets/habits the coach has set alongside the training programme.
 *
 * PER-140: a programme with no dates shows in programme order with Next.
 * Next moves on immediately offline: the order comes from the read rows
 * (the relationship's workouts, else the cached Home payload) minus the
 * workouts this phone finished since that read was requested (the training
 * log; the sync layer notes when each reached the server). The server wins
 * on refresh.
 */
export function TrainOverviewContainer({
  coach,
  otherCoaches = NO_COACHES,
  pulls = 0,
  mealPlan = null,
}: {
  /** Shows this coach's work, inside a page that scrolls and refreshes. */
  coach?: PlanCoachRef;
  /** The athlete's other coaches, to tell two with the same name apart. */
  otherCoaches?: readonly PlanCoachRef[];
  /** Goes up each time the page around it is pulled to refresh. */
  pulls?: number;
  /** The coach's meal plan, which sits among these sections. */
  mealPlan?: ReactNode;
} = {}) {
  const router = useRouter();
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const capGate = useWorkoutTotalCapGate();

  const home = useGetHome();
  const refreshHome = home.refresh;

  const habitConfig = useGetHabitConfig();
  const relationships = useClientRelationships("active");
  const activeRelationship =
    (coach
      ? relationships.data.find((r) => r.trainerId === coach.trainerId)
      : relationships.data[0]) ?? null;
  const assignment = activeRelationship?.assignment ?? null;
  // The relationship read is network-only; until it's here the cached Home
  // payload stands in: on a coach's page, only for what that coach set.
  const homeData = home.data;
  const fromHome = useMemo(
    () =>
      coach
        ? homeWorkFromCoach(homeData, coach, otherCoaches)
        : {
            programme: homeData?.activeProgramme ?? null,
            rows: homeData?.todaysTraining ?? [],
          },
    [homeData, coach, otherCoaches],
  );
  const resolvedActiveProgramme = assignment
    ? assignment.activeProgramme
    : fromHome.programme;
  const refreshRelationships = relationships.refresh;
  const enabledHabits = useMemo(
    () => (assignment?.habits ?? habitConfig.configs).filter((c) => c.enabled),
    [assignment?.habits, habitConfig.configs],
  );

  // This week's hits, from the same grid as Home. The server works out Gym
  // sessions and Calories days; until it has, those bars stay out rather than
  // say 0. Gym counts sessions, as its target and the streak do.
  const habitWeek = useGetHabits();
  const refreshHabits = habitWeek.refresh;
  const { habits: grid, derivedKnown } = habitWeek;
  const habitHits = useCallback(
    (h: HabitConfig) => {
      const derived = h.category === "gym" || h.category === "calories";
      if (!h.goalId || (derived && !derivedKnown)) return null;
      const row = grid.find((g) => g.id === h.goalId);
      if (!row) return 0;
      return h.category === "gym"
        ? (row.sessions?.reduce((sum, n) => sum + n, 0) ?? null)
        : row.days.filter(Boolean).length;
    },
    [grid, derivedKnown],
  );

  const onRefresh = useCallback(() => {
    void Promise.all([refreshHome(), refreshRelationships(), refreshHabits()]);
  }, [refreshHome, refreshRelationships, refreshHabits]);

  // The page around it was pulled to refresh.
  const seenPulls = useRef(pulls);
  useEffect(() => {
    if (seenPulls.current === pulls) return;
    seenPulls.current = pulls;
    onRefresh();
  }, [pulls, onRefresh]);

  // PER-246: the coach's notes are translated only while that is agreed. Asked
  // about only when there is a translation to show.
  const briefs = assignment?.visibleBriefs ?? [];
  const hasTranslatedNote = briefs.some((b) => b.translations !== undefined);
  const consents = useTranslationConsents({ enabled: hasTranslatedNote });
  const refreshConsents = consents.refresh;
  const consent = consentWith(
    consents.data,
    "client",
    activeRelationship?.trainerId,
  );
  const notes = briefs.map((b) => agreedOnly(b, consent));

  // Kept-alive tab — refresh the active programme / today's training on
  // re-entry (skips the mount focus). Silent → no spinner flash.
  const onFocusRefresh = useCallback(() => {
    void Promise.all([
      refreshHome({ silent: true }),
      refreshRelationships({ silent: true }),
      refreshHabits({ silent: true }),
      hasTranslatedNote ? refreshConsents({ silent: true }) : null,
    ]);
  }, [
    refreshHome,
    refreshRelationships,
    refreshHabits,
    hasTranslatedNote,
    refreshConsents,
  ]);
  useRefreshOnFocus(onFocusRefresh);

  useEffect(() => {
    void api.trackAnalyticsEvent({ name: "coaching_overview_opened" });
  }, [api]);

  // Workouts this phone finished lately (offline ones included).
  const recent = useMemo(() => {
    const from = new Date();
    from.setDate(from.getDate() - RECENT_DAYS);
    const to = new Date();
    to.setDate(to.getDate() + 1);
    return { from, to };
  }, []);
  const log = useTrainingLog(userId, recent);
  const rows = useMemo(
    () => assignment?.upcomingWorkouts ?? fromHome.rows,
    [assignment?.upcomingWorkouts, fromHome.rows],
  );
  // When the shown read was requested, not when it arrived (#598).
  const readAt = useMemo(
    () =>
      assignment
        ? readSentAt(relationships.data)
        : userId
          ? (homeReadSentAt(userId) ?? storage.getHomeAge(userId))
          : null,
    // `rows` changes with every new Home read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assignment, relationships.data, rows, storage, userId],
  );
  const finished = useMemo(
    () =>
      withSyncTimes(
        log.sessions.map((s) => ({
          id: s.id,
          workoutId: s.workoutId,
          completedAt: s.completedAt,
        })),
      ),
    [log.sessions],
  );
  const order = useMemo(
    () =>
      programmeOrder(
        rows,
        finished,
        readAt,
        new Date().toISOString().slice(0, 10),
      ),
    [rows, finished, readAt],
  );

  // PER-184 (C2f): Next's exercise count for its day line. It is its own
  // read of Next's workout; the line shows without it meanwhile or offline.
  // Read again with every new read of the rows (pull-to-refresh, refresh on
  // focus): Coach Quick edit (PER-214) changes the workout in place, so its
  // id alone doesn't say the count is stale.
  const nextWorkoutId = order.inOrder[0]?.workoutId ?? null;
  const [exerciseCount, setExerciseCount] = useState<{
    workoutId: string;
    count: number;
  } | null>(null);
  useEffect(() => {
    if (!nextWorkoutId) return;
    let alive = true;
    void api.getWorkout(nextWorkoutId).then((r) => {
      if (alive && r.ok) {
        setExerciseCount({
          workoutId: nextWorkoutId,
          count: r.value.exercises.length,
        });
      }
    });
    return () => {
      alive = false;
    };
    // `rows` changes with every new read of the programme's rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, nextWorkoutId, rows]);

  // A read sent while a finished workout's POST was in flight can't say
  // whether Next already moved: read again, once per such read (#598).
  const unsettled = isUnsettledRead(finished, readAt);
  const hasAssignment = assignment !== null;
  useEffect(() => {
    if (!unsettled) return;
    if (hasAssignment) void refreshRelationships({ silent: true });
    else void refreshHome({ silent: true });
  }, [unsettled, readAt, hasAssignment, refreshRelationships, refreshHome]);

  // Start Next straight into the session, behind the same free-tier lock as
  // the workout screen's Start.
  const onStartWorkout = useCallback(
    (workoutId: string) => {
      if (capGate.isOverLimit) {
        capGate.onLocked();
        return;
      }
      router.push(`/(app)/session?workoutId=${workoutId}` as never);
    },
    [capGate, router],
  );

  const onOpenWorkout = useCallback(
    (workoutId: string) => {
      router.push(`/(app)/workouts/${workoutId}` as never);
    },
    [router],
  );

  // Open the athlete programme view (read-only) — a programme is a
  // multi-workout plan, so the athlete can see everything in it and start any
  // workout. Routes to the athlete-scoped screen, NOT the coach editor.
  const programId = resolvedActiveProgramme?.programId ?? null;
  const onOpenProgramme = useCallback(() => {
    if (!programId) return;
    router.push(`/(app)/programs/view/${programId}` as never);
  }, [router, programId]);

  const onManageHabits = useCallback(
    () => router.push("/(app)/habits-setup" as never),
    [router],
  );
  const onOpenNutrition = useCallback(
    () => router.push("/(app)/(tabs)/fuel" as never),
    [router],
  );

  return (
    <TrainOverviewPresenter
      embedded={coach !== undefined}
      activeProgramme={resolvedActiveProgramme}
      todaysTraining={order.others}
      inOrder={order.inOrder}
      allDone={programmeAllDone(
        resolvedActiveProgramme,
        order.inOrder,
        // Under the server's cap the rows are every open workout.
        assignment !== null &&
          assignment.upcomingWorkouts.length <
            RELATIONSHIP_UPCOMING_WORKOUTS_CAP,
      )}
      onStartWorkout={onStartWorkout}
      habitHits={habitHits}
      onManageHabits={onManageHabits}
      onOpenNutrition={onOpenNutrition}
      mealPlan={mealPlan}
      habits={enabledHabits}
      coaching={
        activeRelationship
          ? {
              coachName: activeRelationship.trainerName,
              coachRole: activeRelationship.trainerRole,
              nutritionTarget: assignment?.nutritionTarget ?? null,
              activeGoal: assignment?.activeGoal ?? null,
              visibleBriefs: notes,
              assignmentLoaded: assignment != null,
            }
          : null
      }
      isRefreshing={home.isRefreshing || relationships.isRefreshing}
      onRefresh={onRefresh}
      onOpenWorkout={onOpenWorkout}
      onOpenProgramme={onOpenProgramme}
      nextExerciseCount={
        exerciseCount && exerciseCount.workoutId === nextWorkoutId
          ? exerciseCount.count
          : null
      }
    />
  );
}
