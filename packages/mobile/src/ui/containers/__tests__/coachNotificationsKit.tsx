import type { ReactElement } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type {
  CoachEvent,
  CoachNotificationSettings,
  CoachTodayItem,
} from "@/domain/models/coachNotifications";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";

/** PER-131 part 2: a harness for the iPhone coach Today, Notifications and settings. */

export const ME = "coach-1";
/** Wed 25 Nov 2026, 14:00 local. */
export const NOW = new Date(2026, 10, 25, 14, 0);
export const at = (d: number, h: number, m = 0) =>
  new Date(2026, 10, d, h, m).toISOString();

export const SAM = { id: "c-sam", name: "Sam Patel", avatarUrl: null };
export const TOM = { id: "c-tom", name: "Tom Reid", avatarUrl: null };

export function coachEvent(over: Partial<CoachEvent> = {}): CoachEvent {
  return {
    id: "e1",
    kind: "check_in_completed",
    client: SAM,
    relationshipId: "rel-1",
    entityType: null,
    entityId: null,
    payload: { formTitle: "Weekly check-in" },
    occurredAt: at(25, 9),
    readAt: null,
    actionedAt: null,
    actionable: true,
    ...over,
  };
}

export function todayItem(over: Partial<CoachTodayItem> = {}): CoachTodayItem {
  return {
    eventId: "t1",
    kind: "check_in_completed",
    client: SAM,
    facts: { formTitle: "Weekly check-in" },
    action: "review_response",
    occurredAt: at(25, 12),
    readAt: null,
    ...over,
  };
}

export function settings(
  over: Partial<CoachNotificationSettings> = {},
): CoachNotificationSettings {
  return {
    channels: {},
    defaults: {
      check_in_completed: "push",
      form_missed: "push",
      workout_completed: "off",
      training_behind: "push",
      record_hit: "push",
      message_received: "push",
      form_completed: "push",
      client_accepted: "push",
      invite_expired: "push",
      programme_ending: "push",
    },
    quietHours: { enabled: false, from: null, until: null },
    timeZone: "Europe/London",
    emailAvailable: false,
    revision: 1,
    updatedAt: null,
    ...over,
  };
}

export function harness(opts: { online?: boolean } = {}) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const netInfo = new InMemoryNetInfoAdapter(opts.online ?? true);
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: ME,
    email: "c@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo,
  };
  const render = (ui: ReactElement) =>
    renderWithTheme(
      <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>,
    );
  return { api, storage, netInfo, render };
}
