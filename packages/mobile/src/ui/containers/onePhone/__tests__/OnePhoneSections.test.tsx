import { setCurrentLanguage } from "@persistence/i18n";
import React from "react";
import { Text } from "react-native";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { useOnePhoneWaitingStore } from "@/state/one-phone-waiting";
import {
  fakeApi,
  ME,
  ok,
  refuse,
  SENDER,
  waitingRow,
  WORKOUT,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import {
  HomeWaitingSection,
  HubWaitingFootnote,
  HubWaitingSection,
  MutedPartnersContainer,
  OnePhoneSettings,
  PreviousNumbersContainer,
} from "../OnePhoneSections";

let mockUser: string | null = ME;
let mockFocus: () => void;
let mockApi: ReturnType<typeof fakeApi> | undefined;
jest.mock("expo-crypto", () => ({ randomUUID: () => "key" }));
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
    jest.requireActual("react").useEffect(cb, [cb]);
  },
  router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn() },
}));
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({ api: { onePhone: mockApi } }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));
const { router } = jest.requireMock("expo-router");
const hour = 3_600_000;
const inHours = (n: number) => new Date(Date.now() + n * hour).toISOString();
const three = [
  waitingRow({ expiresAt: inHours(3.5) }),
  waitingRow({ id: "two", workoutName: "Push A", expiresAt: inHours(20.5) }),
  waitingRow({ id: "three", workoutName: "Full Body", expiresAt: inHours(30) }),
];
const fill = async (items = three, userId = ME) => {
  mockApi!.waiting.mockResolvedValue(ok(items));
  await useOnePhoneWaitingStore.getState().load(userId, mockApi!);
};
beforeEach(() => {
  jest.clearAllMocks();
  mockUser = ME;
  mockApi = fakeApi();
  useOnePhoneWaitingStore.getState().reset();
});

it("lists waiting workouts on the Together page, amber near the end (P4, P5)", async () => {
  await fill();
  const r = renderWithTheme(
    <>
      <HubWaitingSection />
      <HubWaitingFootnote />
    </>,
  );
  expect(r.getByText("Waiting for you · 3")).toBeTruthy();
  expect(r.getByText("3 h left")).toBeTruthy();
  expect(r.getAllByTestId("one-phone-time-soon")).toHaveLength(1);
  expect(r.queryByText(/show at the top of this page/)).toBeNull();
  expect(rawTextOutsideText(r)).toEqual([]);
  fireEvent.press(r.getByText("Lower Body B"));
  expect(router.push).toHaveBeenCalledWith(
    `/(app)/together/sent-workouts/${WORKOUT}`,
  );
});

it("says where they would show when none wait (P3), and hides expired ones", async () => {
  await fill([waitingRow({ expiresAt: inHours(-1) })]);
  const r = renderWithTheme(
    <>
      <HubWaitingSection />
      <HomeWaitingSection />
      <HubWaitingFootnote />
    </>,
  );
  expect(r.queryByTestId("one-phone-waiting")).toBeNull();
  expect(r.queryByTestId("home-one-phone-waiting")).toBeNull();
  expect(
    r.getByText(
      "Workouts a partner logs for you on their phone show at the top of this page.",
    ),
  ).toBeTruthy();
});

it("shows two at most on Home, with the full count (HW1, HW2)", async () => {
  await fill();
  const r = renderWithTheme(<HomeWaitingSection />);
  expect(r.getByText("3 to save")).toBeTruthy();
  expect(r.getAllByText("Review")).toHaveLength(2);
  expect(r.getByText("Bradley logged it with you · 3 h left")).toBeTruthy();
  expect(rawTextOutsideText(r)).toEqual([]);
  fireEvent.press(r.getByLabelText("Review Push A"));
  expect(router.push).toHaveBeenCalledWith("/(app)/together/sent-workouts/two");
  fireEvent.press(r.getByText("Together ›"));
  expect(router.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/train");
});

it("shows nothing of another account's list", async () => {
  await fill();
  mockUser = "someone-else";
  const r = renderWithTheme(<HomeWaitingSection />);
  expect(r.UNSAFE_queryAllByType(Text)).toHaveLength(0);
});

it("switches logging off, which hides the other rows (S1, S2)", async () => {
  const r = renderWithTheme(<OnePhoneSettings />);
  await waitFor(() =>
    expect(r.getByText("0 of 1 partner can see them")).toBeTruthy(),
  );
  expect(rawTextOutsideText(r)).toEqual([]);
  fireEvent.press(r.getByText("Previous numbers"));
  fireEvent.press(r.getByText("Muted"));
  expect(router.push.mock.calls.map((c: string[]) => c[0])).toEqual([
    "/(app)/together/previous-numbers",
    "/(app)/together/muted",
  ]);
  const toggle = r.getByLabelText("Partners can log for me");
  await act(async () => {
    fireEvent.press(toggle);
    fireEvent.press(toggle);
  });
  expect(mockApi!.setPartnersCanLog).toHaveBeenCalledTimes(1);
  expect(mockApi!.setPartnersCanLog).toHaveBeenCalledWith("key", false);
  expect(
    r.getByText("Off. Partners can’t pick you when they train on one phone."),
  ).toBeTruthy();
  expect(r.queryByText("Muted")).toBeNull();
});

it("puts a switch back when the change is refused", async () => {
  const r = renderWithTheme(<OnePhoneSettings />);
  await waitFor(() => expect(r.getByText("Muted")).toBeTruthy());
  mockApi!.setPartnersCanLog.mockResolvedValue(refuse(undefined, "network"));
  await act(
    async () =>
      void fireEvent.press(r.getByLabelText("Partners can log for me")),
  );
  expect(
    r.getByLabelText("Partners can log for me").props.accessibilityState
      .checked,
  ).toBe(true);
  expect(r.getByText(/Could not change that/)).toBeTruthy();
  // Coming back to the page later, the old error is gone.
  await act(async () => mockFocus());
  expect(r.queryByText(/Could not change that/)).toBeNull();
});

it.each([
  ["Muted partners", MutedPartnersContainer, "setMuted"],
  ["Previous numbers", PreviousNumbersContainer, "setPreviousNumbers"],
] as const)(
  "%s lists everyone, so it shows whichever change was refused",
  async (_name, Page, call) => {
    mockApi!.settings.mockResolvedValue(
      ok({
        partnersCanLogForMe: true,
        muted: [
          {
            person: { userId: SENDER, displayName: "Sam", avatarUrl: null },
            mutedSince: "2026-12-09T12:00:00Z",
          },
        ],
      }),
    );
    mockApi![call].mockResolvedValue(refuse(undefined, "network") as never);
    const r = renderWithTheme(<Page />);
    const control = await waitFor(() =>
      call === "setMuted"
        ? r.getByText("Unmute")
        : r.getByLabelText(/my previous numbers$/),
    );
    await act(async () => void fireEvent.press(control));
    expect(mockApi![call]).toHaveBeenCalledTimes(1);
    expect(r.getByText(/Could not change that/)).toBeTruthy();
  },
);

it("offers no switch until the settings are read, and none without the port", async () => {
  mockApi!.settings.mockRejectedValue(new Error("offline"));
  const r = renderWithTheme(<OnePhoneSettings />);
  await waitFor(() => expect(r.getByText(/Could not load this/)).toBeTruthy());
  expect(r.queryByLabelText("Partners can log for me")).toBeNull();
  mockApi = undefined;
  expect(
    renderWithTheme(<OnePhoneSettings />).queryByTestId("one-phone-settings"),
  ).toBeNull();
});

it("shares previous numbers one partner at a time, off until chosen (S3)", async () => {
  const r = renderWithTheme(<PreviousNumbersContainer />);
  expect(r.getByText("Loading…")).toBeTruthy();
  const label = "Show Bradley Evans my previous numbers";
  await waitFor(() => expect(r.getByLabelText(label)).toBeTruthy());
  expect(r.getByLabelText(label).props.accessibilityState.checked).toBe(false);
  expect(r.getByText("Off")).toBeTruthy();
  await act(async () => void fireEvent.press(r.getByLabelText(label)));
  expect(mockApi!.setPreviousNumbers).toHaveBeenCalledWith(SENDER, "key", true);
  expect(r.getByText("On since 17 Dec")).toBeTruthy();
  expect(rawTextOutsideText(r)).toEqual([]);
  await act(async () => void fireEvent.press(r.getByLabelText(label)));
  expect(r.getByText("Off")).toBeTruthy();
});

it("unmutes from the muted list (S4)", async () => {
  const r = renderWithTheme(<MutedPartnersContainer />);
  await waitFor(() => expect(r.getByText("Muted 9 Dec")).toBeTruthy());
  expect(rawTextOutsideText(r)).toEqual([]);
  mockApi!.setMuted.mockRejectedValueOnce(new Error("offline"));
  await act(async () => void fireEvent.press(r.getByText("Unmute")));
  expect(r.getByText("Bradley Evans")).toBeTruthy();
  await act(async () => void fireEvent.press(r.getByText("Unmute")));
  expect(mockApi!.setMuted).toHaveBeenLastCalledWith(SENDER, "key", false);
  expect(r.queryByText("Bradley Evans")).toBeNull();
});

it.each([PreviousNumbersContainer, MutedPartnersContainer])(
  "says when a list can't be read",
  async (Page) => {
    mockApi!.previousNumbers.mockResolvedValue(refuse(undefined, "network"));
    const r = renderWithTheme(<Page />);
    await waitFor(() =>
      expect(r.getByText(/Could not load this/)).toBeTruthy(),
    );
  },
);

it("drops one account's settings the moment another signs in", async () => {
  const r = renderWithTheme(<MutedPartnersContainer />);
  await waitFor(() => expect(r.getByText("Bradley Evans")).toBeTruthy());
  mockUser = "someone-else";
  mockApi!.settings.mockReturnValue(new Promise(() => {}) as never);
  r.rerender(<MutedPartnersContainer />);
  expect(r.queryByText("Bradley Evans")).toBeNull();
});

it.each([PreviousNumbersContainer, MutedPartnersContainer])(
  "goes back, and lists several people",
  async (Page) => {
    const kemi = { userId: "k", displayName: "Kemi Obi", avatarUrl: null };
    const row = { allowed: true, allowedSince: null, sharesWithMe: false };
    const sam = { userId: "s", displayName: null, avatarUrl: null };
    mockApi!.previousNumbers.mockResolvedValue(
      ok([
        { ...row, person: kemi },
        { ...row, person: sam },
      ]),
    );
    mockApi!.settings.mockResolvedValue(
      ok({
        partnersCanLogForMe: true,
        muted: [kemi, sam].map((person) => ({
          person,
          mutedSince: "2026-12-09T12:00:00Z",
        })),
      }),
    );
    const r = renderWithTheme(<Page />);
    await waitFor(() => expect(r.getByText("Kemi Obi")).toBeTruthy());
    expect(r.getByText("Training partner")).toBeTruthy();
    fireEvent.press(r.getByLabelText("Back"));
    expect(router.back).toHaveBeenCalled();
  },
);

it("says how many of several partners see my numbers", async () => {
  const row = { allowed: true, allowedSince: null, sharesWithMe: false };
  mockApi!.previousNumbers.mockResolvedValue(
    ok(
      ["a", "b", "c"].map((userId, i) => ({
        ...row,
        allowed: i < 2,
        person: { userId, displayName: userId, avatarUrl: null },
      })),
    ),
  );
  const r = renderWithTheme(<OnePhoneSettings />);
  await waitFor(() =>
    expect(r.getByText("2 of 3 partners can see them")).toBeTruthy(),
  );
});
it("rewrites a load error when the language changes", async () => {
  mockApi!.previousNumbers.mockResolvedValue(refuse("UNAVAILABLE") as never);
  const r = renderWithTheme(<PreviousNumbersContainer />);
  await waitFor(() => expect(r.getByText(/^Could not load/)).toBeTruthy());
  try {
    act(() => setCurrentLanguage("de"));
    expect(r.getByText(/^Das konnte nicht geladen werden\./)).toBeTruthy();
  } finally {
    act(() => setCurrentLanguage("en"));
  }
});
