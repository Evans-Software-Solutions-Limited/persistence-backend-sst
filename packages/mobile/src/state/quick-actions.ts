import { create } from "zustand";

/**
 * useQuickActions: which sheet a coach quick action has open (PER-242).
 *
 * The panel itself belongs to the tab bar it opens from. These sheets are
 * mounted once at the root (`QuickActionSheetsContainer`), so they cover the
 * tab bar and stay up after the panel closes.
 */
export type QuickActionSheet = "train" | "weight" | "message" | "schedule";

export type QuickActionsState = {
  sheet: QuickActionSheet | null;
  openSheet: (sheet: QuickActionSheet) => void;
  closeSheet: () => void;
};

export const useQuickActions = create<QuickActionsState>((set) => ({
  sheet: null,
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
}));
