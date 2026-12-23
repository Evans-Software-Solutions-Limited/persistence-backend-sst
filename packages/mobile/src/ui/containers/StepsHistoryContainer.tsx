import { useCallback, useMemo, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import {
  hasSteps,
  STEPS_READ_DAYS,
  stepsDays,
  stepsGoal,
  type StepsRange,
} from "@/domain/services/stepsHistory";
import { useGetHabitConfig } from "@/ui/hooks/useGetHabitConfig";
import { useStepsHistory } from "@/ui/hooks/useStepsHistory";
import { useLanguage } from "@/ui/hooks/useT";
import { StepsHistoryPresenter } from "@/ui/presenters/StepsHistoryPresenter";
import { stepsHistoryView } from "@/ui/presenters/history/historyViews";

/**
 * Steps history, opened from the You page Steps tile. Reads the last 12
 * months from the health port once (Home/You keep their own 7-day read);
 * 1M / 3M / 12M are slices of it, so switching range doesn't read again and
 * the chart keeps the same y axis. Draws the habit-setup steps target when
 * the steps habit is on.
 */
export function StepsHistoryContainer() {
  const [range, setRange] = useState<StepsRange>("1m");
  const history = useStepsHistory(STEPS_READ_DAYS);
  const habits = useGetHabitConfig();
  const language = useLanguage();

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

  const all = useMemo(
    () => stepsDays(history.buckets, STEPS_READ_DAYS),
    [history.buckets],
  );
  const goal = useMemo(() => stepsGoal(habits.configs), [habits.configs]);
  const view = useMemo(() => {
    void language; // Its text follows the language.
    return stepsHistoryView(all, { range, goal, now: new Date() });
  }, [all, range, goal, language]);

  const onBack = useCallback(() => router.back(), []);
  const onConnect = useCallback(
    () => router.push("/(app)/profile/health" as never),
    [],
  );

  return (
    <StepsHistoryPresenter
      range={range}
      status={history.status}
      view={view}
      hasAny={hasSteps(all)}
      onRangeChange={setRange}
      onBack={onBack}
      onRetry={reload}
      onConnect={onConnect}
    />
  );
}
