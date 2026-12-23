import React from "react";
import { AppState, BackHandler, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { SHEET_SLIDE_MS } from "../../../../../__tests__/closing-sheet-mock";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import {
  editRow,
  startOnePhone,
  type OnePhoneLive,
} from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { ONE_PHONE_RETRY_MS } from "@/ui/hooks/useOnePhoneSession";
import { useOnePhoneWaitingStore } from "@/state/one-phone-waiting";
import { usePartnerRequests } from "@/state/partner-requests";
import { PARTNER_REQUEST_POLL_MS } from "@/ui/hooks/usePartnerRequestOffer";
import { useActiveWorkout } from "@/state/active-workout";
import {
  at,
  fakeApi,
  jo,
  ME,
  mintUuid,
  ok,
  ownSession,
  refuse,
  SENDER,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { OnePhoneHost } from "../OnePhoneHost";
import { OwnQrRequestSheet } from "../OwnQrRequestSheet";

let mockUser: string | null = ME;
let mockSegments: string[] = [];
let mockKeys = 0;
const mockSocial = { requests: jest.fn(), decide: jest.fn() };
const mockOnePhone = fakeApi();
const mockListeners = new Set<(info?: { type: string | null }) => void>();
const mockNet = new Set<(online: boolean) => void>();
let mockOnline = true;
let mockActive: { id: string } | null = null;
const mockActiveReads = jest.fn();
const pointer = {
  sessionId: "local-1",
  workoutId: null,
  name: "Push",
  startedAt: "2026-12-23T10:00:00Z",
};
const mockAdapters = {
  auth: {
    getSession: async () => ({ ok: true, value: { userId: mockUser } }),
  },
  storage: {
    getActiveSession: (id: string) => {
      mockActiveReads(id);
      return mockActive;
    },
  },
  netInfo: {
    isConnected: async () => mockOnline,
    subscribe: (l: (online: boolean) => void) => {
      mockNet.add(l);
      return () => mockNet.delete(l);
    },
  },
  api: { togetherSocial: mockSocial, onePhone: mockOnePhone },
  notifications: {
    addNotificationReceivedListener: (l: () => void) => {
      mockListeners.add(l);
      return () => mockListeners.delete(l);
    },
  },
};
jest.mock("@react-native-async-storage/async-storage", () => {
  const kept = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: async (key: string) => kept.get(key) ?? null,
      setItem: async (key: string, value: string) => void kept.set(key, value),
      removeItem: async (key: string) => void kept.delete(key),
      clear: async () => kept.clear(),
    },
  };
});
jest.mock("@gorhom/bottom-sheet", () =>
  jest
    .requireActual("../../../../../__tests__/closing-sheet-mock")
    .closingSheetMock(),
);
jest.mock("expo-crypto", () => ({ randomUUID: () => `key-${++mockKeys}` }));
jest.mock("expo-router", () => ({ useSegments: () => mockSegments }));
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => mockAdapters,
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));

const request = (over: object = {}) => ({
  id: "r1",
  userId: ME,
  friendId: SENDER,
  initiatedBy: SENDER,
  status: "pending",
  createdAt: new Date().toISOString(),
  updatedAt: "2026-12-18",
  person: { userId: SENDER, displayName: "Bradley Evans", avatarUrl: null },
  ...over,
});
const page = (data: object[], nextCursor: string | null = null) =>
  ok({ data, nextCursor });
let appState: Set<(state: string) => void>;
const goTo = (state: string) =>
  act(async () => appState.forEach((l) => l(state)));
const push = (type: string) =>
  act(async () => mockListeners.forEach((l) => l({ type })));
const tick = (ms = PARTNER_REQUEST_POLL_MS) =>
  act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const showQr = (visible: boolean) =>
  act(async () => usePartnerRequests.getState().setOwnQrVisible(visible));
async function mount() {
  const r = renderWithTheme(<OnePhoneHost />);
  await tick(0);
  return r;
}
type View = Awaited<ReturnType<typeof mount>>;
const visible = (r: View) =>
  r.UNSAFE_getByType(BottomSheet).props.visible as boolean;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockListeners.clear();
  appState = new Set();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    l: (state: string) => void,
  ) => {
    appState.add(l);
    return { remove: () => appState.delete(l) };
  }) as never);
  await AsyncStorage.clear();
  useOnePhoneWaitingStore.getState().reset();
  usePartnerRequests.setState({
    ownQrVisible: false,
    atQr: null,
    revision: 0,
  });
  useOnePhoneSessionStore.getState().reset();
  mockOnline = true;
  mockActive = null;
  useActiveWorkout.setState({ active: null, expanded: false });
  mockUser = ME;
  mockSegments = ["(app)", "together", "partners"];
  mockSocial.requests.mockReset().mockResolvedValue(page([request()]));
  mockSocial.decide
    .mockReset()
    .mockResolvedValue(ok({ requestId: "r1", status: "accepted" }));
});
afterEach(() => jest.useRealTimers());

it("offers a request on arrival, and accepts it once (P0)", async () => {
  const r = await mount();
  expect(visible(r)).toBe(true);
  expect(
    r.getByText("Bradley Evans wants to be your training partner"),
  ).toBeTruthy();
  expect(r.getByText("Just now")).toBeTruthy();
  expect(rawTextOutsideText(r)).toEqual([]);
  await act(async () => {
    fireEvent.press(r.getByText("Accept"));
    fireEvent.press(r.getByText("Accept"));
  });
  expect(mockSocial.decide).toHaveBeenCalledTimes(1);
  expect(mockSocial.decide).toHaveBeenCalledWith(
    expect.any(String),
    "r1",
    "accept",
  );
  expect(visible(r)).toBe(false);
  expect(usePartnerRequests.getState().revision).toBe(1);
});

it("Not now leaves the request alone and never asks again", async () => {
  const r = await mount();
  await act(async () => void fireEvent.press(r.getByText("Not now")));
  expect(visible(r)).toBe(false);
  expect(mockSocial.decide).not.toHaveBeenCalled();
  r.unmount();
  expect(visible(await mount())).toBe(false);
});

it("asks another account on this phone about its own request", async () => {
  const r = await mount();
  await act(async () => void fireEvent.press(r.getByText("Not now")));
  mockUser = "other";
  r.rerender(<OnePhoneHost />);
  await tick(0);
  expect(visible(r)).toBe(true);
});

it("polls only while the QR shows and the app is in front", async () => {
  mockSocial.requests.mockResolvedValue(page([]));
  const r = await mount();
  const calls = () => mockSocial.requests.mock.calls.length;
  expect(calls()).toBe(1);
  await tick(PARTNER_REQUEST_POLL_MS * 5);
  expect(calls()).toBe(1);
  await showQr(true);
  await tick();
  await tick();
  expect(calls()).toBe(3);
  await goTo("background");
  await tick(PARTNER_REQUEST_POLL_MS * 5);
  expect(calls()).toBe(3);
  mockSocial.requests.mockResolvedValue(page([request()]));
  await goTo("active");
  expect(calls()).toBe(4);
  expect(visible(r)).toBe(true);
  await showQr(false);
  await tick(PARTNER_REQUEST_POLL_MS * 5);
  expect(calls()).toBe(4);
  r.unmount();
  expect(appState.size).toBe(0);
  expect(mockListeners.size).toBe(0);
});

it("never overlaps a slow poll, and reads again for a push that came during one", async () => {
  mockSocial.requests.mockResolvedValue(page([]));
  const r = await mount();
  await showQr(true);
  let answer!: (v: unknown) => void;
  mockSocial.requests.mockReturnValueOnce(new Promise((d) => (answer = d)));
  await tick();
  await tick();
  await tick();
  expect(mockSocial.requests).toHaveBeenCalledTimes(2);
  mockSocial.requests.mockResolvedValue(page([request()]));
  await push("friend_request");
  expect(mockSocial.requests).toHaveBeenCalledTimes(2);
  await act(async () => answer(page([])));
  expect(mockSocial.requests).toHaveBeenCalledTimes(3);
  expect(visible(r)).toBe(true);
});

it("reads every page, and skips requests sent by me or already settled", async () => {
  mockSocial.requests.mockImplementation(async (cursor?: string) =>
    cursor
      ? page([
          request({
            id: "old",
            createdAt: "2026-12-01T10:00:00Z",
            person: null,
          }),
        ])
      : page(
          [
            request({ id: "mine", initiatedBy: ME }),
            request({ id: "done", status: "accepted" }),
          ],
          "next",
        ),
  );
  const r = await mount();
  expect(
    r.getByText("Training partner wants to be your training partner"),
  ).toBeTruthy();
  // Sent weeks ago: not "Just now".
  expect(r.queryByText("Just now")).toBeNull();
});

it("closes the sheet when the request is withdrawn", async () => {
  const r = await mount();
  mockSocial.requests.mockResolvedValue(page([]));
  await push("friend_request");
  expect(visible(r)).toBe(false);
});

it("offline: keeps the request, and tries again with the same key", async () => {
  mockSocial.requests.mockRejectedValueOnce(new Error("offline"));
  const r = await mount();
  expect(visible(r)).toBe(false);
  mockSocial.requests.mockResolvedValueOnce(refuse(undefined, "network"));
  await push("friend_request");
  expect(visible(r)).toBe(false);
  await push("friend_request");
  mockSocial.decide
    .mockResolvedValueOnce(refuse(undefined, "network"))
    .mockRejectedValueOnce(new Error("offline"));
  for (let i = 0; i < 2; i++) {
    await act(async () => void fireEvent.press(r.getByText("Accept")));
    expect(r.getByText(/Could not accept/)).toBeTruthy();
  }
  await act(async () => void fireEvent.press(r.getByText("Accept")));
  expect(visible(r)).toBe(false);
  expect(new Set(mockSocial.decide.mock.calls.map((c) => c[0])).size).toBe(1);
});

it("closes for a request already answered on another phone", async () => {
  mockSocial.decide.mockResolvedValue(refuse("INVALID_STATE"));
  const r = await mount();
  await act(async () => void fireEvent.press(r.getByText("Accept")));
  expect(visible(r)).toBe(false);
});

it.each(["{oops", "{}"])(
  "survives an unreadable list of requests already shown: %s",
  async (kept) => {
    await AsyncStorage.setItem(`together.partner-request.seen.v1:${ME}`, kept);
    expect(visible(await mount())).toBe(true);
  },
);

it("Not now holds while the app is open, even if the phone can't save it", async () => {
  const r = await mount();
  const full = jest
    .spyOn(AsyncStorage, "setItem")
    .mockRejectedValue(new Error("disk full"));
  await act(async () => void fireEvent.press(r.getByText("Not now")));
  await push("friend_request");
  expect(visible(r)).toBe(false);
  full.mockRestore();
});

it.each([
  ["(tabs)", "home"],
  ["(tabs)", "train"],
  ["profile", "edit"],
  ["together", "partners"],
  ["session", "summary"],
])("opens on any screen outside a workout: %s/%s", async (...screen) => {
  mockSegments = ["(app)", ...screen];
  expect(visible(await mount())).toBe(true);
});

it.each([["session"], ["session", "rate"], ["session", "together-review"]])(
  "never opens while logging, rating or reviewing: %s %s",
  async (...screen) => {
    // A coach's or past workout may keep no session of its own.
    mockSegments = ["(app)", ...screen];
    expect(visible(await mount())).toBe(false);
  },
);

it("waits for a minimised workout to end, then opens without a change of screen", async () => {
  mockActive = { id: "local-1" };
  const r = await mount();
  expect(visible(r)).toBe(false);
  await push("friend_request");
  expect(visible(r)).toBe(false);
  expect(mockActiveReads).toHaveBeenLastCalledWith(ME);
  mockActive = null;
  await act(async () => useActiveWorkout.getState().end());
  expect(visible(r)).toBe(true);
});

describe("my own QR open during a workout", () => {
  const SEEN = `together.partner-request.seen.v1:${ME}`;
  /** The app's root, and the screen with the QR, which draws over it. */
  const App = ({ qr }: { qr: boolean }) => (
    <>
      <OnePhoneHost />
      <OwnQrRequestSheet qrShowing={qr} />
    </>
  );
  const sheets = (r: View) =>
    r
      .UNSAFE_getAllByType(BottomSheet)
      .map((sheet) => sheet.props.visible as boolean);
  const setQr = async (r: View, qr: boolean) => {
    r.rerender(<App qr={qr} />);
    await showQr(qr);
  };
  const ROOT = [true, false];
  const AT_QR = [false, true];
  const NONE = [false, false];
  beforeEach(() => {
    mockActive = { id: "local-1" };
    mockSegments = ["(app)", "together", "one-phone"];
    mockSocial.requests.mockResolvedValue(page([]));
  });
  async function open() {
    const r = renderWithTheme(<App qr={false} />);
    await tick(0);
    await setQr(r, true);
    return r;
  }

  it("shows the scan over the QR, not behind it, and accepts it once", async () => {
    const r = await open();
    expect(sheets(r)).toEqual(NONE);
    mockSocial.requests.mockResolvedValue(page([request()]));
    await tick();
    expect(sheets(r)).toEqual(AT_QR);
    expect(rawTextOutsideText(r)).toEqual([]);
    mockSocial.decide.mockResolvedValueOnce(refuse(undefined, "network"));
    await act(async () => void fireEvent.press(r.getByText("Accept")));
    expect(r.getByText(/Could not accept/)).toBeTruthy();
    await act(async () => void fireEvent.press(r.getByText("Accept")));
    expect(mockSocial.decide.mock.calls.map((c) => c.slice(1))).toEqual([
      ["r1", "accept"],
      ["r1", "accept"],
    ]);
    expect(sheets(r)).toEqual(NONE);
    expect(usePartnerRequests.getState().revision).toBe(1);
  });

  it("closed before they scan: nothing interrupts, and it's offered after the workout", async () => {
    const r = await open();
    await setQr(r, false);
    mockSocial.requests.mockResolvedValue(page([request()]));
    await push("friend_request");
    await tick(PARTNER_REQUEST_POLL_MS * 3);
    expect(sheets(r)).toEqual(NONE);
    mockSegments = ["(app)", "session"];
    r.rerender(<App qr={false} />);
    await tick();
    expect(sheets(r)).toEqual(NONE);
    expect(await AsyncStorage.getItem(SEEN)).toBeNull();
    mockActive = null;
    mockSegments = ["(app)", "(tabs)", "home"];
    r.rerender(<App qr={false} />);
    await tick(0);
    expect(sheets(r)).toEqual(ROOT);
  });

  it("closing the QR under an unanswered request isn't Not now", async () => {
    const r = await open();
    mockSocial.requests.mockResolvedValue(page([request()]));
    await tick();
    await setQr(r, false);
    // Still sliding away: too late to answer, either way.
    await act(async () => {
      fireEvent.press(r.getByText("Accept"));
      fireEvent.press(r.getByText("Not now"));
    });
    expect(mockSocial.decide).not.toHaveBeenCalled();
    await tick(SHEET_SLIDE_MS * 2);
    expect(sheets(r)).toEqual(NONE);
    expect(await AsyncStorage.getItem(SEEN)).toBeNull();
    await setQr(r, true);
    expect(sheets(r)).toEqual(AT_QR);
  });

  it("names someone else who asks meanwhile, then shows the person who scanned", async () => {
    const kai = request({
      id: "r2",
      friendId: "kai",
      initiatedBy: "kai",
      person: { userId: "kai", displayName: "Kai Moss", avatarUrl: null },
    });
    const r = await open();
    mockSocial.requests.mockResolvedValue(page([kai]));
    await tick();
    expect(sheets(r)).toEqual(AT_QR);
    expect(
      r.getByText("Kai Moss wants to be your training partner"),
    ).toBeTruthy();
    mockSocial.requests.mockResolvedValue(page([request(), kai]));
    await tick();
    // Never swapped under a finger about to press Accept.
    expect(
      r.getByText("Kai Moss wants to be your training partner"),
    ).toBeTruthy();
    await act(async () => void fireEvent.press(r.getByText("Not now")));
    expect(mockSocial.decide).not.toHaveBeenCalled();
    await tick();
    expect(sheets(r)).toEqual(AT_QR);
    expect(
      r.getByText("Bradley Evans wants to be your training partner"),
    ).toBeTruthy();
  });

  it("stays away from the workout screen itself, even with a QR left open below", async () => {
    const r = await open();
    mockSocial.requests.mockResolvedValue(page([request()]));
    mockSegments = ["(app)", "session"];
    r.rerender(<App qr />);
    await tick();
    expect(sheets(r)).toEqual(NONE);
  });

  it("takes nothing to the next account on this phone", async () => {
    const r = await open();
    mockSocial.requests.mockResolvedValue(page([request()]));
    await tick();
    expect(sheets(r)).toEqual(AT_QR);
    mockUser = null;
    r.rerender(<App qr />);
    await tick(0);
    expect(usePartnerRequests.getState().atQr).toBeNull();
    // Only the screen's own sheet is left, and it is closed.
    expect(sheets(r)).toEqual([false]);
  });
});

it("hides when a workout starts under it, and that isn't Not now", async () => {
  const r = await mount();
  expect(visible(r)).toBe(true);
  mockActive = { id: "local-1" };
  await act(async () => useActiveWorkout.getState().start(pointer));
  expect(visible(r)).toBe(false);
  mockActive = null;
  await act(async () => useActiveWorkout.getState().end());
  expect(visible(r)).toBe(true);
});

it("keeps the waiting list fresh: on launch, on return and on its push", async () => {
  await mount();
  expect(mockOnePhone.waiting).toHaveBeenCalledTimes(1);
  expect(useOnePhoneWaitingStore.getState()).toMatchObject({
    userId: ME,
    items: [expect.anything()],
  });
  await push("sent_workout");
  await goTo("inactive");
  await goTo("active");
  expect(mockOnePhone.waiting).toHaveBeenCalledTimes(2);
  await goTo("background");
  await goTo("active");
  expect(mockOnePhone.waiting).toHaveBeenCalledTimes(3);
  await push("coach_message");
  expect(mockOnePhone.waiting).toHaveBeenCalledTimes(3);
});

it("does nothing signed out", async () => {
  mockUser = null;
  const r = await mount();
  expect(r.UNSAFE_queryAllByType(Text)).toHaveLength(0);
  expect(mockSocial.requests).not.toHaveBeenCalled();
  expect(mockOnePhone.waiting).not.toHaveBeenCalled();
});

describe("partners' halves of my own workout", () => {
  /** A workout with one logged set for Jo, as a killed app left it. */
  async function leftBehind(over: Partial<OnePhoneLive> = {}) {
    const live = startOnePhone(ownSession(), [jo], mintUuid);
    const [row] = Object.values(live.partners[0]!.rows)[0]!;
    const store = useOnePhoneSessionStore.getState();
    await store.load(ME);
    await store.begin(ME, {
      ...editRow(live, jo.userId, row!.setId, { reps: 8, weightKg: 70 }),
      ...over,
    });
    store.reset();
  }
  const state = () => useOnePhoneSessionStore.getState();

  it("still go when the app was killed after my own workout saved", async () => {
    await leftBehind({ finishingAt: at(17, 18, 57) });
    await mount();
    expect(mockOnePhone.send).toHaveBeenCalledTimes(1);
    expect(mockOnePhone.send.mock.calls[0]![1]).toMatchObject({
      recipientId: jo.userId,
      startedAt: at(17, 18, 5),
      completedAt: at(17, 18, 57),
    });
    expect(state()).toMatchObject({
      live: null,
      sent: [{ partners: [{ status: "waiting" }] }],
    });
  });
  it("stay with my open workout when it never finished saving", async () => {
    await leftBehind({ finishingAt: at(17, 18, 57) });
    mockActive = { id: "local-1" };
    await mount();
    expect(mockOnePhone.send).not.toHaveBeenCalled();
    expect(state().live).toMatchObject({ localSessionId: "local-1" });
    expect(state().live!.finishingAt).toBeUndefined();
  });
  it("go with my workout when I discarded it", async () => {
    await leftBehind();
    await mount();
    expect(mockOnePhone.send).not.toHaveBeenCalled();
    expect(state()).toMatchObject({ live: null, sent: [] });
  });
  it("wait offline, go when the connection returns, and are retried while open", async () => {
    await leftBehind({ finishingAt: at(17, 18, 57) });
    mockOnline = false;
    mockOnePhone.send.mockResolvedValue(refuse(undefined, "network"));
    await mount();
    const before = mockOnePhone.send.mock.calls.length;
    await tick(ONE_PHONE_RETRY_MS * 2);
    expect(mockOnePhone.send).toHaveBeenCalledTimes(before);
    await act(async () => mockNet.forEach((l) => l(true)));
    expect(mockOnePhone.send).toHaveBeenCalledTimes(before + 1);
    mockOnePhone.send.mockResolvedValue(
      ok({
        id: SENDER,
        status: "waiting",
        expiresAt: at(19, 19),
        resolvedAt: null,
      }),
    );
    await goTo("background");
    await tick(ONE_PHONE_RETRY_MS * 2);
    expect(mockOnePhone.send).toHaveBeenCalledTimes(before + 1);
    await goTo("active");
    expect(mockOnePhone.send).toHaveBeenCalledTimes(before + 2);
    await tick(ONE_PHONE_RETRY_MS * 3);
    expect(mockOnePhone.send).toHaveBeenCalledTimes(before + 2);
    expect(state().sent[0]!.partners[0]!.status).toBe("waiting");
  });
});

describe("how the request sheet closes", () => {
  const SEEN = `together.partner-request.seen.v1:${ME}`;
  const go = async (r: View, ...segments: string[]) => {
    mockSegments = segments;
    r.rerender(<OnePhoneHost />);
    await tick(0);
  };
  const leave = (r: View) => go(r, "(app)", "session");
  const comeBack = (r: View) => go(r, "(app)", "together", "partners");

  it("opening a workout isn't Not now: it's offered again afterwards", async () => {
    const r = await mount();
    await leave(r);
    await tick(SHEET_SLIDE_MS * 2);
    expect(visible(r)).toBe(false);
    expect(await AsyncStorage.getItem(SEEN)).toBeNull();
    await comeBack(r);
    expect(visible(r)).toBe(true);
    expect(r.getByText("Accept")).toBeTruthy();
    // Still there after the app is killed, too.
    await leave(r);
    await tick(SHEET_SLIDE_MS * 2);
    r.unmount();
    mockSegments = ["(app)", "together", "partners"];
    expect(visible(await mount())).toBe(true);
  });
  it("survives a return while it is still sliding away", async () => {
    const r = await mount();
    await leave(r);
    await tick(SHEET_SLIDE_MS / 2);
    await comeBack(r);
    await tick(SHEET_SLIDE_MS * 2);
    expect(visible(r)).toBe(true);
    expect(await AsyncStorage.getItem(SEEN)).toBeNull();
  });
  it("a close held from an earlier showing can't answer for the person", async () => {
    const r = await mount();
    const held = r.UNSAFE_getByType(BottomSheet).props.onClose as () => void;
    await leave(r);
    await act(async () => held());
    await comeBack(r);
    await act(async () => held());
    expect(visible(r)).toBe(true);
    expect(await AsyncStorage.getItem(SEEN)).toBeNull();
  });
  it("isn't offered on return once it was withdrawn", async () => {
    const r = await mount();
    await leave(r);
    await tick(SHEET_SLIDE_MS * 2);
    mockSocial.requests.mockResolvedValue(page([]));
    await comeBack(r);
    expect(visible(r)).toBe(false);
  });
  it.each<[string, (r: View) => void]>([
    ["a swipe down", (r) => fireEvent.press(r.getByTestId("sheet-swipe-down"))],
    ["a tap outside", (r) => fireEvent.press(r.getByTestId("sheet-backdrop"))],
    ["Not now", (r) => fireEvent.press(r.getByText("Not now"))],
  ])("%s means Not now, for good", async (_name, closeIt) => {
    const r = await mount();
    await act(async () => closeIt(r));
    await tick(SHEET_SLIDE_MS * 2);
    expect(visible(r)).toBe(false);
    expect(await AsyncStorage.getItem(SEEN)).toBe('["r1"]');
    await leave(r);
    await comeBack(r);
    expect(visible(r)).toBe(false);
  });
  it("Android back means Not now", async () => {
    const listen = jest.spyOn(BackHandler, "addEventListener");
    const r = await mount();
    const back = listen.mock.calls.at(-1)![1] as () => boolean;
    await act(async () => void back());
    expect(visible(r)).toBe(false);
    expect(await AsyncStorage.getItem(SEEN)).toBe('["r1"]');
    listen.mockRestore();
  });
});
