import { useState } from "react";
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

const SEARCH: Record<LibraryNutritionTab, string> = {
  plans: "Search plans",
  recipes: "Search recipes",
  meals: "Search meals",
};

const count = (list: unknown[] | null) => (list ? ` ${list.length}` : "");

const NEW_LABEL: Record<LibraryNutritionTab, string> = {
  plans: "New plan",
  recipes: "New recipe",
  meals: "New saved meal",
};

/**
 * Library → Meal plans (PER-210, canvas C5a): search, Plans · Recipes ·
 * Meals, a C12a table with a chevron per row and round actions on hover,
 * and the picked row in a side panel beside it.
 */
export function MealPlansLibrary(p: MealPlansLibraryProps) {
  const tabs: [LibraryNutritionTab, string][] = [
    ["plans", `Plans${count(p.plans)}`],
    ["recipes", `Recipes${count(p.recipes)}`],
    ["meals", `Meals${count(p.meals)}`],
  ];
  return (
    <>
      <LibraryTabs
        current="meal-plans"
        counts={{ mealPlans: p.plans ? p.plans.length : null }}
      />
      <header className="lib-head">
        <div>
          <h1 className="h1">Meal plans</h1>
          <span className="sub">Your plans, recipes and meals.</span>
        </div>
        <label
          className="search-field"
          style={{ width: 260, maxWidth: "100%" }}
        >
          <IconSearch size={16} />
          <span className="sr-only">{SEARCH[p.tab]}</span>
          <input
            type="search"
            className="fld"
            placeholder={SEARCH[p.tab]}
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
          {NEW_LABEL[p.tab]}
        </button>
      </header>
      {p.offlineAsOf !== null && (
        <OfflineBanner subject="your library" asOf={p.offlineAsOf} />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="mp-segs">
        <div className="seg" role="radiogroup" aria-label="Show">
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
          title={`Delete ${p.confirmDelete.name}?`}
          onClose={p.onCancelDelete}
        >
          <p className="sub" style={{ margin: 0 }}>
            It leaves your library, and clients you sent it to stop seeing it.
            Food they have already logged stays in their diary.
          </p>
          <div className="footer-bar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onCancelDelete}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn dang sm"
              onClick={p.onConfirmDelete}
              disabled={p.deleting}
            >
              {p.deleting ? "Deleting…" : "Delete"}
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

/** S3: the search finds nothing. */
function NothingMatches({
  what,
  onClear,
}: {
  what: string;
  onClear: () => void;
}) {
  return (
    <div className="lib-empty">
      <h2 className="h2">Nothing here</h2>
      <span className="sub">No {what} match that search.</span>
      <button type="button" className="btn ghost sm" onClick={onClear}>
        Clear search
      </button>
    </div>
  );
}

function pick<T extends { id: string }>(rows: T[], id: string | null): T {
  return rows.find((r) => r.id === id) ?? rows[0]!;
}

// ─── Plans ─────────────────────────────────────────────────────────────────

function Plans(p: MealPlansLibraryProps) {
  if (p.plans === null) {
    if (p.loadError) {
      return <LoadError message={p.loadError} onRetry={p.onRetry} />;
    }
    return <Skeleton label="Loading your meal plans" />;
  }
  if (p.plans.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">No plans yet</h2>
        <span className="sub">
          Build one, then send it to a client with a note.
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNew}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          New plan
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
              <th>Name</th>
              <th>Kcal</th>
              <th>Macros</th>
              <th>Clients</th>
              <th>Updated</th>
              <th>
                <span className="sr-only">Actions</span>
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
          Pick a plan to see its meals. Hover a row to send it.
        </p>
      </div>
      <PlanPanel plan={selected} {...p} />
    </div>
  );
}

function PlanRow(
  p: MealPlansLibraryProps & { plan: LibraryPlan; selected: boolean },
) {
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
            aria-label={`Send ${plan.name} to a client`}
            title="Send"
          >
            <IconSend size={16} />
          </button>
          <div className="lib-menu">
            <button
              type="button"
              className="lib-round"
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-label={`More for ${plan.name}`}
              title="More"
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
                  Edit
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
                  Delete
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
  const plan = p.plan;
  const offline = p.offlineAsOf !== null;
  const clients =
    p.clientCounts === null ? null : clientCountOf(p.clientCounts, plan.id);
  return (
    <aside className="lib-side mp-side" aria-label={plan.name}>
      <p className="eb mp-eb">Meal plan</p>
      <h2 className="h2 mp-title">{plan.name}</h2>
      <span className="sub">{planDetailLine(plan)}</span>
      <p className="eb mp-sec">Meals</p>
      {plan.meals.length === 0 ? (
        <p className="hint" style={{ margin: 0 }}>
          No meals yet. Edit the plan to add some.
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
          <p className="eb mp-sec">Clients</p>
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
          Edit
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={() => p.onSend(plan.id)}
          disabled={offline}
        >
          <IconSend size={16} />
          Send
        </button>
      </div>
      <button
        type="button"
        className="lk quiet mp-del"
        onClick={() => p.onAskDelete(plan.id)}
        disabled={offline}
      >
        <IconTrash size={14} />
        Delete from Library
      </button>
      {offline && (
        <span className="hint">Sending and deleting need a connection.</span>
      )}
    </aside>
  );
}

// ─── Recipes ───────────────────────────────────────────────────────────────

function Recipes(p: MealPlansLibraryProps) {
  if (p.recipes === null) return <Skeleton label="Loading your recipes" />;
  if (p.recipes.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">No recipes yet</h2>
        <span className="sub">
          Make one from foods here, or save one in the app. Add it to any plan.
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNewRecipe}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          Create a recipe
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
              <th>Name</th>
              <th>Source</th>
              <th>Portions</th>
              <th>Kcal</th>
              <th>
                <span className="sr-only">Actions</span>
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
                  {r.sourceUrl ? "Imported from a link" : "Recipe"}
                </td>
                <td className="mono">{r.servings}</td>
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
                      aria-label={`Share ${r.name} with a client`}
                      title="Share"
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
        <p className="eb mp-eb">Recipe</p>
        <h2 className="h2 mp-title">{selected.name}</h2>
        <span className="sub">{recipeSubline(selected)}</span>
        <div className="kv">
          <span>A portion</span>
          <b className="mono">
            {kcalText(recipePortion(selected).kcal)} kcal ·{" "}
            {macroLine(recipePortion(selected))}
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
          Share with a client
        </button>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => p.onEditRecipe(selected.id)}
          disabled={offline}
          aria-label={`Edit ${selected.name}`}
        >
          <IconPencil size={16} />
          Edit
        </button>
      </aside>
    </div>
  );
}

// ─── Saved meals ───────────────────────────────────────────────────────────

function Meals(p: MealPlansLibraryProps) {
  if (p.meals === null) return <Skeleton label="Loading your saved meals" />;
  if (p.meals.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">No saved meals yet</h2>
        <span className="sub">
          Make one from foods and your recipes here, or save one in the app.
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onNewMeal}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          Create a saved meal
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
              <th>Name</th>
              <th>Foods</th>
              <th>Kcal</th>
              <th>Macros</th>
              <th>
                <span className="sr-only">Open</span>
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
        <p className="eb mp-eb">Saved meal</p>
        <h2 className="h2 mp-title">{selected.name}</h2>
        <span className="sub">{savedMealLine(selected)}</span>
        <div className="kv">
          <span>Total</span>
          <b className="mono">
            {kcalText(selected.totalKcal)} kcal · {macroLine(macros(selected))}
          </b>
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Add it to a plan from the plan editor’s Add food.
        </p>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => p.onEditMeal(selected.id)}
          disabled={p.offlineAsOf !== null}
          aria-label={`Edit ${selected.name}`}
        >
          <IconPencil size={16} />
          Edit
        </button>
      </aside>
    </div>
  );
}
