import { create } from "zustand";
import type { MealSlot } from "@/domain/models/nutrition";

/**
 * Plan tab state (PER-133): which plan the tab shows, and its root-mounted
 * sheets — N7 "Your plans" (switch plans), C6 "New meal plan from <coach>",
 * a plan meal's read-only detail, and "Add to today" (which of Your meals a
 * plan meal is logged into). The sheets are gorhom bottom sheets, so they
 * mount at the app root like the other Fuel sheets and read this store.
 */
export type PlanSheet =
  | "switch"
  | "coachPlan"
  | "planMeal"
  | "logPlanMeal"
  | null;

/** One meal of one plan. */
export type PlanMealRef = { planId: string; mealId: string };

/** The meal Fuel's Log should bring into view. */
export type FuelMealRef = { mealSlot: MealSlot; userMealId?: string | null };

/** "Log this plan meal into that one of Your meals", for the Plan tab. */
export type PlanMealLogRequest = PlanMealRef & { userMealId: string };

export interface PlanSheetsState {
  /** The plan the Plan tab shows; null = the default pick. */
  selectedPlanId: string | null;
  sheet: PlanSheet;
  /** The coach plan the C6 sheet shows. */
  coachPlanId: string | null;
  /** Coach plans whose C6 sheet already opened by itself this session. */
  autoShown: readonly string[];
  /** The plan meal the detail / Add to today sheet is about. */
  planMeal: PlanMealRef | null;
  /**
   * A confirmed Add to today, waiting for the Plan tab to log it (the tab
   * owns logging and its confirmation line).
   */
  logRequest: PlanMealLogRequest | null;
  openPlanMeal: (ref: PlanMealRef) => void;
  openLogPlanMeal: (ref: PlanMealRef) => void;
  requestLog: (request: PlanMealLogRequest) => void;
  clearLogRequest: () => void;
  select: (planId: string | null) => void;
  openSwitch: () => void;
  openCoachPlan: (planId: string, auto?: boolean) => void;
  close: () => void;
  /**
   * PER-134: the Fuel section a pushed screen wants shown when the person
   * comes back (Mealprint's View in Plan / View in Log). Fuel switches to it
   * and clears it.
   */
  fuelSection: "log" | "plan" | null;
  /**
   * The day (YYYY-MM-DD) the Log section should show with `fuelSection`, or
   * null to keep the day on screen. Logging from the Plan tab sets it so the
   * person lands on the entries just added (Brad, 15 Dec).
   */
  fuelDate: string | null;
  /** PER-266: the meal to scroll to with `fuelSection`, after a quick log. */
  fuelMeal: FuelMealRef | null;
  showFuelSection: (
    section: "log" | "plan" | null,
    date?: string,
    meal?: FuelMealRef,
  ) => void;
}

export const usePlanSheets = create<PlanSheetsState>((set) => ({
  selectedPlanId: null,
  sheet: null,
  coachPlanId: null,
  autoShown: [],
  planMeal: null,
  logRequest: null,
  openPlanMeal: (ref) => set({ sheet: "planMeal", planMeal: ref }),
  openLogPlanMeal: (ref) => set({ sheet: "logPlanMeal", planMeal: ref }),
  requestLog: (request) => set({ sheet: null, logRequest: request }),
  clearLogRequest: () => set({ logRequest: null }),
  select: (planId) => set({ selectedPlanId: planId }),
  openSwitch: () => set({ sheet: "switch" }),
  openCoachPlan: (planId, auto = false) =>
    set((s) => ({
      sheet: "coachPlan",
      coachPlanId: planId,
      autoShown:
        auto && !s.autoShown.includes(planId)
          ? [...s.autoShown, planId]
          : s.autoShown,
    })),
  close: () => set({ sheet: null }),
  fuelSection: null,
  fuelDate: null,
  fuelMeal: null,
  showFuelSection: (section, date, meal) =>
    set({
      fuelSection: section,
      fuelDate: section ? (date ?? null) : null,
      fuelMeal: section ? (meal ?? null) : null,
    }),
}));
