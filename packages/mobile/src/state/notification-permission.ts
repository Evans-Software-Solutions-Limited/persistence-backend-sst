import { create } from "zustand";

/**
 * Bumped when the user grants notification permission from an in-app
 * prompt (the launch prompt or push registration). The prompt is a system
 * alert, so the app never leaves the foreground and nothing else re-runs:
 * the chat session listens to this to register its push device straight
 * away instead of on the next launch.
 */
export interface NotificationPermissionState {
  grantedCount: number;
  noteGranted: () => void;
}

export const useNotificationPermissionSignal =
  create<NotificationPermissionState>((set) => ({
    grantedCount: 0,
    noteGranted: () => set((s) => ({ grantedCount: s.grantedCount + 1 })),
  }));
