import { useCallback, useMemo, useRef, useState } from "react";
import { router, type Href } from "expo-router";
import * as Haptics from "expo-haptics";
import { useForm } from "react-hook-form";
import { View } from "@tamagui/core";
import { getApiBaseUrl } from "@/adapters/api";
import { localIdFactory } from "@/application/commands/localId";
import { logAllTodayCommand } from "@/application/commands/mealprintDay.command";
import { processSyncQueue } from "@/application/commands/sync.command";
import {
  addNotWantedMeals,
  draftFromSuggestion,
  type MealprintDraft,
  type MealSuggestion,
  type NotWantedMeal,
  type SuggestOccasion,
  type SuggestShape,
} from "@/domain/models/mealprint";
import type { LogEntryInput, MealSlot } from "@/domain/models/nutrition";
import { defaultMealSlot } from "@/domain/services/nutrition.service";
import {
  activeUserMeals,
  defaultUserMealIdForSlot,
  displayDefaultName,
  logTargetForUserMeal,
} from "@/domain/services/userMeals.service";
import { firstMessage } from "@/shared/form";
import { displayLocale, localDayISO, loggedAtNoonUtc } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import {
  mealprintSteerResolver,
  type MealprintSteerValues,
} from "@/ui/forms/mealprintForms";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useT } from "@/ui/hooks/useT";
import { useGetFuelToday } from "@/ui/hooks/useGetFuelToday";
import {
  useMealSuggest,
  type MealSuggestFailure,
} from "@/ui/hooks/useMealSuggest";
import { useMealprintGate } from "@/ui/hooks/useMealprintGate";
import { useMealprintPreferences } from "@/ui/hooks/useMealprintPreferences";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useUserMeals } from "@/ui/hooks/useUserMeals";
import { useRecentMealprint } from "@/ui/hooks/useRecentMealprint";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import {
  MealprintHomePresenter,
  type MealprintTab,
} from "@/ui/presenters/mealprint/MealprintHomePresenter";
import { MealprintIdeasPresenter } from "@/ui/presenters/mealprint/MealprintIdeasPresenter";
import { MealprintLockedPresenter } from "@/ui/presenters/mealprint/MealprintLockedPresenter";
import { MealprintReviewPresenter } from "@/ui/presenters/mealprint/MealprintReviewPresenter";
import {
  MealprintStatePresenter,
  type MealprintState,
} from "@/ui/presenters/mealprint/MealprintStatePresenter";
import { MealprintWorkingPresenter } from "@/ui/presenters/mealprint/MealprintWorkingPresenter";

/**
 * <MealprintOneMealContainer> — Mealprint One meal (PER-134, canvas N15 →
 * N16 → N17 → N18, states N27). Reuses `useMealSuggest` and the suggestion
 * draft model; only the screens are new.
 *
 * The suggestion is worked out against the whole day's remaining budget for
 * the day Log is on (`useFuelSheets().date`). "Log to" picks which of Your
 * meals the chosen idea goes into; it starts on the meal Mealprint was opened
 * for, else the meal for the time of day.
 *
 * Logging is offline-first like any food log: every ticked item is cached and
 * queued with its own key, then one drain sends them together.
 */

export type MealprintOneMealContainerProps = {
  onTab: (tab: MealprintTab) => void;
  onClose: () => void;
  /** Preset from Add to a meal / a plan's gap row. */
  slot: MealSlot | null;
  userMealId: string | null;
};

const EMPTY_SUGGESTIONS: readonly MealSuggestion[] = [];

/** "Mon 23 Nov" for a day Log is on that isn't today. */
function formatDay(date: Date): string {
  return new Intl.DateTimeFormat(displayLocale("en-GB"), {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

/** The state screen for a failed suggest call. */
export function suggestFailureState(
  failure: Pick<MealSuggestFailure, "status">,
): MealprintState {
  if (failure.status === 429) return "cap";
  if (failure.status === 422) return "none";
  return "down";
}

export function MealprintOneMealContainer({
  onTab,
  onClose,
  slot,
  userMealId,
}: MealprintOneMealContainerProps) {
  const t = useT();
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const activeDate = useFuelSheets((s) => s.date);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const online = useOnlineStatus();
  const gate = useMealprintGate();
  const preferences = useMealprintPreferences(true);
  const fuel = useGetFuelToday(activeDate);
  const userMeals = useUserMeals();
  const suggest = useMealSuggest();
  const form = useForm<MealprintSteerValues>({
    resolver: mealprintSteerResolver,
    defaultValues: { steer: "" },
  });
  const steer = form.watch("steer");
  const steerError = firstMessage(form.formState.errors) ?? null;

  const [occasion, setOccasion] = useState<SuggestOccasion>("on_plan");
  const [shape, setShape] = useState<SuggestShape>("either");
  const [draft, setDraft] = useState<MealprintDraft | null>(null);
  const [logToId, setLogToId] = useState<string | null>(null);
  const [logToOpen, setLogToOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [added, setAdded] = useState(false);
  const [confirmError, setConfirmError] = useState(false);
  const [searchFull, setSearchFull] = useState(false);
  const notWantedRef = useRef<NotWantedMeal[]>([]);
  const confirmingRef = useRef(false);
  const leaveAfterSave = useLeaveAfterSave();

  const isToday = activeDate === localDayISO();
  const dayName = formatDay(new Date(`${activeDate}T12:00:00`));

  const left = useMemo(() => {
    const targets = fuel.data?.targets;
    if (!fuel.data || !targets) return null;
    const c = fuel.data.consumed;
    return {
      kcal: Math.max(0, targets.dailyKcal - c.kcal),
      proteinG: Math.max(0, targets.proteinG - c.proteinG),
      carbsG: Math.max(0, targets.carbsG - c.carbsG),
      fatG: Math.max(0, targets.fatG - c.fatG),
    };
  }, [fuel.data]);

  const meals = useMemo(
    () => activeUserMeals(userMeals.meals),
    [userMeals.meals],
  );
  const defaultMealId = useMemo(() => {
    if (userMealId && meals.some((m) => m.id === userMealId)) return userMealId;
    return (
      defaultUserMealIdForSlot(meals, slot ?? defaultMealSlot(new Date())) ??
      meals[0]?.id ??
      null
    );
  }, [meals, slot, userMealId]);
  const logToMeal =
    meals.find((m) => m.id === (logToId ?? defaultMealId)) ?? null;

  const suggestions = suggest.result?.suggestions ?? EMPTY_SUGGESTIONS;

  const search = useCallback(
    (history: NotWantedMeal[], steerText: string) => {
      if (!online || suggest.stage === "generating") return;
      notWantedRef.current = history;
      setSearchFull(false);
      setDraft(null);
      void suggest.run({
        notWantedMeals: history,
        shape: occasion === "cheat_meal" ? "either" : shape,
        date: activeDate,
        steer: steerText === "" ? undefined : steerText,
        occasion,
      });
    },
    [online, suggest, occasion, shape, activeDate],
  );

  const onSubmit = useCallback(() => {
    void form.handleSubmit((values) => search([], values.steer.trim()))();
  }, [form, search]);

  // PER-157: reopening Mealprint shows the last ideas for this day (also a
  // search the person cancelled, which the server finished and kept), with
  // the options that made them. This is the only place a stored result is
  // used: Suggest always makes a fresh AI call (Brad, 30 Nov).
  const recent = useRecentMealprint(
    "meal_suggest",
    activeDate,
    online,
    ({ request, result }) => {
      if (suggest.stage !== "idle") return;
      setOccasion(request.occasion);
      setShape(request.shape);
      form.setValue("steer", request.steer ?? "");
      notWantedRef.current = [...request.notWantedMeals];
      suggest.restore(
        {
          shape: request.shape,
          date: request.date,
          ...(request.steer ? { steer: request.steer } : {}),
          occasion: request.occasion,
          notWantedMeals: request.notWantedMeals,
        },
        result,
      );
    },
  );

  const onMore = useCallback(() => {
    const history = addNotWantedMeals(
      notWantedRef.current,
      suggestions.map((meal) => ({
        name: meal.name,
        ingredients: meal.items.map((item) => item.name),
      })),
    );
    if (!history) {
      setSearchFull(true);
      return;
    }
    search(history, form.getValues("steer").trim());
  }, [suggestions, search, form]);

  const onSelect = useCallback(
    (index: number) => {
      const suggestion = suggestions[index];
      if (!suggestion) return;
      void Haptics.selectionAsync();
      setDraft(
        draftFromSuggestion(
          suggestion,
          logToMeal?.logSlot ?? slot ?? defaultMealSlot(new Date()),
        ),
      );
      setAdded(false);
      setConfirmError(false);
    },
    [suggestions, logToMeal, slot],
  );

  const onToggleItem = useCallback((index: number) => {
    setDraft((prev) =>
      prev === null
        ? prev
        : {
            ...prev,
            items: prev.items.map((item, i) =>
              i === index ? { ...item, on: !item.on } : item,
            ),
          },
    );
  }, []);

  const onLog = useCallback(async () => {
    if (confirmingRef.current || draft === null || userId === null) return;
    const kept = draft.items.filter((item) => item.on);
    if (kept.length === 0) return;
    confirmingRef.current = true;
    setConfirming(true);
    try {
      const where: Pick<LogEntryInput, "mealSlot" | "userMealId"> = logToMeal
        ? logTargetForUserMeal(logToMeal)
        : { mealSlot: draft.slot };
      const loggedAt = loggedAtNoonUtc(activeDate);
      const inputs: LogEntryInput[] = kept.map((item) => ({
        // Logged by reference: the server re-derives the macros. The ones
        // sent are the phone's optimistic fallback (a Mealprint candidate is
        // rarely in the food cache) and the name stops the row reading
        // "Logged food".
        ...(item.kind === "recipe"
          ? { recipeId: item.candidateId }
          : item.kind === "meal"
            ? { mealId: item.candidateId }
            : { foodId: item.candidateId }),
        ...where,
        servings: item.servings,
        kcal: item.kcal,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
        customName: item.name,
        loggedAt,
      }));
      logAllTodayCommand(
        { storage, userId, idFactory: localIdFactory },
        inputs,
      );
      notifyMutated();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setAdded(true);
      try {
        await processSyncQueue(storage, auth, getApiBaseUrl());
      } catch (err) {
        console.error("[Mealprint] queue flush failed:", err);
      }
      setTimeout(() => leaveAfterSave(onClose), 900);
    } catch {
      notifyMutated();
      setConfirmError(true);
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
  }, [
    draft,
    userId,
    logToMeal,
    activeDate,
    storage,
    auth,
    notifyMutated,
    leaveAfterSave,
    onClose,
  ]);

  const onPreferences = useCallback(() => {
    router.push("/(app)/fuel/preferences?mode=editor" as Href);
  }, []);

  const backToHome = useCallback(() => {
    suggest.reset();
    setDraft(null);
    setSearchFull(false);
  }, [suggest]);

  const dietaryPatterns = preferences.data?.dietaryPatterns ?? [];
  const searchError = searchFull ? t("fuel:mealprint.searchFull") : null;
  const serverPartial = suggest.result?.partialEnforcementOnly ?? false;

  // -- Which screen ----------------------------------------------------------

  if (draft !== null) {
    const kept = draft.items.filter((i) => i.on);
    const sum = (k: "kcal" | "proteinG" | "carbsG" | "fatG") =>
      kept.reduce((total, i) => total + i[k], 0);
    return (
      <MealprintReviewPresenter
        name={draft.suggestion.name}
        totals={{
          kcal: sum("kcal"),
          proteinG: sum("proteinG"),
          carbsG: sum("carbsG"),
          fatG: sum("fatG"),
        }}
        items={draft.items.map((i) => ({
          name: i.name,
          serving: i.servingLabel,
          kcal: i.kcal,
          on: i.on,
        }))}
        onToggleItem={onToggleItem}
        logToName={
          logToMeal
            ? displayDefaultName(logToMeal.name)
            : t("fuel:mealprintOneMeal.pickMeal")
        }
        logToMeals={meals.map((m) => ({
          id: m.id,
          name: displayDefaultName(m.name),
        }))}
        logToSelectedId={logToMeal?.id ?? ""}
        logToOpen={logToOpen}
        onOpenLogTo={() => setLogToOpen(true)}
        onPickLogTo={(id) => {
          setLogToId(id);
          setLogToOpen(false);
        }}
        onCloseLogTo={() => setLogToOpen(false)}
        dietaryPatterns={dietaryPatterns}
        serverPartialEnforcementOnly={serverPartial}
        confirming={confirming}
        added={added}
        errorMessage={
          confirmError ? t("fuel:mealprintOneMeal.partialAdd") : null
        }
        onLog={() => void onLog()}
        onBackToIdeas={() => setDraft(null)}
      />
    );
  }

  if (suggest.stage === "generating") {
    return (
      <MealprintWorkingPresenter
        body={t("fuel:mealprintOneMeal.working")}
        onBack={onClose}
        onCancel={onClose}
      />
    );
  }

  if (suggest.stage === "error" && suggest.failure) {
    if (suggest.failure.entitlementDenied) {
      return (
        <MealprintLockedPresenter onBack={onClose} onUpgrade={gate.onUpgrade} />
      );
    }
    const state = online ? suggestFailureState(suggest.failure) : "offline";
    return (
      <MealprintStatePresenter
        state={state}
        onBack={backToHome}
        onPrimary={() => {
          if (state === "down") void suggest.retry();
          else backToHome();
        }}
        onSecondary={onClose}
      />
    );
  }

  if (suggest.stage === "ready" && suggest.result) {
    const empty = suggest.result.emptyReason;
    if (empty !== null || suggestions.length === 0) {
      const state: MealprintState =
        empty === "no_targets"
          ? "no_target"
          : empty === "budget_exhausted"
            ? "full"
            : "none";
      return (
        <MealprintStatePresenter
          state={state}
          onBack={backToHome}
          onPrimary={backToHome}
          onSecondary={onClose}
        />
      );
    }
    return (
      <MealprintIdeasPresenter
        ideas={suggestions.map((s) => ({
          name: s.name,
          reason: s.reason,
          kcal: s.kcal,
          proteinG: s.proteinG,
          carbsG: s.carbsG,
          fatG: s.fatG,
        }))}
        left={suggest.result.remaining}
        leftLabel={
          isToday
            ? t("fuel:mealprintOneMeal.kcalLeftToday")
            : t("fuel:mealprintOneMeal.kcalLeftOn", { date: dayName })
        }
        dietaryPatterns={dietaryPatterns}
        serverPartialEnforcementOnly={serverPartial}
        onBack={backToHome}
        onPreferences={onPreferences}
        onSelect={onSelect}
        onMore={onMore}
        moreDisabled={!online}
        notice={searchError}
      />
    );
  }

  if (!online) {
    return (
      <MealprintStatePresenter
        state="offline"
        onBack={onClose}
        onPrimary={onClose}
        onSecondary={onClose}
      />
    );
  }

  if (recent.checking) {
    return <MealprintRestoring testID="mealprint-meal-restoring" />;
  }

  return (
    <MealprintHomePresenter
      tab="meal"
      onTab={onTab}
      onBack={onClose}
      onPreferences={onPreferences}
      meal={{
        leftLabel: isToday
          ? t("fuel:mealprintOneMeal.leftToday")
          : t("fuel:mealprintOneMeal.leftOn", { date: dayName }),
        left,
        occasion,
        onOccasion: setOccasion,
        shape,
        onShape: setShape,
      }}
      steer={steer}
      onSteer={(text) => form.setValue("steer", text, { shouldValidate: true })}
      steerError={steerError}
      notice={searchError}
      onSubmit={onSubmit}
      submitDisabled={!online}
    />
  );
}

/** The first frame while the last result is fetched (PER-157). */
function MealprintRestoring({ testID }: { testID: string }) {
  return (
    <View flex={1} alignItems="center" justifyContent="center" testID={testID}>
      <PLogoDrawLoader />
    </View>
  );
}
