import { useCallback, useMemo, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import {
  averageSteps,
  STEPS_RANGE_DAYS,
  stepsDays,
  stepsGoal,
  todaySteps,
  type StepsRange,
} from "@/domain/services/stepsHistory";
import { useGetHabitConfig } from "@/ui/hooks/useGetHabitConfig";
import { useStepsHistory } from "@/ui/hooks/useStepsHistory";
import { StepsHistoryPresenter } from "@/ui/presenters/StepsHistoryPresenter";

/**
 * Steps history, opened from the You page Steps tile. Reads the chosen range
 * from the health port on demand (Home/You keep their own 7-day read) and
 * draws the habit-setup steps target when the steps habit is on.
 */
export function StepsHistoryContainer() {
  const [range, setRange] = useState<StepsRange>("7d");
  const days = STEPS_RANGE_DAYS[range];
  const history = useStepsHistory(days);
  const habits = useGetHabitConfig();

  // Coming back from Health settings after granting: read again. The first
  // focus is the mount, which the hook already reads on.
  const reload = history.reload;
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );

  const rows = useMemo(
    () => stepsDays(history.buckets, days),
    [history.buckets, days],
  );
  const goal = useMemo(() => stepsGoal(habits.configs), [habits.configs]);

  const onBack = useCallback(() => router.back(), []);
  const onConnect = useCallback(
    () => router.push("/(app)/profile/health" as never),
    [],
  );

  return (
    <StepsHistoryPresenter
      range={range}
      status={history.status}
      days={rows}
      today={todaySteps(rows)}
      average={averageSteps(rows)}
      goal={goal}
      onRangeChange={setRange}
      onBack={onBack}
      onRetry={reload}
      onConnect={onConnect}
    />
  );
}
