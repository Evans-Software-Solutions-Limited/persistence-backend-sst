import { Link } from "react-router";
import type { CalorieAdherence, ClientMealPlans } from "../../api/types";
import { FrameSection, type SectionLink } from "../frame";
import { BigFigure, KeyValue } from "./OverviewSections";
import {
  NUTRITION_CHART,
  nutritionBars,
  planMealsLogged,
  plansLine,
} from "./nutrition";
import { SectionLine, type SectionState } from "./parts";
import { stateLine } from "./stateLine";

/**
 * PER-219: the K2a Overview "Nutrition" card. "6 /7 days on target", the
 * seven days' calories against each day's own target, then Plans and Plan
 * meals logged. Calories stay their own figure, never blended with training.
 *
 * `nutritionOff` is the coach's Nutrition switch (C3.9): the whole card
 * says so. `calories` is `off` when the coach doesn't track calories: the
 * figure and chart give way to one line, and the plans still show.
 */
export function NutritionSection({
  nutritionOff,
  calories,
  plans,
  clientFirst,
  link,
  settingsHref,
}: {
  nutritionOff: boolean;
  calories: SectionState<CalorieAdherence>;
  plans: SectionState<ClientMealPlans>;
  clientFirst: string;
  link: SectionLink;
  settingsHref: string;
}) {
  if (nutritionOff) {
    return (
      <FrameSection id="nutrition" title="Nutrition" link={link}>
        {stateLine<never>(
          { kind: "off" },
          {
            what: "nutrition",
            clientFirst,
            off: `Nutrition is switched off for ${clientFirst}.`,
            settingsHref,
          },
        )}
      </FrameSection>
    );
  }
  return (
    <FrameSection id="nutrition" title="Nutrition" link={link}>
      {calories.kind === "off" ? (
        <SectionLine
          action={
            <Link className="lk" to={settingsHref}>
              Settings
            </Link>
          }
        >
          Calories aren&apos;t tracked for {clientFirst}.
        </SectionLine>
      ) : (
        (stateLine(calories, { what: "calories", clientFirst }) ??
        (calories.kind === "ready" && (
          <CaloriesWeek calories={calories.data} clientFirst={clientFirst} />
        )))
      )}
      <PlanLines plans={plans} clientFirst={clientFirst} />
    </FrameSection>
  );
}

function CaloriesWeek({
  calories: c,
  clientFirst,
}: {
  calories: CalorieAdherence;
  clientFirst: string;
}) {
  if (c.daysCounted === 0) {
    const noTarget = (c.perDay ?? []).some((d) => d.result === "noTarget");
    return (
      <SectionLine>
        {noTarget
          ? `${clientFirst} has no calorie target yet.`
          : `No full days from ${clientFirst} yet.`}
      </SectionLine>
    );
  }
  return (
    <>
      <BigFigure
        value={String(c.daysOnTarget)}
        unit={`/${c.daysCounted} days on target`}
        label={`${c.daysOnTarget} of ${c.daysCounted} days on target`}
      />
      {c.perDay && c.perDay.length > 0 && <CaloriesChart days={c.perDay} />}
    </>
  );
}

/** Cyan within 10% of the day's target, amber over or under, violet tick. */
function CaloriesChart({
  days,
}: {
  days: NonNullable<CalorieAdherence["perDay"]>;
}) {
  const c = NUTRITION_CHART;
  const bars = nutritionBars(days);
  return (
    <svg
      className="ov-spark"
      viewBox={`0 0 ${c.width} ${c.height}`}
      width="100%"
      height={c.height}
      role="img"
      aria-label={`Calories, last 7 days, against each day's target. ${bars
        .map((b) => b.label)
        .join("; ")}`}
      data-testid="nutrition-chart"
    >
      {bars.map((b) => (
        <g key={b.date} data-day={b.date} data-tone={b.tone}>
          {b.height > 0 && (
            <rect
              x={b.cx - c.bar / 2}
              y={c.base - b.height}
              width={c.bar}
              height={b.height}
              rx="3"
              fill={b.tone === "on" ? "#22d3ee" : "#fbbf24"}
              fillOpacity=".88"
            />
          )}
          {b.targetY != null && (
            <line
              x1={b.cx - c.tick / 2}
              x2={b.cx + c.tick / 2}
              y1={b.targetY}
              y2={b.targetY}
              stroke="#a78bfa"
              strokeWidth="2"
            />
          )}
          <text
            x={b.cx}
            y="68"
            textAnchor="middle"
            fontSize="9.5"
            fill="#8a8a98"
          >
            {b.letter}
          </text>
        </g>
      ))}
    </svg>
  );
}

function PlanLines({
  plans,
  clientFirst,
}: {
  plans: SectionState<ClientMealPlans>;
  clientFirst: string;
}) {
  if (plans.kind === "error") {
    return (
      <SectionLine
        action={
          <button type="button" className="lk" onClick={plans.retry}>
            Retry
          </button>
        }
      >
        {plans.offline
          ? `You're offline. ${clientFirst}'s meal plans will show when you're back online.`
          : `We couldn't load ${clientFirst}'s meal plans.`}
      </SectionLine>
    );
  }
  if (plans.kind !== "ready") return null;
  const line = plansLine(plans.data.assignments, plans.data.target);
  const logged = planMealsLogged(plans.data.assignments);
  return (
    <>
      {line && <KeyValue k="Plans" v={line} />}
      {logged && (
        <KeyValue
          k="Plan meals logged"
          v={logged.text}
          tone={logged.tone}
          label={logged.label}
        />
      )}
    </>
  );
}
