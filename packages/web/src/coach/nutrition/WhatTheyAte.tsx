import type { CalorieAdherence } from "../api/types";
import { dayRows } from "../lib/adherence";
import { calorieLine } from "../lib/mealPlans";

/**
 * PER-127 (C3.2a): "What Sam ate · 7 days". One row per day of the server's
 * calorie window (yesterday back 6, PER-114), each against the target in
 * force that day. Nothing is recalculated here.
 */
export function WhatTheyAte({
  clientFirst,
  calories,
}: {
  clientFirst: string;
  calories: CalorieAdherence;
}) {
  const rows = dayRows(calories.perDay ?? []);
  const summary = calorieLine(calories);
  return (
    <section aria-labelledby="ate-h" className="sec-block">
      <h2 id="ate-h" className="st" style={{ margin: 0 }}>
        What {clientFirst} ate · 7 days
      </h2>
      {rows.length > 0 && (
        <table className="ate">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Day</span>
              </th>
              <th scope="col">kcal</th>
              <th scope="col">vs target</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.date} data-result={r.result}>
                <th scope="row">{r.day}</th>
                <td className="mono">{r.kcal}</td>
                <td className="mono">{r.vs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p style={{ margin: "8px 0 0" }}>{summary ?? "No days counted yet."}</p>
      <p className="hint" style={{ margin: "6px 0 0" }}>
        Each day is measured against {clientFirst}’s target that day.
      </p>
    </section>
  );
}
