import { create } from "zustand";
import type { MealSlot, NutritionEntry } from "@/domain/models/nutrition";
import { localDayISO } from "@/shared/utils";

/**
 * useFuelSheets — open-state slice for the Fuel surface's root-mounted sheets
 * (Scan barcode, Quick add, Snap AI). Mirrors the ProfileDrawer pattern: the
 * sheets are ALWAYS mounted as siblings of the tab stack and read `sheet` to
 * drive their own slide-in/out via the <BottomSheet> `visible` prop. `slot`
 * carries the meal slot an add flow targets (defaults when the row-level Add
 * opens it).
 *
 * `date` (QA-20) is the single source of truth for "which day is a nutrition
 * log flow targeting" — <FuelContainer> keeps it in sync with its own
 * day-nav state on every render, so it's already correct by the time a sheet
 * opens OR a pushed route (Recipe/Meal detail) mounts on top of the Fuel
 * screen. A sheet-to-sheet handoff (Quick add → Scan/Snap) never touches it,
 * so the day survives the handoff unchanged.
 *
 * Spec: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § Sheets (mounted at root)
 *       specs/13-nutrition-tracking/design.md § Revised 2026-07-03 › Mobile flow (SnapAISheet)
 *       specs/milestones/GO-LIVE-FINAL/BRIEF-7-device-qa-bugs.md § QA-19/QA-20
 */

export type FuelSheet =
  | "scan"
  | "quickAdd"
  | "snap"
  // PER-132: N2e Quick log (the empty form). PER-134: Mealprint and its
  // locked page are a full-screen route now (`openMealprint`), not sheets.
  | "quickLog"
  // PER-132: N1b Your meals, and a meal's ⋯ options.
  | "yourMeals"
  | "mealOptions"
  // PER-173: N3 the food view, for a logged entry.
  | "food"
  | null;

/** A downscaled Snap photo, ready for `estimateFromPhoto`. */
export type SnapPhoto = {
  base64: string;
  mediaType: "image/jpeg";
  /** PER-174: the downscaled photo's size, so the Snap sheet can show it
   * at its own shape with the AI's boxes on it. */
  width?: number;
  height?: number;
};

/**
 * PER-165: how the Snap sheet opens. The camera or library runs BEFORE the
 * sheet (one tap from the camera button), so the sheet opens with a photo to
 * analyse, or with the outcome that stopped it: camera access refused (the
 * existing denied stage), a camera that couldn't open, or a photo that
 * couldn't be read for the downscale (both the error stage). Recipe Snap uses
 * the same shape (`add-recipe-menu.ts` › `snapStart`).
 */
export type SnapStart =
  | { kind: "photo"; photo: SnapPhoto }
  | { kind: "cameraDenied" }
  | { kind: "cameraUnavailable" }
  | { kind: "photoUnreadable" };

/** The picked photo before its downscale: the picker's file, shown at once. */
export type SnapPreview = { uri: string; width?: number; height?: number };

/**
 * What the Fuel Snap sheet opens with (Brad, 15 Dec): a `preparing` start
 * opens the sheet in its analysing state with the picked photo the moment the
 * camera or library returns, before the slow downscale and base64 encode;
 * the capture then replaces it with the `photo` (or the error) it produced.
 */
export type SnapSheetStart =
  | SnapStart
  | { kind: "preparing"; preview: SnapPreview };

export interface FuelSheetsState {
  sheet: FuelSheet;
  /** The meal slot a Scan / Quick-add / Snap flow logs into. */
  slot: MealSlot;
  /**
   * PER-132: the user meal ("Your meals") the open flow logs into, or null for
   * a slot-only log. `useLogEntry` attaches it to any log whose `mealSlot`
   * still equals `slot`; picking another slot in a sheet drops it, so the
   * entry lands under that slot's default meal. Cleared on close.
   */
  userMealId: string | null;
  /** The day (YYYY-MM-DD) a log flow targets — see docblock above. Defaults
   * to today so any caller that never touches Fuel's day-nav (Home's quick
   * "Log meal", a cold app open) still logs to today. */
  date: string;
  /**
   * Monotonic counter bumped after any nutrition mutation fired from a sheet.
   * The Fuel screen container watches it to reload its cache-first aggregate
   * (the sheets and screen are separate containers over the same SQLite cache).
   */
  rev: number;
  /**
   * PER-266: the open flow started from quick actions, so a save goes to
   * Fuel. Carried from sheet to sheet; cleared on close.
   */
  fromQuickActions: boolean;
  openScan: (slot?: MealSlot, userMealId?: string | null) => void;
  openQuickAdd: (
    slot?: MealSlot,
    userMealId?: string | null,
    fromQuickActions?: boolean,
  ) => void;
  /** M9.5 Tier B — open the AI Snap sheet with what the camera or library
   * produced (PER-165, `useSnapPhotoCapture`). Gate-checked by the caller
   * before the camera opens (aiGate.allowed) — the store doesn't re-check. */
  openSnap: (
    start: SnapSheetStart,
    slot?: MealSlot,
    userMealId?: string | null,
    // For the camera, which opens after Quick add has closed.
    fromQuickActions?: boolean,
  ) => void;
  /** What the open Snap sheet starts with. Cleared on close. */
  snapStart: SnapSheetStart | null;
  /** PER-132: N2e Quick log, the empty name/calories/macros form. */
  openQuickLog: (slot?: MealSlot, userMealId?: string | null) => void;
  /** PER-132: N1b Your meals. */
  openYourMeals: () => void;
  /** PER-132: a meal's ⋯ menu, for the meal with this key. */
  openMealOptions: (mealKey: string) => void;
  /** The meal whose ⋯ menu is open. */
  optionsMealKey: string | null;
  /** Set the active day (QA-20). <FuelContainer> calls this on every day
   * change; Home's quick "Log meal" calls it with today() right before
   * opening Quick-add so it can never inherit a stale day left over from a
   * previous Fuel-tab session. */
  setDate: (date: string) => void;
  close: () => void;
  /** Signal the Fuel screen to re-read the cache after a sheet mutation. */
  notifyMutated: () => void;
  /** PER-173: N3, the food view for the logged entry with this id, under
   * the name its Log row shows. `tapped` is the row's entry as the Log held
   * it, so the view still finds it if a sync swaps its `local-…` id for the
   * server's before the view opens. */
  openFood: (entryId: string, title: string, tapped?: NutritionEntry) => void;
  /** The logged entry the food view shows, and its name. Cleared on close. */
  foodEntryId: string | null;
  foodTitle: string;
  /** A copy of the tapped entry (see `openFood`). Cleared on close. */
  foodTapped: NutritionEntry | null;
}

/**
 * The meal a newly opened sheet logs into. Given explicitly (a meal id, or null
 * for slot-only), it wins. Omitted — a sheet-to-sheet handoff such as Quick add
 * → Scan — the open flow's meal carries over while the slot is unchanged
 * (Inspector Brad, #550). `close()` clears it, so a fresh open starts empty.
 */
function keptMeal(
  s: Pick<FuelSheetsState, "slot" | "userMealId">,
  slot: MealSlot,
  userMealId: string | null | undefined,
): string | null {
  if (userMealId !== undefined) return userMealId;
  return s.slot === slot ? s.userMealId : null;
}

/** A sheet opened from another keeps where the flow started. */
function keptOrigin(
  s: Pick<FuelSheetsState, "sheet" | "fromQuickActions">,
  fromQuickActions?: boolean,
): boolean {
  return fromQuickActions ?? (s.sheet !== null && s.fromQuickActions);
}

export const useFuelSheets = create<FuelSheetsState>((set) => ({
  sheet: null,
  slot: "breakfast",
  date: localDayISO(),
  rev: 0,
  userMealId: null,
  fromQuickActions: false,
  openScan: (slot = "breakfast", userMealId) =>
    set((s) => ({
      sheet: "scan",
      fromQuickActions: keptOrigin(s),
      slot,
      userMealId: keptMeal(s, slot, userMealId),
    })),
  openQuickAdd: (slot = "breakfast", userMealId, fromQuickActions) =>
    set((s) => ({
      sheet: "quickAdd",
      fromQuickActions: keptOrigin(s, fromQuickActions),
      slot,
      userMealId: keptMeal(s, slot, userMealId),
    })),
  snapStart: null,
  openSnap: (start, slot = "breakfast", userMealId, fromQuickActions) =>
    set((s) => ({
      sheet: "snap",
      fromQuickActions: keptOrigin(s, fromQuickActions),
      snapStart: start,
      slot,
      userMealId: keptMeal(s, slot, userMealId),
    })),
  openQuickLog: (slot = "breakfast", userMealId) =>
    set((s) => ({
      sheet: "quickLog",
      fromQuickActions: keptOrigin(s),
      slot,
      userMealId: keptMeal(s, slot, userMealId),
    })),
  optionsMealKey: null,
  openYourMeals: () => set({ sheet: "yourMeals" }),
  openMealOptions: (mealKey) =>
    set({ sheet: "mealOptions", optionsMealKey: mealKey }),
  setDate: (date) => set({ date }),
  close: () =>
    set({
      sheet: null,
      userMealId: null,
      fromQuickActions: false,
      snapStart: null,
      foodEntryId: null,
      foodTapped: null,
    }),
  notifyMutated: () => set((s) => ({ rev: s.rev + 1 })),
  openFood: (entryId, title, tapped) =>
    set({
      sheet: "food",
      foodEntryId: entryId,
      foodTitle: title,
      // A copy: the cache may re-key its own rows in place on a sync.
      foodTapped: tapped ? { ...tapped } : null,
    }),
  foodEntryId: null,
  foodTitle: "",
  foodTapped: null,
}));
