import {
  currentLanguage,
  formatNumber,
  t as translate,
  translator,
} from "@persistence/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { router, useLocalSearchParams } from "expo-router";

import { localIdFactory } from "@/application/commands/localId";
import type { MealSlot } from "@/domain/models/nutrition";
import type { NutritionPlan } from "@/domain/models/nutritionPlans";
import {
  assignedLabel,
  asNutritionTarget,
  firstName,
  kcalText,
} from "@/domain/services/coachMealPlans.service";
import {
  compareWithTarget,
  emptyPlanMeal,
  findPlan,
  macrosVsTarget,
  newDraftPlan,
  recomputePlan,
  updateMeal,
  withServings,
} from "@/domain/services/nutritionPlans.service";
import { messageAt } from "@/shared/form";
import { usePlanDraft } from "@/state/plan-draft";
import {
  coachPlanResolver,
  type CoachPlanValues,
} from "@/ui/forms/coachPlanForms";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCoachClientMealPlans } from "@/ui/hooks/useCoachClientMealPlans";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  CoachPlanEditorPresenter,
  type EditorMealView,
} from "@/ui/presenters/coachMealPlans/CoachPlanEditorPresenter";
import { useT } from "@/ui/hooks/useT";

/** Portions step by a quarter (canvas C3), between these. */
export const PORTION_STEP = 0.25;
const PORTION_MIN = 0.25;
const PORTION_MAX = 100;
const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];

export function stepPortion(servings: number, by: 1 | -1): number {
  const next = Math.round((servings + by * PORTION_STEP) * 100) / 100;
  return Math.min(PORTION_MAX, Math.max(PORTION_MIN, next));
}

/** "1.25" ("1,25"). */
const amount = (n: number) =>
  formatNumber(n, currentLanguage(), {
    maximumFractionDigits: 3,
    useGrouping: false,
  });

/** "80 g × 1.25", or the serving alone at one portion. */
export function servingLabel(
  item: NutritionPlan["meals"][number]["items"][number],
) {
  const base = item.food
    ? `${amount(item.food.servingSize)} ${item.food.servingUnit}`
    : item.recipe
      ? translate("coach:plans.onePortion")
      : translate("coach:plans.oneServing");
  return item.servings === 1 ? base : `${base} × ${amount(item.servings)}`;
}

/** The English, as the tests read it. */
export const SAVE_FAILED = translator("en")("coach:plans.saveFailed");

/**
 * C3 Edit a plan (iPhone) — `/(app)/coach-meal-plans/edit[?id=][&client=]`.
 *
 * The coach's library is the coach's own plans, so this edits the same
 * `usePlanDraft` and saves through `useNutritionPlans` (PER-133): offline
 * edits queue with the plan's revision, and a 409 keeps the server copy and
 * says so. With `?client=` the plan is measured against that client's own
 * target; otherwise against none. Add food reuses the plan Add to a meal
 * page (`fuel/plan-add`, C4).
 */
export function CoachPlanEditorContainer() {
  const t = useT();
  const params = useLocalSearchParams<{
    id?: string;
    client?: string;
    clientName?: string;
  }>();
  const id = typeof params.id === "string" ? params.id : "";
  const clientId = typeof params.client === "string" ? params.client : "";
  const clientName =
    typeof params.clientName === "string" ? params.clientName : "";
  const isNew = !id;

  const { session } = useAuth();
  const online = useOnlineStatus();
  const plans = useNutritionPlans();
  const client = useCoachClientMealPlans(clientId, !!clientId);
  const draft = usePlanDraft((s) => s.draft);
  const start = usePlanDraft((s) => s.start);
  const setDraft = usePlanDraft((s) => s.setDraft);
  const clear = usePlanDraft((s) => s.clear);
  const started = useRef(false);
  const [openMeal, setOpenMeal] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const leaveAfterSave = useLeaveAfterSave();

  const ref = isNew ? null : findPlan(plans.cache, id);
  const mine = ref?.kind === "mine" ? ref.plan : null;

  useEffect(() => {
    if (started.current) return;
    if (isNew) {
      started.current = true;
      const now = new Date().toISOString();
      const mealId = `local-${localIdFactory()}`;
      start("new", {
        ...newDraftPlan({
          id: `local-${localIdFactory()}`,
          ownerId: session?.userId ?? "",
          name: "",
          meals: [
            emptyPlanMeal(
              mealId,
              translate("coach:plans.mealNumber", { number: 1 }),
              "breakfast",
              0,
            ),
          ],
          now,
        }),
        // Made for clients: it stays out of the coach's own Fuel plans.
        source: "coach",
      });
      setOpenMeal(mealId);
    } else if (mine) {
      started.current = true;
      start("edit", mine);
      setOpenMeal(mine.meals[0]?.id ?? null);
    } else if (!plans.isLoading) {
      started.current = true;
      router.back();
    }
  }, [isNew, mine, plans.isLoading, start, session?.userId]);

  const form = useForm<CoachPlanValues>({
    resolver: coachPlanResolver,
    mode: "onChange",
    defaultValues: { name: "", meals: [] },
  });
  const values = form.watch();

  // Keep the form's meal list in step with the draft's meals.
  const mealKey = draft ? draft.meals.map((m) => m.id).join("|") : "";
  const draftId = draft?.id ?? null;
  const seeded = useRef<string | null>(null);
  useEffect(() => {
    if (!draft) return;
    const current = form.getValues();
    const names = new Map(current.meals.map((m) => [m.id, m.name]));
    const first = seeded.current !== draft.id;
    seeded.current = draft.id;
    form.reset(
      {
        name: first ? draft.name : current.name,
        meals: draft.meals.map((m) => ({
          id: m.id,
          name: names.get(m.id) ?? m.name,
        })),
      },
      { keepDirty: !first },
    );
    if (!first) void form.trigger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId, mealKey]);

  const target = asNutritionTarget(client.data?.target ?? null, clientId);
  const assignment =
    client.data?.assignments.find((a) => a.planId === id) ?? null;
  const conflict = !isNew && plans.cache.conflictPlanIds.includes(id);
  const first = clientName ? firstName(clientName) : null;

  const meals: EditorMealView[] = useMemo(
    () =>
      (draft?.meals ?? []).map((m, i) => ({
        id: m.id,
        name: values.meals.find((x) => x.id === m.id)?.name ?? m.name,
        kcal: t("coach:plans.kcal", { kcal: kcalText(m.totals.kcal) }),
        summary: m.items.map((it) => it.name).join(" · "),
        open: openMeal === m.id,
        error: messageAt(form.formState.errors, `meals.${i}.name`) ?? null,
        items: m.items.map((it) => ({
          id: it.id,
          name: it.name,
          serving: servingLabel(it),
          portion: `×${amount(it.servings)}`,
          kcal: kcalText(it.kcal),
        })),
      })),
    [draft, values.meals, openMeal, form.formState.errors, t],
  );

  if (!draft) return null;

  const dirty =
    isNew ||
    form.formState.isDirty ||
    !mine ||
    JSON.stringify(mine.meals) !== JSON.stringify(draft.meals);

  function leave() {
    clear();
    router.back();
  }

  async function save(valid: CoachPlanValues) {
    if (!draft) return;
    setSaving(true);
    setFailed(false);
    const names = new Map(valid.meals.map((m) => [m.id, m.name.trim()]));
    const plan = recomputePlan({
      ...draft,
      name: valid.name.trim(),
      meals: draft.meals.map((m, i) => ({
        ...m,
        name: names.get(m.id) ?? m.name,
        sortOrder: i,
      })),
    });
    const saved = isNew ? await plans.create(plan) : await plans.save(plan);
    setSaving(false);
    if (!saved) {
      setFailed(true);
      return;
    }
    leaveAfterSave(() => goOn(saved.id));
  }

  function goOn(planId: string) {
    clear();
    if (isNew && clientId && router.canGoBack()) {
      // Back to the client page this editor was opened from (never a second
      // copy on top of it), then ask it to open Send for the new plan.
      router.back();
      router.setParams({ tab: "nutrition", send: planId } as never);
    } else if (isNew && clientId) {
      router.replace({
        pathname: "/(app)/clients/[id]",
        params: { id: clientId, tab: "nutrition", send: planId },
      } as never);
    } else {
      router.back();
    }
  }

  return (
    <CoachPlanEditorPresenter
      isNew={isNew}
      // A saved plan is edited from its plan page (or a client's page).
      backLabel={
        clientName || (isNew ? t("coach:plans.library") : t("coach:plans.plan"))
      }
      clientLine={
        first
          ? [
              clientName,
              assignment ? assignedLabel() : null,
              t("coach:plans.editsReach", { name: first }),
            ]
              .filter(Boolean)
              .join(" · ")
          : null
      }
      name={values.name}
      nameError={messageAt(form.formState.errors, "name") ?? null}
      mealsError={
        messageAt(form.formState.errors, "meals") ??
        messageAt(form.formState.errors, "meals.root") ??
        null
      }
      comparison={compareWithTarget(draft.totals, target)}
      planned={draft.totals}
      macros={macrosVsTarget(draft.totals, target)}
      meals={meals}
      saveLabel={
        saving
          ? t("coach:quickEdit.saving")
          : first && !isNew
            ? t("coach:plans.saveFor", { name: first })
            : t("coach:plans.savePlan")
      }
      canSave={!saving && dirty}
      online={online}
      conflict={conflict}
      error={failed ? t("coach:plans.saveFailed") : null}
      onBack={leave}
      onName={(name) =>
        form.setValue("name", name, { shouldDirty: true, shouldValidate: true })
      }
      onMealName={(mealId, name) => {
        const i = values.meals.findIndex((m) => m.id === mealId);
        if (i < 0) return;
        form.setValue(`meals.${i}.name`, name, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }}
      onToggleMeal={(mealId) =>
        setOpenMeal(openMeal === mealId ? null : mealId)
      }
      onPortion={(mealId, itemId, by) =>
        setDraft(
          updateMeal(draft, mealId, (m) => ({
            ...m,
            items: m.items.map((it) =>
              it.id === itemId
                ? withServings(it, stepPortion(it.servings, by))
                : it,
            ),
          })),
        )
      }
      onRemoveItem={(mealId, itemId) =>
        setDraft(
          updateMeal(draft, mealId, (m) => ({
            ...m,
            items: m.items.filter((it) => it.id !== itemId),
          })),
        )
      }
      onRemoveMeal={(mealId) => {
        setDraft({
          ...draft,
          meals: draft.meals.filter((m) => m.id !== mealId),
        });
        setOpenMeal(null);
      }}
      onAddTo={(mealId) =>
        router.push(`/(app)/fuel/plan-add?meal=${mealId}` as never)
      }
      onAddMeal={() => {
        const n = draft.meals.length;
        const mealId = `local-${localIdFactory()}`;
        setDraft({
          ...draft,
          meals: [
            ...draft.meals,
            emptyPlanMeal(
              mealId,
              t("coach:plans.mealNumber", { number: n + 1 }),
              SLOTS[n % SLOTS.length]!,
              n,
            ),
          ],
        });
        setOpenMeal(mealId);
      }}
      onSave={() => void form.handleSubmit(save)()}
      onDismissConflict={() => plans.clearConflict(id)}
    />
  );
}
