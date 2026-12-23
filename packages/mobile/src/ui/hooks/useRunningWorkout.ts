import { useSegments } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  calculateSummary,
  sessionDisplayName,
} from "@/domain/services/sessionService";
import {
  activeWorkoutElapsedSeconds,
  formatWorkoutElapsed,
  useActiveWorkout,
} from "@/state/active-workout";
import { useActiveSession } from "@/ui/hooks/useActiveSession";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useLoadoutGate } from "@/ui/hooks/useLoadoutGate";
import { useT } from "@/ui/hooks/useT";
import { showsCoachTabBar } from "@/ui/navigation/coachTabs";

/**
 * useRunningWorkout: the workout in progress, for the P in the tab bar
 * (PER-242, canvas FA8 / FC7). Null when nothing is running.
 *
 * The phone's saved session is the authority (`useActiveSession`), read again
 * on every route change, start and end: the session page writes it through its own hook, so
 * without that read P would keep showing what it saw at launch. The clock is
 * wall time from the start, so a missed tick in the background corrects itself.
 *
 * Spec: specs/05-active-session/design.md § The running workout on P
 */
export type RunningWorkout = {
  sessionId: string;
  name: string;
  /** Whose session it is: the client, or null for your own workout. */
  client: { name: string } | null;
  /** "32:10" */
  elapsed: string;
  exercisesDone: number;
  exercisesTotal: number;
};

export function useRunningWorkout(): RunningWorkout | null {
  const t = useT();
  const { session, rereadCache } = useActiveSession();
  const { storage } = useAdapters();
  // Widened: the typed-route tuple narrows group segments to `never`.
  const segments = useSegments() as readonly string[];
  const segmentsKey = segments.join("/");
  // The launch prompt's Discard ends a workout without changing route.
  const activeId = useActiveWorkout((s) => s.active?.sessionId);
  useEffect(() => {
    rereadCache();
  }, [segmentsKey, activeId, rereadCache]);

  // A Loadout workout is paid data: it stays hidden until the plan allows it.
  // The gate's queries run only for a session that needs them.
  const variationKind =
    session?.templateVariationKind ??
    (session?.workoutId
      ? (storage.getCachedWorkoutDetail(session.userId, session.workoutId)
          ?.workout.variationKind ?? null)
      : null);
  const isLoadout = variationKind === "loadout";
  const loadoutGate = useLoadoutGate(isLoadout);
  const locked = isLoadout && (!loadoutGate.isResolved || !loadoutGate.allowed);

  const running = locked ? null : session;
  const startedAt = running?.startedAt ?? null;
  // The tabs stay mounted under pushed pages: tick only while a bar shows.
  const barOnScreen = segments.includes("(tabs)") || showsCoachTabBar(segments);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt || !barOnScreen) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, barOnScreen]);

  const summary = useMemo(
    () => (running ? calculateSummary(running) : null),
    [running],
  );
  if (!running || !summary) return null;
  return {
    sessionId: running.id,
    name: running.name
      ? sessionDisplayName(running.name)
      : t("train:session.activeWorkout"),
    client: running.withClient ? { name: running.withClient.name } : null,
    elapsed: formatWorkoutElapsed(
      activeWorkoutElapsedSeconds(running.startedAt, now),
    ),
    exercisesDone: summary.exercisesCompleted,
    exercisesTotal: summary.totalExercises,
  };
}
