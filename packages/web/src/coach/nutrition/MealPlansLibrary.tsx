import { useState } from "react";
import { plainNumber } from "@/lib/locale";
import { useT } from "@/lib/useT";
import type { CoachRecipe, CoachSavedMeal, LibraryPlan } from "../api/types";
import { LibraryTabs } from "../forms/FormsLibrary";
import "../library/library.css";
import { editedLabel } from "../library/programmes";
import {
  kcalText,
  macroLine,
  planDetailLine,
  recipePortion,
  recipeSubline,
} from "../lib/mealPlans";
import {
  IconChevron,
  IconMore,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSend,
  IconTrash,
} from "../ui/icons";
import { Dialog, LoadError, Notice, OfflineBanner } from "../ui/parts";
import {
  clientCountOf,
  clientsLabel,
  matchesQuery,
  mealKcal,
  mealSummary,
  savedMealLine,
} from "./mealPlansLibrary";

export type LibraryNutritionTab = "plans" | "recipes" | "meals";

export interface MealPlansLibraryProps {
  tab: LibraryNutritionTab;
  /** null = first load. */
  plans: LibraryPlan[] | null;
  recipes: CoachRecipe[] | null;
  meals: CoachSavedMeal[] | null;
  /**
   * PER-197 counts: plan id → active clients who have it now. null while it
   * loads or from an API that doesn't say (the column then reads "—").
   */
  clientCounts: Record<string, number> | null;
  query: string;
  /** The row picked for the side panel; the first shown row when none. */
  selectedId: string | null;
  offlineAsOf: string | null;
  notice: string | null;
  error: string | null;
  /** The plans couldn't load and nothing is cached. */
  loadError: string | null;
  confirmDelete: LibraryPlan | null;
  deleting: boolean;
  onTab: (tab: LibraryNutritionTab) => void;
  onQuery: (q: string) => void;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onNew: () => void;
  onEdit: (planId: string) => void;
  onSend: (planId: string) => void;
  onAskDelete: (planId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onShareRecipe: (recipeId: string) => void;
  /** Make or edit a recipe / saved meal in the coach's own library. */
  onNewRecipe: () => void;
  onEditRecipe: (recipeId: string) => void;
  onNewMeal: () => void;
  onEditMeal: (mealId: string) => void;
}

const SEARCH = {
  plans: "webCoachTools:foodLibrary.searchPlans",
  recipes: "webCoachTools:foodLibrary.searchRecipes",
  meals: "webCoachTools:foodLibrary.searchMeals",
} as const;

const count = (list: unknown[] | null) => (list ? ` ${list.length}` : "");

const NEW_LABEL = {
  plans: "webCoachTools:foodLibrary.newPlan",
  recipes: "webCoachTools:foodLibrary.newRecipe",
  meals: "webCoachTools:foodLibrary.newSavedMeal",
} as const;

/**
 * Library → Meal plans (PER-210, canvas C5a): search, Plans · Recipes ·
 * Meals, a C12a table with a chevron per row and round actions on hover,
 * and the picked row in a side panel beside it.
 */
export function MealPlansLibrary(p: MealPlansLibraryProps) {
  const t = useT();
  const tabs: [LibraryNutritionTab, string][] = [
    ["plans", `${t("webCoachTools:foodLibrary.tabPlans")}${count(p.plans)}`],
    [
      "recipes",
      `${t("webCoachTools:foodLibrary.tabRecipes")}${count(p.recipes)}`,
    ],
    ["meals", `${t("webCoachTools:foodLibrary.tabMeals")}${count(p.meals)}`],
  ];
  return (
    <>
      <LibraryTabs
        current="meal-plans"
        counts={{ mealPlans: p.plans ? p.plans.length : null }}
      />
      <header className="lib-head">
        <div>
          <h1 className="h1">{t("webCoachTools:say.mealPlans")}</h1>
          <span className="sub">{t("webCoachTools:foodLibrary.intro")}</span>
        </div>
        <label
          className="search-field"
          style={{ width: 260, maxWidth: "100%" }}
        >
          <IconSearch size={16} />
          <span className="sr-only">{t(SEARCH[p.tab])}</span>
          <input
            type="search"
            className="fld"
            placeholder={t(SEARCH[p.tab])}
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn v sm"
          onClick={
            p.tab === "recipes"
              ? p.onNewRecipe
              : p.tab === "meals"
                ? p.onNewMeal
                : p.onNew
          }
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          {t(NEW_LABEL[p.tab])}
        </button>
      </header>
      {p.offlineAsOf !== null && (
        <OfflineBanner
          subject={t("webCoachTools:foodLibrary.offlineSubject")}
          asOf={p.offlineAsOf}
        />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="mp-segs">
        <div
          className="seg"
          role="radiogroup"
          aria-label={t("webCoachTools:foodLibrary.show")}
        >
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={p.tab === key}
              onClick={() => p.onTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {p.tab === "plans" && <Plans {...p} />}
      {p.tab === "recipes" && <Recipes {...p} />}
      {p.tab === "meals" && <Meals {...p} />}
      {p.confirmDelete && (
        <Dialog
          title={t("webCoachTools:foodLibrary.deleteTitle", {
            name: p.confirmDelete.name,
          })}
          onClose={p.onCancelDelete}
        >
          <p className="sub" style={{ margin: 0 }}>
            {t("webCoachTools:foodLibrary.deleteBody")}
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onCancelDelete}
            >
              {t("common:cancel")}
            </button>
            <button
              type="button"
              className="btn dang sm"
              onClick={p.onConfirmDelete}
              disabled={p.deleting}
            >
              {p.deleting
                ? t("webCoachTools:foodLibrary.deleting")
                : t("common:delete")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="lib-skel" />
      ))}
    </div>
  );
}

const NO_MATCH = {
  plans: "webCoachTools:foodLibrary.noMatchPlans",
  recipes: "webCoachTools:foodLibrary.noMatchRecipes",
  meals: "webCoachTools:foodLibrary.noMatchMeals",
} as const;

/** S3: the search finds nothing. */
function NothingMatches({
  what,
  onClear,
}: {
  what: keyof typeof NO_MATCH;
  onClear: () => void;
}) {
  const t = useT();
  return (
    <div className="lib-empty">
      <h2 className="h2">{t("webCoachTools:foodLibrary.nothingHere")}</h2>
      <span className="sub">{t(NO_MATCH[what])}</span>
      <button type="button" className="btn ghost sm" onClick={onClear}>
        {t("webCoachTools:foodLibrary.clearSearch")}
      </button>
    </div>
  );
}

function pick<T extends { id: string }>(rows: T[], id: string | null): T {
  return rows.find((r) => r.id === id) ?? rows[0]!;
}

// ─── Plans ─────────────────────────────────────────────────────────────────

function Plans(p: MealPlansLibraryProps) {
  const t = useT();
  if (p.plans === null) {
    if (p.loadError) {
      return <LoadError message={p.loadError} onRetry={p.onRetry} />;
    }
    return <Skeleton label={t("webCoachTools:foodLibrary.loadingPlans")} />;
  }
  if (p.plans.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">{t("webCoachTools:foodLibrary.noPlans")}</h2>
        <span className="sub">
          {t("webCoachTools:foodLibrary.noPlansHint")}
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNew}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          {t("webCoachTools:foodLibrary.newPlan")}
        </button>
      </div>
    );
  }
  const shown = p.plans.filter((plan) => matchesQuery(plan.name, p.query));
  if (shown.length === 0) {
    return <NothingMatches what="plans" onClear={() => p.onQuery("")} />;
  }
  const selected = pick(shown, p.selectedId);
  return (
    <div className="lib-split">
      <div className="lib-table-wrap">
        <table className="roster mp-table">
          <thead>
            <tr>
              <th>{t("webCoachTools:foodLibrary.name")}</th>
              <th>{t("webCoachTools:foodLibrary.kcal")}</th>
              <th>{t("webCoachTools:foodLibrary.macros")}</th>
              <th>{t("webCoachTools:say.clients")}</th>
              <th>{t("webCoachTools:foodLibrary.updated")}</th>
              <th>
                <span className="sr-only">
                  {t("webCoachTools:foodLibrary.actions")}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((plan) => (
              <PlanRow
                key={plan.id}
                plan={plan}
                selected={plan.id === selected.id}
                {...p}
              />
            ))}
          </tbody>
        </table>
        <p className="hint lib-foot">
          {t("webCoachTools:foodLibrary.planFoot")}
        </p>
      </div>
      <PlanPanel plan={selected} {...p} />
    </div>
  );
}

function PlanRow(
  p: MealPlansLibraryProps & { plan: LibraryPlan; selected: boolean },
) {
  const t = useT();
  const [menu, setMenu] = useState(false);
  const offline = p.offlineAsOf !== null;
  const plan = p.plan;
  const clients =
    p.clientCounts === null ? null : clientCountOf(p.clientCounts, plan.id);
  return (
    <tr
      className="lib-row"
      aria-selected={p.selected}
      onClick={() => p.onSelect(plan.id)}
    >
      <td>
        <button
          type="button"
          className="lib-name"
          aria-pressed={p.selected}
          onClick={(e) => {
            e.stopPropagation();
            p.onSelect(plan.id);
          }}
        >
          {plan.name}
        </button>
      </td>
      <td className="mono">{kcalText(plan.totals.kcal)}</td>
      <td className="lib-len">{macroLine(plan.totals)}</td>
      <td className={`mono lib-on${clients ? "" : " none"}`}>
        {clients === null ? "—" : clients}
      </td>
      <td className="lib-upd">{editedLabel(plan.updatedAt)}</td>
      <td
        className="lib-actions-cell mp-actions"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="lib-chev" aria-hidden="true">
          <IconChevron size={16} />
        </span>
        <div className="lib-actions">
          <button
            type="button"
            className="lib-round"
            onClick={() => p.onSend(plan.id)}
            disabled={offline}
            aria-label={t("webCoachTools:foodLibrary.sendPlan", {
              name: plan.name,
            })}
            title={t("webCoachTools:say.send")}
          >
            <IconSend size={16} />
          </button>
          <div className="lib-menu">
            <button
              type="button"
              className="lib-round"
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-label={t("webCoachTools:foodLibrary.moreFor", {
                name: plan.name,
              })}
              title={t("webCoachTools:foodLibrary.more")}
              onClick={() => setMenu(!menu)}
            >
              <IconMore size={16} />
            </button>
            {menu && (
              <div
                role="menu"
                onKeyDown={(e) => e.key === "Escape" && setMenu(false)}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    p.onEdit(plan.id);
                  }}
                >
                  {t("webCoachTools:foodLibrary.edit")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  disabled={offline}
                  onClick={() => {
                    setMenu(false);
                    p.onAskDelete(plan.id);
                  }}
                >
                  {t("common:delete")}
                </button>
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}

/** C5a side panel: the plan, its meals, who has it, Edit and Send. */
function PlanPanel(p: MealPlansLibraryProps & { plan: LibraryPlan }) {
  const t = useT();
  const plan = p.plan;
  const offline = p.offlineAsOf !== null;
  const clients =
    p.clientCounts === null ? null : clientCountOf(p.clientCounts, plan.id);
  return (
    <aside className="lib-side mp-side" aria-label={plan.name}>
      <p className="eb mp-eb">{t("webCoachTools:say.mealPlan")}</p>
      <h2 className="h2 mp-title">{plan.name}</h2>
      <span className="sub">{planDetailLine(plan)}</span>
      <p className="eb mp-sec">{t("webCoachTools:foodLibrary.meals")}</p>
      {plan.meals.length === 0 ? (
        <p className="hint" style={{ margin: 0 }}>
          {t("webCoachTools:foodLibrary.noMeals")}
        </p>
      ) : (
        <ul className="mp-meals">
          {plan.meals.map((meal) => (
            <li key={meal.id}>
              <span className="tx">
                <b>{meal.name}</b>
                {meal.items.length > 0 && <span>{mealSummary(meal)}</span>}
              </span>
              <span className="mono">{mealKcal(meal)}</span>
            </li>
          ))}
        </ul>
      )}
      {clients !== null && (
        <>
          <p className="eb mp-sec">{t("webCoachTools:say.clients")}</p>
          <span>
            <span className={`pl ${clients > 0 ? "plV" : "idle"}`}>
              {clientsLabel(clients)}
            </span>
          </span>
        </>
      )}
      <div className="lib-half" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => p.onEdit(plan.id)}
        >
          <IconPencil size={16} />
          {t("webCoachTools:foodLibrary.edit")}
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={() => p.onSend(plan.id)}
          disabled={offline}
        >
          <IconSend size={16} />
          {t("webCoachTools:say.send")}
        </button>
      </div>
      <button
        type="button"
        className="lk quiet mp-del"
        onClick={() => p.onAskDelete(plan.id)}
        disabled={offline}
      >
        <IconTrash size={14} />
        {t("webCoachTools:foodLibrary.deleteFromLibrary")}
      </button>
      {offline && (
        <span className="hint">
          {t("webCoachTools:foodLibrary.needConnection")}
        </span>
      )}
    </aside>
  );
}

// ─── Recipes ───────────────────────────────────────────────────────────────

function Recipes(p: MealPlansLibraryProps) {
  const t = useT();
  if (p.recipes === null)
    return <Skeleton label={t("webCoachTools:foodLibrary.loadingRecipes")} />;
  if (p.recipes.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">{t("webCoachTools:foodLibrary.noRecipes")}</h2>
        <span className="sub">
          {t("webCoachTools:foodLibrary.noRecipesHint")}
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNewRecipe}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          {t("webCoachTools:foodLibrary.createRecipe")}
        </button>
      </div>
    );
  }
  const shown = p.recipes.filter((r) => matchesQuery(r.name, p.query));
  if (shown.length === 0) {
    return <NothingMatches what="recipes" onClear={() => p.onQuery("")} />;
  }
  const selected = pick(shown, p.selectedId);
  const offline = p.offlineAsOf !== null;
  return (
    <div className="lib-split">
      <div className="lib-table-wrap">
        <table className="roster mp-table">
          <thead>
            <tr>
              <th>{t("webCoachTools:foodLibrary.name")}</th>
              <th>{t("webCoachTools:foodLibrary.source")}</th>
              <th>{t("webCoachTools:foodLibrary.portions")}</th>
              <th>{t("webCoachTools:foodLibrary.kcal")}</th>
              <th>
                <span className="sr-only">
                  {t("webCoachTools:foodLibrary.actions")}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={r.id}
                className="lib-row"
                aria-selected={r.id === selected.id}
                onClick={() => p.onSelect(r.id)}
              >
                <td>
                  <button
                    type="button"
                    className="lib-name"
                    aria-pressed={r.id === selected.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      p.onSelect(r.id);
                    }}
                  >
                    {r.name}
                  </button>
                </td>
                <td className="lib-upd">
                  {r.sourceUrl
                    ? t("webCoachTools:foodLibrary.imported")
                    : t("webCoachTools:foodLibrary.recipe")}
                </td>
                <td className="mono">{plainNumber(r.servings)}</td>
                <td className="mono">{kcalText(recipePortion(r).kcal)}</td>
                <td
                  className="lib-actions-cell mp-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="lib-chev" aria-hidden="true">
                    <IconChevron size={16} />
                  </span>
                  <div className="lib-actions">
                    <button
                      type="button"
                      className="lib-round"
                      onClick={() => p.onShareRecipe(r.id)}
                      disabled={offline}
                      aria-label={t("webCoachTools:foodLibrary.shareRecipe", {
                        name: r.name,
                      })}
                      title={t("webCoachTools:foodLibrary.share")}
                    >
                      <IconSend size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className="lib-side mp-side" aria-label={selected.name}>
        <p className="eb mp-eb">{t("webCoachTools:foodLibrary.recipe")}</p>
        <h2 className="h2 mp-title">{selected.name}</h2>
        <span className="sub">{recipeSubline(selected)}</span>
        <div className="kv">
          <span>{t("webCoachTools:foodLibrary.portion")}</span>
          <b className="mono">
            {t("webCoachTools:foodLibrary.kcalLine", {
              kcal: kcalText(recipePortion(selected).kcal),
              macros: macroLine(recipePortion(selected)),
            })}
          </b>
        </div>
        <button
          type="button"
          className="btn v sm"
          style={{ marginTop: 8 }}
          onClick={() => p.onShareRecipe(selected.id)}
          disabled={offline}
        >
          <IconSend size={16} />
          {t("webCoachTools:foodLibrary.shareWithClient")}
        </button>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => p.onEditRecipe(selected.id)}
          disabled={offline}
          aria-label={t("webCoachTools:foodLibrary.editName", {
            name: selected.name,
          })}
        >
          <IconPencil size={16} />
          {t("webCoachTools:foodLibrary.edit")}
        </button>
      </aside>
    </div>
  );
}

// ─── Saved meals ───────────────────────────────────────────────────────────

function Meals(p: MealPlansLibraryProps) {
  const t = useT();
  if (p.meals === null)
    return <Skeleton label={t("webCoachTools:foodLibrary.loadingMeals")} />;
  if (p.meals.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">{t("webCoachTools:foodLibrary.noSavedMeals")}</h2>
        <span className="sub">
          {t("webCoachTools:foodLibrary.noSavedMealsHint")}
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNewMeal}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          {t("webCoachTools:foodLibrary.createSavedMeal")}
        </button>
      </div>
    );
  }
  const shown = p.meals.filter((m) => matchesQuery(m.name, p.query));
  if (shown.length === 0) {
    return <NothingMatches what="meals" onClear={() => p.onQuery("")} />;
  }
  const selected = pick(shown, p.selectedId);
  const macros = (m: CoachSavedMeal) => ({
    kcal: m.totalKcal,
    proteinG: m.totalProteinG,
    carbsG: m.totalCarbsG,
    fatG: m.totalFatG,
  });
  return (
    <div className="lib-split">
      <div className="lib-table-wrap">
        <table className="roster mp-table">
          <thead>
            <tr>
              <th>{t("webCoachTools:foodLibrary.name")}</th>
              <th>{t("webCoachTools:foodLibrary.foods")}</th>
              <th>{t("webCoachTools:foodLibrary.kcal")}</th>
              <th>{t("webCoachTools:foodLibrary.macros")}</th>
              <th>
                <span className="sr-only">
                  {t("webCoachTools:foodLibrary.open")}
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr
                key={m.id}
                className="lib-row"
                aria-selected={m.id === selected.id}
                onClick={() => p.onSelect(m.id)}
              >
                <td>
                  <button
                    type="button"
                    className="lib-name"
                    aria-pressed={m.id === selected.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      p.onSelect(m.id);
                    }}
                  >
                    {m.name}
                  </button>
                </td>
                <td className="mono">{m.itemCount ?? "—"}</td>
                <td className="mono">{kcalText(m.totalKcal)}</td>
                <td className="lib-len">{macroLine(macros(m))}</td>
                <td className="mp-chev-cell" aria-hidden="true">
                  <span className="lib-chevron">
                    <IconChevron size={16} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <aside className="lib-side mp-side" aria-label={selected.name}>
        <p className="eb mp-eb">{t("webCoachTools:foodLibrary.savedMeal")}</p>
        <h2 className="h2 mp-title">{selected.name}</h2>
        <span className="sub">{savedMealLine(selected)}</span>
        <div className="kv">
          <span>{t("webCoachTools:foodLibrary.total")}</span>
          <b className="mono">
            {t("webCoachTools:foodLibrary.kcalLine", {
              kcal: kcalText(selected.totalKcal),
              macros: macroLine(macros(selected)),
            })}
          </b>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          {t("webCoachTools:foodLibrary.addToPlanHint")}
        </p>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => p.onEditMeal(selected.id)}
          disabled={p.offlineAsOf !== null}
          aria-label={t("webCoachTools:foodLibrary.editName", {
            name: selected.name,
          })}
        >
          <IconPencil size={16} />
          {t("webCoachTools:foodLibrary.edit")}
        </button>
      </aside>
    </div>
  );
}
