import { create } from "zustand";

/**
 * useQuickActions: which sheet a coach quick action has open (PER-242).
 *
 * The panel itself belongs to the tab bar it opens from. These sheets are
 * mounted once at the root (`QuickActionSheetsContainer`), so they cover the
 * tab bar and stay up after the panel closes.
 *
 * `panelOpen` only tells the root that the panel is up, so nothing opens over
 * it by itself (a partner request, PER-254).
 */
export type QuickActionSheet = "train" | "weight" | "message" | "schedule";

export type QuickActionsState = {
  panelOpen: boolean;
  setPanelOpen: (panelOpen: boolean) => void;
  sheet: QuickActionSheet | null;
  openSheet: (sheet: QuickActionSheet) => void;
  closeSheet: () => void;
};

export const useQuickActions = create<QuickActionsState>((set) => ({
  panelOpen: false,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  sheet: null,
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
}));
