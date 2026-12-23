import { useId } from "react";
import { plainNumber } from "@/lib/locale";
import { useT } from "@/lib/useT";
import { AMOUNT_CHIPS } from "../lib/foodPicking";
import { rowKey } from "../lib/mealPlans";
import { IconCheck, IconPlus } from "../ui/icons";
import { Dialog, Notice } from "../ui/parts";

export type AddTab = "foods" | "recipes" | "meals";

export interface AddRow {
  id: string;
  name: string;
  sub: string;
  kcal: string;
}

/** N31 on the web: one item's amount, with what it holds, before it's added. */
export interface AmountPanel {
  name: string;
  /** "1 serving = 100 g" / "1 portion" */
  serving: string;
  amount: string;
  /** The chip value the typed amount equals, if any. */
  chip: number | null;
  error: string | null;
  /** "309" */
  kcal: string;
  /** "33P 0C 20F" */
  macros: string;
  /** "150 g" for a food; null otherwise. */
  total: string | null;
  onAmount: (text: string) => void;
  onChip: (value: number) => void;
  onBack: () => void;
  onAdd: () => void;
}

export interface AddToMealDialogProps {
  planName: string;
  mealName: string;
  tab: AddTab;
  query: string;
  rows: AddRow[] | null;
  /** Shown instead of rows (e.g. "Type to search foods"). */
  empty: string;
  selected: Set<string>;
  offline: boolean;
  error: string | null;
  /** The amount panel for one row, in place of the list. */
  amount: AmountPanel | null;
  /** "Create a recipe" / "Create a saved meal" on those tabs. */
  createLabel: string | null;
  onTab: (tab: AddTab) => void;
  onQuery: (q: string) => void;
  onToggle: (key: string) => void;
  onOpenAmount: (key: string) => void;
  onCreate: () => void;
  onAdd: () => void;
  onClose: () => void;
}

const TABS = [
  ["foods", "webCoachTools:addToMeal.tabFoods"],
  ["recipes", "webCoachTools:addToMeal.tabRecipes"],
  ["meals", "webCoachTools:addToMeal.tabMeals"],
] as const;

/**
 * C4 Add to a meal: foods, your recipes and saved meals. Tick to add one
 * each, or Amount to set how much first and see what it holds (the phone's
 * "tap a food for its amount"). Your recipes and Saved meals can be made here.
 */
export function AddToMealDialog(p: AddToMealDialogProps) {
  const t = useT();
  const n = p.selected.size;
  if (p.amount) {
    return (
      <Dialog
        title={t("webCoachTools:addToMeal.title", { meal: p.mealName })}
        onClose={p.onClose}
      >
        <AmountView {...p.amount} mealName={p.mealName} />
      </Dialog>
    );
  }
  return (
    <Dialog
      title={t("webCoachTools:addToMeal.title", { meal: p.mealName })}
      onClose={p.onClose}
    >
      <div style={{ display: "grid", gap: 12 }}>
        <span className="hint">
          {t("webCoachTools:addToMeal.planLine", { name: p.planName })}
        </span>
        <input
          className="fld"
          type="search"
          placeholder={t("webCoachTools:addToMeal.search")}
          aria-label={t("webCoachTools:addToMeal.search")}
          value={p.query}
          onChange={(e) => p.onQuery(e.target.value)}
        />
        <div
          className="seg"
          role="radiogroup"
          aria-label={t("webCoachTools:addToMeal.from")}
        >
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={p.tab === key}
              onClick={() => p.onTab(key)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        {p.offline && p.tab === "foods" && (
          <Notice tone="info">{t("webCoachTools:addToMeal.offline")}</Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div
          role="group"
          aria-label={t("webCoachTools:addToMeal.results")}
          style={{ display: "grid", gap: 4, maxHeight: 360, overflow: "auto" }}
        >
          {p.rows === null ? (
            <p className="sub">{t("common:loadingEllipsis")}</p>
          ) : p.rows.length === 0 ? (
            <p className="hint">{p.empty}</p>
          ) : (
            p.rows.map((r) => {
              const key = rowKey(p.tab, r.id);
              const on = p.selected.has(key);
              return (
                <div
                  key={key}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <button
                    type="button"
                    className="row"
                    style={{ flex: 1, minWidth: 0 }}
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => p.onToggle(key)}
                  >
                    <span
                      aria-hidden="true"
                      className={`check ${on ? "done" : "todo"}`}
                    >
                      {on && <IconCheck size={14} />}
                    </span>
                    <span className="tx">
                      <span className="n">{r.name}</span>
                      <span className="s">{r.sub}</span>
                    </span>
                    <span className="mono">{r.kcal}</span>
                  </button>
                  <button
                    type="button"
                    className="btn xs ghost"
                    aria-label={t("webCoachTools:addToMeal.chooseAmount", {
                      name: r.name,
                    })}
                    onClick={() => p.onOpenAmount(key)}
                  >
                    {t("webCoachTools:addToMeal.amount")}
                  </button>
                </div>
              );
            })
          )}
        </div>
        {p.createLabel && (
          <button
            type="button"
            className="lk"
            style={{ justifySelf: "start" }}
            disabled={p.offline}
            onClick={p.onCreate}
          >
            <IconPlus size={14} /> {p.createLabel}
          </button>
        )}
        <button
          type="button"
          className="btn v"
          disabled={n === 0}
          onClick={p.onAdd}
        >
          {n > 0
            ? t("webCoachTools:addToMeal.addItems", {
                count: n,
                meal: p.mealName,
              })
            : t("webCoachTools:addToMeal.pick")}
        </button>
      </div>
    </Dialog>
  );
}

function AmountView(p: AmountPanel & { mealName: string }) {
  const t = useT();
  const id = useId();
  return (
    <form
      style={{ display: "grid", gap: 12 }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        p.onAdd();
      }}
    >
      <div className="tx" style={{ display: "grid", gap: 2 }}>
        <b>{p.name}</b>
        <span className="hint">{p.serving}</span>
      </div>
      <div>
        <label className="fl" htmlFor={`${id}-amt`}>
          {t("webCoachTools:addToMeal.servings")}
        </label>
        <input
          id={`${id}-amt`}
          className="fld mono"
          inputMode="decimal"
          value={p.amount}
          aria-invalid={p.error ? "true" : undefined}
          aria-describedby={p.error ? `${id}-err` : undefined}
          onChange={(e) => p.onAmount(e.target.value)}
        />
        {p.error && (
          <span id={`${id}-err`} className="err" role="alert">
            {p.error}
          </span>
        )}
      </div>
      <div
        className="seg"
        role="radiogroup"
        aria-label={t("webCoachTools:addToMeal.quickAmounts")}
      >
        {AMOUNT_CHIPS.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={p.chip === c.value}
            aria-label={t("webCoachTools:addToMeal.chip", {
              count: c.value,
              number: plainNumber(c.value),
            })}
            onClick={() => p.onChip(c.value)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="kv">
        <span>{p.total ?? t("webCoachTools:addToMeal.thisAmount")}</span>
        <b className="mono">
          {t("webCoachTools:addToMeal.kcalLine", {
            kcal: p.kcal,
            macros: p.macros,
          })}
        </b>
      </div>
      <div className="footer-bar">
        <button type="button" className="btn ghost sm" onClick={p.onBack}>
          {t("webCoachTools:addToMeal.back")}
        </button>
        <button type="submit" className="btn v sm">
          {t("webCoachTools:addToMeal.add", { meal: p.mealName })}
        </button>
      </div>
    </form>
  );
}
