import { useEffect, useMemo, useState } from "react";
import {
  idsKey,
  needsRemote,
  serverHolds,
  type YouRemoteSource,
} from "@/application/queries/youRemote";
import type { RemoteMuscleVolume } from "@/domain/models/trainingReads";
import {
  lastSevenDays,
  sessionsBetween,
  startOfDayOffset,
  trainingTotals,
  type TrainingTotals,
} from "@/domain/services/youPage";
import { useTrainingLog } from "./useTrainingLog";

/**
 * PER-216 (C2c): the signed-in person's own last 7 days (workouts, volume,
 * time), counted exactly as the athlete You page's Y1b strip counts them:
 * from the phone's training log, or from the BE-H1 seam (PER-113) when the
 * week starts before the phone's log, and only when the server's answer
 * holds every workout the phone has (one still queued would vanish).
 */
export function useOwnTrainingWeek(
  userId: string | null,
  remote: YouRemoteSource,
): TrainingTotals {
  const dayKeyNow = new Date().toDateString();
  const window7 = useMemo(
    () => ({
      from: lastSevenDays(new Date()).from,
      // To the end of today, so a workout finished later today still counts.
      to: new Date(startOfDayOffset(new Date(), 1).getTime() - 1),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKeyNow],
  );
  const log = useTrainingLog(userId, window7);
  const sessions = useMemo(
    () => sessionsBetween(log.sessions, window7.from, window7.to),
    [log.sessions, window7],
  );
  const partial = userId != null && needsRemote(log.since, window7.from);
  const weekIds = idsKey(sessions);
  // Stamped with the day it was asked for, so yesterday's week never shows.
  const [answer, setAnswer] = useState<{
    day: string;
    data: RemoteMuscleVolume | null;
  } | null>(null);
  useEffect(() => {
    if (!partial) return;
    let alive = true;
    const day = dayKeyNow;
    void remote.lastSevenDays().then((r) => {
      if (alive) setAnswer({ day, data: r.status === "ok" ? r.data : null });
    });
    return () => {
      alive = false;
    };
    // Ask again when the week's workouts change (a new one, or a sync
    // swapping a `local-…` id for the server's).
  }, [remote, partial, dayKeyNow, weekIds]);

  return useMemo(() => {
    const server = answer?.day === dayKeyNow ? answer.data : null;
    if (partial && server && serverHolds(server.sessionIds, sessions)) {
      return server.totals;
    }
    return trainingTotals(sessions);
  }, [answer, dayKeyNow, partial, sessions]);
}
