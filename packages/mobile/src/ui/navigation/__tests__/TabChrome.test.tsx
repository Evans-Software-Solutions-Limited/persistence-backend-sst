import { act } from "@testing-library/react-native";

import { fireEvent, renderWithTheme } from "../../../../__tests__/test-utils";
import { useDrawer } from "@/state/drawer";
import { useUserMode } from "@/state/user-mode";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { TabChromeProvider } from "../TabChrome";

/** The avatar and bell on every tab, over the real header. */

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

let mockName: string | null = "Bradley Evans";
let mockEmail: string | undefined = "alex@example.com";
let mockAthleteUnread = 0;
let mockCoachUnread: number | undefined = 0;
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({
    payload: mockName ? { profile: { fullName: mockName } } : null,
  }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockEmail ? { email: mockEmail } : null }),
}));
jest.mock("@/ui/hooks/useUnreadNotificationCount", () => ({
  useUnreadNotificationCount: () => mockAthleteUnread,
}));
jest.mock("@/ui/hooks/useCoachNotifications", () => ({
  useCoachFeed: () => ({
    data:
      mockCoachUnread === undefined ? null : { unreadCount: mockCoachUnread },
  }),
}));

let mockThreads: { unread: number }[] = [];
jest.mock("@/ui/hooks/useChat", () => ({
  useChatThreads: () => ({ threads: mockThreads }),
}));

beforeEach(() => {
  mockThreads = [];
  mockPush.mockClear();
  mockName = "Bradley Evans";
  mockEmail = "alex@example.com";
  mockAthleteUnread = 2;
  mockCoachUnread = 5;
  useUserMode.setState({ mode: "athlete" });
  useDrawer.setState({ open: false });
});

const render = () =>
  renderWithTheme(
    <TabChromeProvider>
      <ScreenShell template="tab" title="Home" />
    </TabChromeProvider>,
  );

it("athlete: their unread count, their list, and the menu", () => {
  const v = render();
  expect(v.getByText("BE")).toBeTruthy();
  fireEvent.press(v.getByLabelText("Notifications, 2 new"));
  expect(mockPush).toHaveBeenCalledWith("/(app)/notifications");
  fireEvent.press(v.getByLabelText("Your menu"));
  expect(useDrawer.getState().open).toBe(true);
});

it("switching to coach swaps the count and the list the bell opens", () => {
  const v = render();
  act(() => useUserMode.setState({ mode: "coach" }));
  expect(v.queryByLabelText("Notifications, 2 new")).toBeNull();
  fireEvent.press(v.getByLabelText("Notifications, 5 new"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/(app)/coach-notifications",
  });
});

it("coach: Messages opens the inbox, counting the threads with something new", () => {
  mockThreads = [{ unread: 3 }, { unread: 0 }, { unread: 1 }];
  useUserMode.setState({ mode: "coach" });
  const v = render();
  fireEvent.press(v.getByLabelText("Messages, 2 unread"));
  expect(mockPush).toHaveBeenCalledWith("/(app)/chat");
  mockThreads = [];
  expect(render().getByLabelText("Messages")).toBeTruthy();
});

it("athlete: no Messages button on every tab (it's on Train › Plan)", () => {
  mockThreads = [{ unread: 3 }];
  expect(render().queryByTestId("header-messages")).toBeNull();
});

it("coach with no feed read yet: no count", () => {
  mockCoachUnread = undefined;
  useUserMode.setState({ mode: "coach" });
  expect(render().getByLabelText("Notifications")).toBeTruthy();
});

it("uses the email's initial until the profile loads, then a dash", () => {
  mockName = null;
  expect(render().getByText("A")).toBeTruthy();
  mockEmail = undefined;
  expect(render().getByText("–")).toBeTruthy();
});

it("outside the provider the buttons are there and do nothing", () => {
  const v = renderWithTheme(<ScreenShell template="tab" title="Home" />);
  fireEvent.press(v.getByLabelText("Your menu"));
  fireEvent.press(v.getByLabelText("Notifications"));
  expect(useDrawer.getState().open).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
});
