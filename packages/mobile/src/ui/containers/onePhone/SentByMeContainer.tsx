import { useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useAuth } from "@/ui/hooks/useAuth";
import { useTrainingLog } from "@/ui/hooks/useTrainingLog";
import { HistoryWorkoutContainer } from "../HistoryWorkoutContainer";

const DAY = 86_400_000;

/**
 * `together/sent-workouts/sent/<clientWorkoutId>`: my own workout with its
 * partners' statuses. One this phone doesn't hold opens History instead.
 */
export function SentByMeContainer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useAuth().session?.userId ?? null;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const startedAt = useOnePhoneSessionStore((s) =>
    s.userId === userId
      ? s.sent.find((w) => w.clientWorkoutId === id)?.startedAt
      : undefined,
  );
  useEffect(() => {
    if (!userId) return;
    let current = true;
    void useOnePhoneSessionStore
      .getState()
      .load(userId)
      .then(() => {
        if (current) setLoadedFor(userId);
      });
    return () => {
      current = false;
    };
  }, [userId]);
  const range = useMemo(() => {
    const t = Date.parse(startedAt ?? new Date(0).toISOString());
    return { from: new Date(t - DAY), to: new Date(t + DAY) };
  }, [startedAt]);
  const here = useTrainingLog(userId, range).sessions.some(
    (s) => s.startedAt === startedAt,
  );
  const missing = !!userId && loadedFor === userId && !here;
  useEffect(() => {
    if (missing) router.replace("/(app)/history" as never);
  }, [missing]);
  return startedAt && here ? <HistoryWorkoutContainer at={startedAt} /> : null;
}
