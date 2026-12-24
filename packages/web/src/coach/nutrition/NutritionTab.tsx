import { useT } from "@/lib/useT";
import type {
  CalorieAdherence,
  ClientPlanAssignment,
  ClientTarget,
  LibraryPlan,
} from "../api/types";
import {
  assignmentStatus,
  kcalText,
  ownTargetCaption,
  planMealsWeek,
  planTarget,
  planVsTarget,
  plannedLine,
  targetLine,
} from "../lib/mealPlans";
import { IconChevron, IconPlus } from "../ui/icons";
import { Dialog, Notice, OfflineBanner } from "../ui/parts";
import type { NutritionWeek, PlanTargets } from "./nutritionTypes";
import { PlanWheel } from "./PlanWheel";
import { WhatTheyAte } from "./WhatTheyAte";
import "./nutrition.css";

export interface NutritionTabProps {
  clientFirst: string;
  clientId: string;
  /** The signed-in coach, to say who set the target. */
  coachId: string | null;
  assignments: ClientPlanAssignment[] | null;
  target: ClientTarget | null;
  /**
   * The one-line calories section: "5 of 7 days on target · 1 not logged"
   * (PER-114), or "Not shared…" when Food isn't shared (PER-225).
   */
  calories: string | null;
  loggedThisWeek: number;
  selectedId: string | null;
  menuFor: ClientPlanAssignment | null;
  confirmRemove: ClientPlanAssignment | null;
  removing: boolean;
  offlineAsOf: string | null;
  error: string | null;
  onSelect: (assignmentId: string) => void;
  onAdd: () => void;
  onShareRecipe: () => void;
  onMenu: (assignmentId: string | null) => void;
  onEditPlan: (planId: string) => void;
  onChangeNote: (assignmentId: string) => void;
  onAskRemove: (assignmentId: string) => void;
  onCancelRemove: () => void;
  onConfirmRemove: () => void;
  /**
   * PER-127: the full calorie report, for "What Sam ate · 7 days" from an
   * older server (no `week`). When it has days, it takes the place of the
   * one-line `calories` section.
   */
  calorieDays?: CalorieAdherence | null;
  /** PER-205: the week against each day's followed plan (newer server). */
  week?: NutritionWeek | null;
  /** PER-205: "Sent 2 days ago" is counted from here. */
  now?: Date;
  /** PER-205 (C3.2a): Edit targets for the opened plan. */
  onEditTargets?: (assignmentId: string) => void;
  /** PER-205: "Days without a plan" Edit (the client's own target). */
  onEditOwnTarget?: () => void;
}

const TONE: Record<"ok" | "warn" | "idle", string> = {
  ok: "pl ok",
  warn: "pl warn",
  idle: "pl idle",
};

/** The canvas's plan glyph (an apple, as in the athlete's Plans). */
function PlanGlyph() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z" />
      <path d="M10 2c1 .5 2 2 2 5" />
    </svg>
  );
}

/**
 * C3.2a Nutrition tab: meal plan cards with their targets and the client's
 * own target for days without a plan; the opened plan; what they ate.
 */
export function NutritionTab(p: NutritionTabProps) {
  const t = useT();
  const offline = p.offlineAsOf !== null;
  const selected =
    p.assignments?.find((a) => a.id === p.selectedId) ??
    p.assignments?.[0] ??
    null;
  const showWeek = !!p.week || !!p.calorieDays?.perDay?.length;
  return (
    <>
      {offline && (
        <OfflineBanner
          subject={t("webCoachTools:nutritionTab.subject", {
            name: p.clientFirst,
          })}
          asOf={p.offlineAsOf}
        />
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="nut-grid">
        <div className="nut-plans">
          <section
            aria-label={t("webCoachTools:say.mealPlans")}
            className="nut-cards"
          >
            <div className="grp">
              <span className="st">
                {t("webCoachTools:say.mealPlans")}
                {p.assignments ? ` · ${p.assignments.length}` : ""}
              </span>
              <button
                type="button"
                className="lk"
                style={{ minHeight: 0 }}
                onClick={p.onAdd}
                disabled={offline}
              >
                <IconPlus size={14} /> {t("webCoachTools:nutritionTab.add")}
              </button>
            </div>
            {p.assignments === null ? (
              <p className="sub">{t("common:loadingEllipsis")}</p>
            ) : p.assignments.length === 0 ? (
              <p className="hint">
                {t("webCoachTools:nutritionTab.noPlans", {
                  name: p.clientFirst,
                })}
              </p>
            ) : (
              p.assignments.map((a) => {
                const st = assignmentStatus(a, p.clientFirst, p.now);
                const on = selected?.id === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className="nut-card"
                    aria-current={on ? "true" : undefined}
                    onClick={() => p.onSelect(a.id)}
                  >
                    <span className="nut-card-h">
                      <PlanGlyph />
                      <b>{a.plan.name}</b>
                      <IconChevron size={16} />
                    </span>
                    <span className="mono nut-card-t">
                      {a.targets
                        ? targetLine(a.targets)
                        : t("webCoachTools:nutritionTab.noOwnTargets", {
                            name: p.clientFirst,
                          })}
                    </span>
                    <span className="s">{plannedLine(a.plan)}</span>
                    <span className={TONE[st.tone]}>{st.text}</span>
                  </button>
                );
              })
            )}
          </section>

          <section
            aria-label={t("webCoachTools:nutritionTab.daysWithout")}
            className="nut-card nut-own"
          >
            <span className="nut-card-h">
              <b>{t("webCoachTools:nutritionTab.daysWithout")}</b>
              {p.onEditOwnTarget && (
                <button
                  type="button"
                  className="lk teal"
                  style={{ minHeight: 0 }}
                  onClick={p.onEditOwnTarget}
                  disabled={offline}
                >
                  {t("webCoachTools:nutritionTab.edit")}
                </button>
              )}
            </span>
            {p.target ? (
              <>
                <span className="mono nut-card-t">{targetLine(p.target)}</span>
                <span className="s">
                  {ownTargetCaption(
                    p.target.setByUserId,
                    p.coachId,
                    p.clientId,
                    p.clientFirst,
                  )}
                </span>
              </>
            ) : (
              <span className="s">
                {t("webCoachTools:nutritionTab.noCalorieTarget", {
                  name: p.clientFirst,
                })}
              </span>
            )}
          </section>

          <button
            type="button"
            className="lk"
            onClick={p.onShareRecipe}
            disabled={offline}
          >
            {t("webCoachTools:nutritionTab.shareRecipe", {
              name: p.clientFirst,
            })}
          </button>
        </div>

        <aside
          className="nut-plan"
          aria-label={t("webCoachTools:say.mealPlan")}
        >
          {selected ? (
            <PlanPanel
              plan={selected.plan}
              targets={selected.targets ?? null}
              target={p.target}
              clientFirst={p.clientFirst}
              onEdit={() => p.onEditPlan(selected.plan.id)}
              onOptions={() => p.onMenu(selected.id)}
              onEditTargets={
                p.onEditTargets && selected.targets !== undefined
                  ? () => p.onEditTargets!(selected.id)
                  : undefined
              }
              offline={offline}
            />
          ) : (
            <p className="hint">{t("webCoachTools:nutritionTab.pickPlan")}</p>
          )}
        </aside>

        <div className="nut-ate">
          {showWeek ? (
            <WhatTheyAte
              clientFirst={p.clientFirst}
              week={p.week ?? null}
              calories={p.calorieDays ?? null}
              assignments={p.assignments ?? []}
              planMeals={planMealsWeek(p.assignments ?? [])}
            />
          ) : p.calories ? (
            <section
              aria-label={t("webCoachTools:nutritionTab.adherence")}
              className="sec-block"
            >
              <span className="st">
                {t("webCoachTools:nutritionTab.caloriesWeek")}
              </span>
              <p style={{ margin: "6px 0 0" }}>{p.calories}</p>
            </section>
          ) : null}
        </div>
      </div>

      {p.menuFor && (
        <Dialog title={p.menuFor.plan.name} onClose={() => p.onMenu(null)}>
          <div style={{ display: "grid", gap: 6 }}>
            <button
              type="button"
              className="row"
              disabled={offline}
              onClick={() => p.onEditPlan(p.menuFor!.plan.id)}
            >
              <span className="tx">
                <span className="n">
                  {t("webCoachTools:nutritionTab.editPlan")}
                </span>
                <span className="s">
                  {t("webCoachTools:nutritionTab.changesReach", {
                    name: p.clientFirst,
                  })}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="row"
              disabled={offline}
              onClick={() => p.onChangeNote(p.menuFor!.id)}
            >
              <span className="tx">
                <span className="n">
                  {t("webCoachTools:nutritionTab.changeNote")}
                </span>
                <span className="s">
                  {t("webCoachTools:nutritionTab.whatReads", {
                    name: p.clientFirst,
                  })}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="row"
              disabled={offline}
              onClick={() => p.onAskRemove(p.menuFor!.id)}
            >
              <span className="tx">
                <span className="n" style={{ color: "#f87171" }}>
                  {t("webCoachTools:nutritionTab.removeFrom", {
                    name: p.clientFirst,
                  })}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => p.onMenu(null)}
            >
              {t("common:cancel")}
            </button>
          </div>
        </Dialog>
      )}

      {p.confirmRemove && (
        <Dialog
          title={t("webCoachTools:nutritionTab.removeTitle", {
            plan: p.confirmRemove.plan.name,
          })}
          onClose={p.onCancelRemove}
        >
          <p className="sub">
            {t("webCoachTools:nutritionTab.removeBody", {
              name: p.clientFirst,
            })}
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onCancelRemove}
            >
              {t("common:cancel")}
            </button>
            <button
              type="button"
              className="btn dang sm"
              disabled={p.removing}
              onClick={p.onConfirmRemove}
            >
              {p.removing
                ? t("webCoachTools:nutritionTab.removing")
                : t("webCoachTools:nutritionTab.remove")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/**
 * C3.2a middle column: the opened plan against its own targets ("Targets for
 * this plan"), or the client's own target when it has none.
 */
export function PlanPanel({
  plan,
  targets,
  target,
  clientFirst,
  offline,
  onEdit,
  onOptions,
  onEditTargets,
}: {
  plan: LibraryPlan;
  /** The plan's own targets for this client; null for none. */
  targets: PlanTargets | null;
  target: ClientTarget | null;
  clientFirst: string;
  offline: boolean;
  onEdit: () => void;
  onOptions?: () => void;
  /** Absent with an older server, which has no per-plan targets. */
  onEditTargets?: () => void;
}) {
  const t = useT();
  const against = planTarget(targets, target);
  const view = planVsTarget(plan.totals, against);
  const meals = [...plan.meals].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="eb">{t("webCoachTools:say.mealPlan")}</span>
          <h2 className="h2" style={{ fontSize: 20 }}>
            {plan.name}
          </h2>
        </div>
        <button
          type="button"
          className="btn ghost sm"
          onClick={onEdit}
          disabled={offline}
        >
          {t("webCoachTools:nutritionTab.editPlan")}
        </button>
        {onOptions && (
          <button
            type="button"
            className="ibtn"
            aria-label={t("webCoachTools:nutritionTab.options", {
              plan: plan.name,
            })}
            onClick={onOptions}
          >
            ⋯
          </button>
        )}
      </div>
      <div className="grp">
        <span className="st">
          {targets
            ? t("webCoachTools:nutritionTab.targetsForPlan")
            : target
              ? t("webCoachTools:nutritionTab.againstOwn", {
                  name: clientFirst,
                })
              : t("webCoachTools:mealPlans.plannedLabel")}
        </span>
        {onEditTargets && (
          <button
            type="button"
            className="lk"
            style={{ minHeight: 0 }}
            onClick={onEditTargets}
            disabled={offline}
          >
            {targets
              ? t("webCoachTools:nutritionTab.editTargets")
              : t("webCoachTools:nutritionTab.setTargets")}
          </button>
        )}
      </div>
      <PlanWheel view={view} size={132} stacked />
      <span className="st">
        {t("webCoachTools:nutritionTab.meals", { number: meals.length })}
      </span>
      <div className="nut-meals">
        {meals.map((m) => (
          <div key={m.id} className="nut-meal">
            <div className="tx">
              <span className="eb">{m.name}</span>
              <span className="n">
                {m.items.map((i) => i.name).join(" · ") ||
                  t("webCoachTools:nutritionTab.nothingYet")}
              </span>
            </div>
            <span className="mono">{kcalText(m.totals.kcal)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
