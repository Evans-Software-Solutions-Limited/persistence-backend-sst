import { useT } from "@/lib/useT";
import {
  assignedLabel,
  kcalText,
  mealTotals,
  portionText,
  servingText,
  type PlanEditorValues,
  type PlanVsTarget,
} from "../lib/mealPlans";
import { PLAN_MEAL_NAME_MAX, PLAN_NAME_MAX } from "../lib/planForm";
import { firstName } from "../lib/people";
import { IconChevron, IconChevronDown, IconPlus, IconTrash } from "../ui/icons";
import { BackLink, Dialog, Notice } from "../ui/parts";
import { PlanWheel, TargetStrip } from "./PlanWheel";

export interface PlanEditorProps {
  isNew: boolean;
  backTo: string;
  backLabel: string;
  /** The client whose target the plan is measured against, when opened from one. */
  clientName: string | null;
  /** True when the plan is with that client: the line reads "Assigned". */
  assigned: boolean;
  values: PlanEditorValues;
  view: PlanVsTarget;
  targetKcal: string | null;
  plannedKcal: string;
  openMeal: number;
  nameError: string | null;
  mealErrors: Record<number, string>;
  /** Keyed "meal.item": a portion the API would refuse. */
  itemErrors: Record<string, string>;
  formError: string | null;
  dirty: boolean;
  busy: boolean;
  offline: boolean;
  notice: string | null;
  error: string | null;
  onName: (name: string) => void;
  onMealName: (meal: number, name: string) => void;
  onToggleMeal: (meal: number) => void;
  onPortion: (meal: number, item: number, by: 1 | -1) => void;
  onRemoveItem: (meal: number, item: number) => void;
  onRemoveMeal: (meal: number) => void;
  onAddMeal: () => void;
  onAddTo: (meal: number) => void;
  onSave: () => void;
  /** PER-210 (C12f pattern): Cancel beside the one Save. */
  onCancel: () => void;
  /** S13: Cancel with unsaved edits asks first. */
  discardAsk: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
}

/**
 * C3 Edit a plan: the macro wheel, the meals and their portions. PER-210:
 * one Save, in the header beside Cancel, as the web builders have it (C12f).
 */
export function PlanEditor(p: PlanEditorProps) {
  const t = useT();
  const first = p.clientName ? firstName(p.clientName) : null;
  const saveLabel = p.busy
    ? t("webCoachTools:say.saving")
    : first && !p.isNew
      ? t("webCoachTools:planEditor.saveChangesFor", { name: first })
      : t("webCoachTools:planEditor.savePlan");
  const saveDisabled = p.busy || p.offline || !p.dirty;
  return (
    <>
      <BackLink to={p.backTo} label={p.backLabel} />
      <header className="lib-head">
        <div>
          <h1 className="h1">
            {p.isNew
              ? t("webCoachTools:planEditor.newTitle")
              : t("webCoachTools:planEditor.editTitle")}
          </h1>
          {first && (
            <span className="sub">
              {[
                p.clientName,
                p.assigned ? assignedLabel() : null,
                t("webCoachTools:planEditor.editsReach", { name: first }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </div>
        <button type="button" className="btn ghost sm" onClick={p.onCancel}>
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onSave}
          disabled={saveDisabled}
        >
          {saveLabel}
        </button>
      </header>
      {p.offline && (
        <Notice tone="info">{t("webCoachTools:planEditor.offline")}</Notice>
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="editor-grid">
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <label className="fl">
            {t("webCoachTools:planEditor.planName")}
            <input
              className="fld"
              value={p.values.name}
              maxLength={PLAN_NAME_MAX * 2}
              placeholder={t("webCoachTools:planEditor.namePlaceholder")}
              aria-invalid={p.nameError ? "true" : undefined}
              onChange={(e) => p.onName(e.target.value)}
            />
            {p.nameError && (
              <span className="err" role="alert">
                {p.nameError}
              </span>
            )}
          </label>
          <PlanWheel view={p.view} />
          <TargetStrip
            targetKcal={p.targetKcal}
            targetLabel={
              first
                ? t("webCoachTools:planEditor.clientTarget", { name: first })
                : t("webCoachTools:planEditor.target")
            }
            plannedKcal={p.plannedKcal}
            view={p.view}
          />
          {!first && (
            <p className="hint" style={{ margin: 0 }}>
              {t("webCoachTools:planEditor.openFromClient")}
            </p>
          )}
        </div>
        <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
          {p.values.meals.map((meal, mi) => {
            const open = p.openMeal === mi;
            const kcal = kcalText(mealTotals(meal).kcal);
            // Shown in place of a blank name; nothing saves these.
            const number = { number: mi + 1 };
            const named =
              meal.name ||
              t("webCoachTools:planEditor.mealNumberInline", number);
            return (
              <section
                key={meal.key}
                className="sec-block"
                aria-label={
                  meal.name || t("webCoachTools:planEditor.mealNumber", number)
                }
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="ibtn"
                    aria-expanded={open}
                    aria-label={
                      open
                        ? t("webCoachTools:planEditor.collapse", {
                            name: named,
                          })
                        : t("webCoachTools:planEditor.expand", { name: named })
                    }
                    onClick={() => p.onToggleMeal(mi)}
                  >
                    {open ? (
                      <IconChevronDown size={16} />
                    ) : (
                      <IconChevron size={16} />
                    )}
                  </button>
                  {open ? (
                    <input
                      className="fld"
                      style={{ flex: 1 }}
                      aria-label={t("webCoachTools:planEditor.mealName")}
                      value={meal.name}
                      maxLength={PLAN_MEAL_NAME_MAX * 2}
                      aria-invalid={p.mealErrors[mi] ? "true" : undefined}
                      onChange={(e) => p.onMealName(mi, e.target.value)}
                    />
                  ) : (
                    <b style={{ flex: 1 }}>
                      {meal.name.trim() ||
                        t("webCoachTools:planEditor.mealNumber", number)}
                    </b>
                  )}
                  <span className="mono">
                    {t("webCoachTools:mealPlans.kcal", { kcal })}
                  </span>
                  {open && p.values.meals.length > 1 && (
                    <button
                      type="button"
                      className="ibtn danger"
                      aria-label={t("webCoachTools:planEditor.remove", {
                        name: named,
                      })}
                      onClick={() => p.onRemoveMeal(mi)}
                    >
                      <IconTrash size={16} />
                    </button>
                  )}
                </div>
                {p.mealErrors[mi] && (
                  <span className="err" role="alert">
                    {p.mealErrors[mi]}
                  </span>
                )}
                {!open && meal.items.length > 0 && (
                  <p className="hint" style={{ margin: "6px 0 0" }}>
                    {meal.items.map((i) => i.name).join(" · ")}
                  </p>
                )}
                {open && (
                  <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                    {meal.items.length === 0 && (
                      <p className="hint" style={{ margin: 0 }}>
                        {t("webCoachTools:planEditor.emptyMeal")}
                      </p>
                    )}
                    {meal.items.map((item, ii) => (
                      <div key={item.key} className="row">
                        <div className="tx">
                          <span className="n">{item.name}</span>
                          <span className="s">{servingText(item)}</span>
                        </div>
                        <div
                          role="group"
                          aria-label={t("webCoachTools:planEditor.portionOf", {
                            name: item.name,
                          })}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <button
                            type="button"
                            className="btn xs ghost"
                            aria-label={t("webCoachTools:planEditor.less", {
                              name: item.name,
                            })}
                            onClick={() => p.onPortion(mi, ii, -1)}
                          >
                            −
                          </button>
                          <span
                            className="mono"
                            style={{ minWidth: 44, textAlign: "center" }}
                          >
                            {portionText(item.servings)}
                          </span>
                          <button
                            type="button"
                            className="btn xs ghost"
                            aria-label={t("webCoachTools:planEditor.more", {
                              name: item.name,
                            })}
                            onClick={() => p.onPortion(mi, ii, 1)}
                          >
                            +
                          </button>
                        </div>
                        <span
                          className="mono"
                          style={{ minWidth: 48, textAlign: "right" }}
                        >
                          {kcalText(item.perServing.kcal * item.servings)}
                        </span>
                        <button
                          type="button"
                          className="ibtn danger"
                          aria-label={t("webCoachTools:planEditor.remove", {
                            name: item.name,
                          })}
                          onClick={() => p.onRemoveItem(mi, ii)}
                        >
                          <IconTrash size={14} />
                        </button>
                        {p.itemErrors[`${mi}.${ii}`] && (
                          <span className="err" role="alert">
                            {p.itemErrors[`${mi}.${ii}`]}
                          </span>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      className="lk"
                      style={{ justifySelf: "start" }}
                      aria-label={t("webCoachTools:planEditor.addTo", {
                        name: named,
                      })}
                      onClick={() => p.onAddTo(mi)}
                    >
                      {t("webCoachTools:planEditor.addFood")}
                    </button>
                  </div>
                )}
              </section>
            );
          })}
          <button
            type="button"
            className="btn ghost sm"
            style={{ justifySelf: "start" }}
            onClick={p.onAddMeal}
          >
            <IconPlus size={16} />
            {t("webCoachTools:planEditor.addMeal")}
          </button>
          {p.formError && (
            <span className="err" role="alert">
              {p.formError}
            </span>
          )}
        </div>
      </div>
      {p.discardAsk && (
        <Dialog
          title={t("webCoachTools:planEditor.discardTitle")}
          onClose={p.onKeepEditing}
        >
          <p className="sub" style={{ margin: 0 }}>
            {t("webCoachTools:planEditor.discardBody")}
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onKeepEditing}
            >
              {t("webCoachTools:planEditor.keepEditing")}
            </button>
            <button type="button" className="btn dang sm" onClick={p.onDiscard}>
              {t("webCoachTools:planEditor.discard")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
