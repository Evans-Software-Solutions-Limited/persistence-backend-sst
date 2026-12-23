import { useCallback, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import type { Food, Meal, MealItemInput } from "@/domain/models/nutrition";
import { mealItemsTotals } from "@/domain/services/libraryEdit";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { isLocalMealId, useGetMeal } from "@/ui/hooks/useGetMeal";
import { useSearchFoods } from "@/ui/hooks/useSearchFoods";
import { useUpdateMeal } from "@/ui/hooks/useUpdateMeal";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import {
  MealEditPresenter,
  type MealEditResultVM,
  type MealEditRowVM,
} from "@/ui/presenters/fuel/MealEditPresenter";
import { LibraryEditGatePresenter } from "@/ui/presenters/fuel/LibraryEditGatePresenter";
import { displayLocale, plainNumber } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import {
  displayDefaultName,
  nameToStore,
} from "@/domain/services/userMeals.service";
import { parseTypedNumber } from "@/shared/utils/typed-number";

/**
 * `/(app)/fuel/meal-edit?id=` — Edit meal. Waits for `GET /meals/:id` (the
 * list omits items) to settle, or fail offline and fall back to a cached copy
 * that has its items, then opens the form. Save sends the name and the whole
 * list through the offline queue (`useUpdateMeal` → `PUT /meals/:id`), the
 * same body the coach web sends; the server re-totals.
 */
export function MealEditContainer() {
  const t = useT();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const meal = useGetMeal(id);
  const onBack = useCallback(() => router.back(), []);

  const settled =
    isLocalMealId(id) ||
    (!meal.isRefreshing && (!meal.isStale || meal.error !== null));
  const m = meal.gone ? null : meal.data;
  if (settled && m && m.items.length > 0) {
    return <MealEditForm key={m.id} meal={m} />;
  }
  return (
    <LibraryEditGatePresenter
      title={t("fuel:mealsEdit.title")}
      state={settled ? "unavailable" : "loading"}
      onBack={onBack}
      testID="meal-edit-gate"
    />
  );
}

type Row = {
  key: string;
  kind: "food" | "recipe";
  /** The food's or recipe's id. */
  id: string;
  /**
   * The name the read carried (or the pick's); null → looked up from the
   * food / recipe cache at render (the session may still be loading when
   * the form mounts).
   */
  name: string | null;
  servingsText: string;
};

const round = (n: number) => Math.round(n);

export function MealEditForm({ meal }: { meal: Meal }) {
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const updateMeal = useUpdateMeal();

  const keySeq = useRef(0);
  const nextKey = useCallback(() => {
    keySeq.current += 1;
    return `row-${keySeq.current}`;
  }, []);

  const getFood = useCallback(
    (foodId: string) => storage.getCachedFoodById(foodId),
    [storage],
  );
  const getRecipe = useCallback(
    (recipeId: string) =>
      userId ? storage.getCachedRecipe(userId, recipeId) : null,
    [storage, userId],
  );

  // Null until edited: a default name is shown translated, saved as stored.
  const [typedName, setName] = useState<string | null>(null);
  const name = typedName ?? displayDefaultName(meal.name);
  const savedName = typedName ?? meal.name;
  // An item whose food or recipe was deleted has no id left and adds nothing:
  // it's dropped. One that can't be read keeps its id, so a save names it
  // (the sync screen shows the server's refusal) and it can be removed.
  const [rows, setRows] = useState<Row[]>(() =>
    meal.items
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .flatMap((item): Row[] => {
        const servingsText = plainNumber(item.servings);
        if (item.foodId) {
          return [
            {
              key: nextKey(),
              kind: "food",
              id: item.foodId,
              name: item.food?.name ?? null,
              servingsText,
            },
          ];
        }
        if (item.recipeId) {
          return [
            {
              key: nextKey(),
              kind: "recipe",
              id: item.recipeId,
              name: item.recipe?.name ?? null,
              servingsText,
            },
          ];
        }
        return [];
      }),
  );
  useRewriteNumbers(
    useCallback((again) => {
      setRows((prev) =>
        prev.map((r) => ({ ...r, servingsText: again(r.servingsText) })),
      );
    }, []),
  );
  const [query, setQuery] = useState("");
  const search = useSearchFoods(query);
  const [saving, setSaving] = useState(false);

  const items: MealItemInput[] = useMemo(
    () =>
      rows.map((r, i) => ({
        ...(r.kind === "food" ? { foodId: r.id } : { recipeId: r.id }),
        servings: parseTypedNumber(r.servingsText) ?? 0,
        sortOrder: i,
      })),
    [rows],
  );

  const rowName = (r: Row) =>
    r.name ??
    (r.kind === "food" ? getFood(r.id)?.name : getRecipe(r.id)?.name) ??
    t("fuel:mealsEdit.foodUnavailable");
  const rowVMs: MealEditRowVM[] = rows.map((r, i) => {
    const own = mealItemsTotals([items[i]!], getFood, getRecipe);
    const typed = parseTypedNumber(r.servingsText);
    return {
      key: r.key,
      name: rowName(r),
      kind:
        r.kind === "food"
          ? t("fuel:mealsEdit.kindFood")
          : t("fuel:mealsEdit.kindRecipe"),
      kcal:
        typed !== null && typed > 0
          ? t("fuel:unit.kcal", { number: round(own.kcal) })
          : "—",
      servingsText: r.servingsText,
    };
  });
  const total = mealItemsTotals(items, getFood, getRecipe);
  const totalText = t("fuel:mealsEdit.total", {
    kcal: round(total.kcal).toLocaleString(displayLocale("en-GB")),
    protein: round(total.proteinG),
    carbs: round(total.carbsG),
    fat: round(total.fatG),
  });

  const q = query.trim().toLowerCase();
  const recipeResults = useMemo(
    () =>
      userId && q.length > 0
        ? storage
            .getCachedRecipes(userId)
            .filter((r) => r.name.toLowerCase().includes(q))
        : [],
    [storage, userId, q],
  );
  const results: MealEditResultVM[] = [
    ...recipeResults.map((r) => ({
      key: `recipe:${r.id}`,
      name: r.name,
      detail: t("fuel:mealsEdit.recipeDetail", {
        kcal: round((r.totalKcal ?? 0) / (r.servings > 0 ? r.servings : 1)),
      }),
    })),
    ...search.results.map((f) => ({
      key: `food:${f.id}`,
      name: f.name,
      detail: t("fuel:mealsEdit.foodDetail", {
        size: plainNumber(f.servingSize),
        unit: f.servingUnit,
        kcal: round(f.kcal),
      }),
    })),
  ];

  const onAdd = useCallback(
    (key: string) => {
      const sep = key.indexOf(":");
      const kind = key.slice(0, sep) as "food" | "recipe";
      const id = key.slice(sep + 1);
      let added: Row | null = null;
      if (kind === "food") {
        const food: Food | undefined = search.results.find((f) => f.id === id);
        if (food) {
          // Cache it so the totals (and the optimistic save) can use it.
          storage.cacheFoods([food]);
          added = {
            key: nextKey(),
            kind,
            id,
            name: food.name,
            servingsText: "1",
          };
        }
      } else {
        const recipe = recipeResults.find((r) => r.id === id);
        if (recipe) {
          added = {
            key: nextKey(),
            kind,
            id,
            name: recipe.name,
            servingsText: "1",
          };
        }
      }
      if (!added) return;
      const row = added;
      setRows((prev) => [...prev, row]);
      setQuery("");
    },
    [search.results, recipeResults, storage, nextKey],
  );

  const canSave =
    name.trim().length > 0 &&
    rows.length > 0 &&
    rows.every((r) => {
      const n = parseTypedNumber(r.servingsText);
      return n !== null && n > 0;
    }) &&
    !saving;

  const leaveAfterSave = useLeaveAfterSave();
  const onSave = useCallback(async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const saved = await updateMeal.mutate(meal, {
        name: savedName.trim(),
        items,
      });
      if (saved) leaveAfterSave(() => router.back());
    } finally {
      setSaving(false);
    }
  }, [canSave, updateMeal, meal, savedName, items, leaveAfterSave]);

  return (
    <MealEditPresenter
      name={name}
      onNameChange={setName}
      rows={rowVMs}
      onServingsChange={(key, text) =>
        setRows((prev) =>
          prev.map((r) => (r.key === key ? { ...r, servingsText: text } : r)),
        )
      }
      onRemove={(key) => setRows((prev) => prev.filter((r) => r.key !== key))}
      total={totalText}
      query={query}
      onQueryChange={setQuery}
      results={results}
      isSearching={search.isSearching}
      onAdd={onAdd}
      canSave={canSave}
      isSaving={saving}
      onSave={() => void onSave()}
      onBack={() => router.back()}
    />
  );
}
