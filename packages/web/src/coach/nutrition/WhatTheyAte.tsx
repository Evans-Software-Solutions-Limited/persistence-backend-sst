import { useT } from "@/lib/useT";
import type { CalorieAdherence, ClientPlanAssignment } from "../api/types";
import { calorieFigure, dayRows } from "../lib/adherence";
import type { NutritionWeek } from "./nutritionTypes";

/**
 * PER-127 / PER-205 (C3.2a): "What Sam ate · 7 days". One row per day of the
 * server's window (yesterday back 6, PER-114): the plan followed that day,
 * the kcal and the difference from that day's target, coloured by the
 * server's verdict (green within 10%, amber outside). Under it, a strip of
 * separate figures, never blended: days on target, days protein was hit and
 * plan meals logged. Nothing is recalculated here.
 *
 * `week` (PER-205) measures each day against the plan followed that day or
 * the client's own target. An older server sends only `calories` (each day
 * against the client's own target): no Followed column, no protein figure.
 */
export function WhatTheyAte({
  clientFirst,
  week,
  calories,
  assignments = [],
  planMeals = null,
}: {
  clientFirst: string;
  week?: NutritionWeek | null;
  calories?: CalorieAdherence | null;
  assignments?: Pick<ClientPlanAssignment, "id" | "plan">[];
  planMeals?: { logged: number; expected: number } | null;
}) {
  const t = useT();
  const days = week?.days ?? calories?.perDay ?? [];
  const rows = dayRows(days);
  const planName = new Map(assignments.map((a) => [a.id, a.plan.name]));
  const followed = week
    ? week.days.map((d) =>
        d.followedAssignmentId
          ? (planName.get(d.followedAssignmentId) ??
            t("webCoachTools:ate.aPlan"))
          : null,
      )
    : null;
  const onTarget = week
    ? calorieFigure({
        daysOnTarget: week.daysOnTarget,
        daysCounted: week.daysCounted,
      })
    : calories
      ? calorieFigure(calories)
      : "–";
  return (
    <section aria-labelledby="ate-h" className="sec-block">
      <h2 id="ate-h" className="st" style={{ margin: 0 }}>
        {t("webCoachTools:ate.title", { name: clientFirst })}
      </h2>
      {rows.length > 0 && (
        <table className="ate">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{t("webCoachTools:ate.day")}</span>
              </th>
              {followed && (
                <th scope="col" className="ate-plan">
                  {t("webCoachTools:ate.followed")}
                </th>
              )}
              <th scope="col">{t("webCoachTools:ate.kcal")}</th>
              <th scope="col">{t("webCoachTools:ate.vsTarget")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.date} data-result={r.result}>
                <th scope="row">{r.day}</th>
                {followed && (
                  <td
                    className="ate-plan"
                    data-plan={followed[i] ? "yes" : "no"}
                  >
                    {followed[i] ?? t("webCoachTools:ate.noPlan")}
                  </td>
                )}
                <td className="mono ate-kcal">{r.kcal}</td>
                <td className="mono ate-vs">{r.vs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="ate-strip" aria-label={t("webCoachTools:ate.thisWeek")}>
        <div>
          <b className="mono ate-ok">{figure(onTarget)}</b>
          <span>{t("webCoachTools:ate.onTarget")}</span>
        </div>
        {week && (
          <div>
            <b className="mono">
              {figure(
                calorieFigure({
                  daysOnTarget: week.proteinHitDays,
                  daysCounted: week.proteinCounted,
                }),
              )}
            </b>
            <span>{t("webCoachTools:ate.proteinHit")}</span>
          </div>
        )}
        {planMeals && (
          <div>
            <b className="mono ate-warn">
              {figure(
                planMeals.expected === 0
                  ? "–"
                  : `${planMeals.logged}/${planMeals.expected}`,
              )}
            </b>
            <span>{t("webCoachTools:ate.planMeals")}</span>
          </div>
        )}
      </div>
      <p className="hint" style={{ margin: "8px 0 0" }}>
        {week
          ? t("webCoachTools:ate.measuredWeek", { name: clientFirst })
          : t("webCoachTools:ate.measuredOwn", { name: clientFirst })}
      </p>
    </section>
  );
}

/** "6/7" with the "/7" quieter, as the canvas sets it. */
function figure(value: string) {
  const at = value.indexOf("/");
  if (at < 0) return value;
  return (
    <>
      {value.slice(0, at)}
      <small>{value.slice(at)}</small>
    </>
  );
}
