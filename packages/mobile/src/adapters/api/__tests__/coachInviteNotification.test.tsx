import { renderWithTheme } from "../../../../__tests__/test-utils";
import { mapApiNotification } from "../sst-api.adapter";
import {
  NotificationRowPresenter,
  notificationVisual,
} from "@/ui/components/notifications/NotificationRow/NotificationRow";
import { IconUser } from "@/ui/components/icons";
import { resolveNotificationRoute } from "@/application/notifications/deep-link";
import { resolveAndPrimeNotificationRoute } from "@/ui/navigation/notificationRoute";

/**
 * A coach invited an athlete who already has an account: core writes a
 * `coach_invite` notification (and push) whose `data.deepLink` is the
 * accept-invite link with the code. A tap, from the list or the push, opens
 * the redeem screen with the code filled in.
 */
const NOW = Date.parse("2026-12-10T12:00:00.000Z");

const row = {
  id: "n-invite",
  userId: "athlete",
  type: "coach_invite",
  title: "Ellie invited you to train with them",
  message: "Open the invite to see what's ready. Your code is AB23CD.",
  data: {
    code: "AB23CD",
    deepLink: "persistencemobile://accept-invite?code=AB23CD",
  },
  isRead: false,
  readAt: null,
  relatedEntityType: "trainer_invite_code",
  relatedEntityId: "8b1f7a3e-1111-4c22-9333-444455556666",
  createdAt: "2026-12-10T11:00:00.000Z",
};

describe("coach_invite notification", () => {
  it("renders in the list with the coach icon", () => {
    const n = mapApiNotification(row as never);
    expect(notificationVisual(n.type)).toEqual({
      Icon: IconUser,
      tone: "trainer",
    });
    const { getByText } = renderWithTheme(
      <NotificationRowPresenter
        notification={n}
        onPress={jest.fn()}
        now={NOW}
      />,
    );
    expect(getByText(row.title)).toBeTruthy();
    expect(getByText(row.message)).toBeTruthy();
  });

  it("opens the accept-invite screen with the code prefilled", () => {
    const n = mapApiNotification(row as never);
    expect(n.deepLink).toBe("persistencemobile://accept-invite?code=AB23CD");
    expect(
      resolveNotificationRoute(n.deepLink, n.type, n.relatedEntityId),
    ).toBe("/(app)/accept-invite?code=AB23CD");
    expect(
      resolveAndPrimeNotificationRoute(n.deepLink, n.type, n.relatedEntityId),
    ).toBe("/(app)/accept-invite?code=AB23CD");
  });
});
