import type { HistoryRange } from "@/domain/services/historyChart";
import { BodyHistoryPresenter } from "@/ui/presenters/BodyHistoryPresenter";
import {
  bodyHistoryView,
  stepsHistoryView,
} from "@/ui/presenters/history/historyViews";
import {
  StepsHistoryPresenter,
  type StepsHistoryPresenterProps,
} from "@/ui/presenters/StepsHistoryPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const now = new Date();
const day = (ago: number) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

const DAYS = Array.from({ length: 365 }, (_, i) => ({
  day: day(364 - i),
  steps: i % 9 === 0 ? null : 4000 + ((i * 7919) % 9000),
}));

function steps(range: HistoryRange, over: Partial<StepsHistoryPresenterProps>) {
  return {
    render: () => (
      <StepsHistoryPresenter
        range={range}
        status="ready"
        view={stepsHistoryView(DAYS, { range, goal: 8000, now })}
        hasAny
        onRangeChange={noop}
        onBack={noop}
        onRetry={noop}
        onConnect={noop}
        {...over}
      />
    ),
  };
}

const POINTS = [300, 200, 110, 80, 52, 40, 26, 21, 14, 9, 5, 2].map(
  (ago, i) => ({
    id: `m${i}`,
    date: day(ago),
    weightKg: 84 - i * 0.45 + (i % 3) * 0.3,
    bodyFat: 21 - i * 0.3,
  }),
);

const body = (metric: "weight" | "bodyFat", range: HistoryRange) => ({
  render: () => (
    <BodyHistoryPresenter
      metric={metric}
      range={range}
      view={bodyHistoryView(POINTS, { metric, weightUnit: "kg", range, now })}
      hasEntries
      isLoading={false}
      isRefreshing={false}
      error={null}
      onRangeChange={noop}
      onBack={noop}
      onRefresh={noop}
    />
  ),
});

export const historyScenes: Record<string, Scene> = {
  "steps-1m": steps("1m", {}),
  "steps-12m": steps("12m", {}),
  "steps-connect": steps("1m", { status: "permission" }),
  "steps-error": steps("1m", { status: "error" }),
  "steps-empty": steps("1m", { hasAny: false }),
  "weight-3m": body("weight", "3m"),
  "body-fat-1m": body("bodyFat", "1m"),
};
