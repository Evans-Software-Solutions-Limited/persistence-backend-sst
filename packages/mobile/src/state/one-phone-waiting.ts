import { create } from "zustand";
import type { OnePhoneApi, WaitingWorkout } from "@/domain/ports/onePhone.port";

/**
 * Workouts a partner logged for this account, waiting to be saved (PER-254).
 * One list feeds the Together hub, Home and the tab counts. It belongs to one
 * account: loading for another drops it first, so nothing carries over on a
 * shared phone. Kept in memory only; the server has the workouts.
 */
export interface OnePhoneWaitingState {
  userId: string | null;
  items: WaitingWorkout[];
  /** Reads the list. A failed read keeps what is already shown. */
  load: (userId: string, api: OnePhoneApi) => Promise<void>;
  /** Saved, not saved or gone: off the list now, whatever a late read says. */
  settle: (userId: string, id: string) => void;
  reset: () => void;
}

let latest = 0;
const settled = new Set<string>();

export const useOnePhoneWaitingStore = create<OnePhoneWaitingState>(
  (set, get) => ({
    userId: null,
    items: [],
    load: async (userId, api) => {
      if (get().userId !== userId) {
        settled.clear();
        set({ userId, items: [] });
      }
      const mine = ++latest;
      const result = await api.waiting();
      if (mine !== latest || get().userId !== userId || !result.ok) return;
      set({ items: result.value.filter((item) => !settled.has(item.id)) });
    },
    settle: (userId, id) => {
      if (get().userId !== userId) return;
      settled.add(id);
      set({ items: get().items.filter((item) => item.id !== id) });
    },
    reset: () => {
      latest++;
      settled.clear();
      set({ userId: null, items: [] });
    },
  }),
);
