import { describe, expect, it } from "vitest";
import type { NotificationDispatcher } from "../../../notifications/push/notificationDispatcher";
import { toExpoMessage } from "../../../notifications/push/notificationDispatcher";
import type { AppNotification } from "../../../repositories/notificationRepository";
import { pushToAthlete } from "../sessionNotifications";

/**
 * PER-144 part 2: the athlete's session push as the phone receives it.
 *
 * The new app opens the session from `notification_type: "coach_session"`
 * plus `sessionId` (and the related entity on the in-app list). The push
 * carries no `deepLink`, so a 1.2.0 phone, which has no route for it,
 * still lands on Home: its resolver sends a tap with no deep link Home.
 * This test pins that contract so a later change stays additive.
 */

const SESSION = {
  coach: "Ellie",
  kind: "video",
  startsAt: "2026-12-01T09:00:00.000Z",
  timeZone: "Europe/London",
  location: null,
  occurrences: null,
};

function capture() {
  const sent: { userId: string; input: Record<string, unknown> }[] = [];
  const dispatcher = {
    async createAndDispatch(userId: string, input: Record<string, unknown>) {
      sent.push({ userId, input });
      return null;
    },
  } as unknown as NotificationDispatcher;
  return { sent, dispatcher };
}

describe("coach_session push contract (PER-144, 1.2.0 safe)", () => {
  it.each(["booked", "moved", "cancelled", "reminder"] as const)(
    "%s: carries the session id, the related entity and no deep link",
    async (action) => {
      const { sent, dispatcher } = capture();
      const ok = await pushToAthlete(
        dispatcher,
        "athlete-1",
        { ...SESSION, action },
        { id: "s-1", startsAt: "2026-12-01T09:00:00.000Z", seriesId: null },
      );
      expect(ok).toBe(true);
      const input = sent[0]!.input;
      expect(input).toMatchObject({
        type: "coach_session",
        relatedEntityType: "coach_session",
        relatedEntityId: "s-1",
        data: { action, sessionId: "s-1" },
      });

      const row: AppNotification = {
        id: "n-1",
        userId: "athlete-1",
        type: "coach_session",
        title: "t",
        message: "b",
        data: input.data as Record<string, unknown>,
        isRead: false,
        readAt: null,
        relatedEntityType: "coach_session",
        relatedEntityId: "s-1",
        createdAt: "2026-11-30T10:00:00.000Z",
      };
      const message = toExpoMessage(
        { deviceToken: "ExponentPushToken[a]", platform: "ios" },
        row,
      );
      expect(message.data).toMatchObject({
        notification_type: "coach_session",
        sessionId: "s-1",
        action,
      });
      // No deep link: 1.2.0 sends the tap Home rather than a missing route.
      expect(message.data?.deepLink).toBeUndefined();
      expect(message.data?.deeplink).toBeUndefined();
    },
  );

  it("never throws when the push fails", async () => {
    const dispatcher = {
      async createAndDispatch() {
        throw new Error("down");
      },
    } as unknown as NotificationDispatcher;
    const original = console.warn;
    console.warn = () => {};
    try {
      expect(
        await pushToAthlete(
          dispatcher,
          "athlete-1",
          { ...SESSION, action: "booked" },
          { id: "s-1", startsAt: "2026-12-01T09:00:00.000Z", seriesId: null },
        ),
      ).toBe(false);
    } finally {
      console.warn = original;
    }
  });
});
