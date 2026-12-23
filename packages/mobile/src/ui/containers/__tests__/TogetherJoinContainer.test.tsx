import React from "react";
import { AppState, Linking, type AppStateStatus } from "react-native";
import { holdBackground } from "@/adapters/together/promptLifecycle";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";
import {
  CODE_PREVIEW_WAIT_MS,
  NEARBY_CODE_WAIT_MS,
  TogetherJoinContainer,
  togetherSearchFailure,
} from "../TogetherJoinContainer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  redirectSystemPathForDeepLink,
  resolveNotificationRoute,
} from "@/application/notifications/deep-link";
import type { OnePhoneLive } from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { usePendingTogetherJoin } from "@/state/pending-together-join";
// Nearby is on in the app (TOGETHER_NEARBY_ENABLED). Switching it off is the
// fallback, so the Online-only flow stays covered: those tests set
// mockNearby.enabled = false.
const mockNearby = { enabled: true };
jest.mock("@/domain/models/togetherNearby", () => ({
  get TOGETHER_NEARBY_ENABLED() {
    return mockNearby.enabled;
  },
}));
beforeEach(() => {
  mockNearby.enabled = true;
});

let mockHasLobby = true,
  mockHasCloud = true;
let mockUser = "u",
  mockParams: any = {},
  mockActive: any = null,
  mockState: any,
  mockCloudState: any,
  mockSharedPlan: any;
const mockRouter = { back: jest.fn(), replace: jest.fn() },
  mockRequest = jest.fn(),
  mockReread = jest.fn();
const mockStorage = {
  getActiveSession: jest.fn(() => mockActive),
  cacheActiveSession: jest.fn(),
  getCachedExercises: () => [
    { id: "33333333-3333-4333-8333-333333333333", name: "Squat" },
  ],
};
const listeners = new Set<() => void>();
const emit = (change: any) => {
  mockState = { ...mockState, ...change };
  listeners.forEach((l) => l());
};
const publish = (change: any) => act(() => emit(change));
const cloudListeners = new Set<() => void>();
const publishCloud = (change: any) =>
  act(() => {
    mockCloudState = { ...mockCloudState, ...change };
    cloudListeners.forEach((l) => l());
  });
const plan = {
  name: "Push",
  exercises: [
    {
      planExerciseId: "22222222-2222-4222-8222-222222222222",
      exerciseId: "33333333-3333-4333-8333-333333333333",
      order: 0,
      targetSets: 1,
    },
  ],
};
const mockLobby: any = {
  getSnapshot: () => mockState,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  cancel: jest.fn(async () => {}),
  selectTransport: jest.fn(),
  selectInvite: jest.fn(async () => {}),
  selectCode: jest.fn(async () => {}),
  join: jest.fn(async () => {}),
  browse: jest.fn(async () => {}),
  selectDiscovered: jest.fn(async () => {}),
  workout: {
    promote: jest.fn(async () => {}),
    getPlan: jest.fn((): any => ownPlan),
  },
  shared: {
    getSnapshot: () => ({ plan: mockSharedPlan }),
    setOwnPlan: jest.fn(),
    publishOwnActivity: jest.fn(async () => {}),
  },
};
/** The guest's own plan once promoted: their planExerciseIds, the host's exercises. */
const ownPlan = {
  name: "Push",
  exercises: [
    {
      planExerciseId: "44444444-4444-4444-8444-444444444444",
      exerciseId: "33333333-3333-4333-8333-333333333333",
      order: 0,
      targetSets: 1,
    },
  ],
};
const mockFriends = jest.fn();
const mockSocialFriends = jest.fn();
const mockCloud: any = {
  getSnapshot: () => mockCloudState,
  subscribe: (l: () => void) => {
    cloudListeners.add(l);
    return () => cloudListeners.delete(l);
  },
  join: jest.fn(async () => {}),
  cancelJoin: jest.fn(async () => {}),
  cancel: jest.fn(),
  readDraft: jest.fn(() => ({ id: "own-draft", userId: "u" })),
  friends: (cursor?: string) => mockFriends(cursor),
  preview: jest.fn(),
};
const preview = {
  sessionId: "s-kai",
  audience: "friends",
  host: { userId: "kai", displayName: "Kai Anand", avatarUrl: null },
  occupancy: 2,
  partner: false,
  expiresAt: "x",
  workoutName: "Push A",
  startedAt: new Date(Date.now() - 18 * 60_000).toISOString(),
  plan: [{ name: "Bench Press", sets: 4, reps: 8 }],
};
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    storage: mockStorage,
    api: { togetherSocial: { friends: (c?: string) => mockSocialFriends(c) } },
    togetherLobby: mockHasLobby ? mockLobby : undefined,
    togetherCloud: mockHasCloud ? mockCloud : undefined,
  }),
}));
jest.mock("@/ui/hooks/useActiveSession", () => ({
  useActiveSession: () => ({
    userId: mockUser,
    session: mockActive,
    rereadCache: mockReread,
  }),
}));
let mockAllowed = true;
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => ({
    allowed: mockAllowed,
    state: mockAllowed ? "allowed" : "locked",
    onUpgrade: jest.fn(),
    retry: jest.fn(),
  }),
}));
/** False while another screen covers Join, which stays mounted. */
let mockFocused = true;
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: any) =>
    jest
      .requireActual("react")
      .useEffect(() => (mockFocused ? cb() : undefined), [cb, mockFocused]),
  router: {
    back: (...a: any[]) => mockRouter.back(...a),
    replace: (...a: any[]) => mockRouter.replace(...a),
  },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("expo-camera", () => ({
  CameraView: jest.requireActual("react-native").View,
  useCameraPermissions: () => [{ granted: false }, mockRequest],
}));
let mockId = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    `11111111-1111-4111-8111-${String(++mockId).padStart(12, "0")}`,
}));
const mockStart = jest.fn();
const mockReport = jest.fn();
jest.mock("@/diagnostics/together/togetherReport", () => ({
  reportTogetherFailure: (...a: any[]) => mockReport(...a),
}));
jest.mock("@/application/commands/session", () => ({
  startSessionCommand: (...args: any[]) => mockStart(...args),
}));
const page = (data: any[]) => ({ ok: true, value: { data, nextCursor: null } });
const partner = (userId: string, displayName: string) => ({
  id: `r-${userId}`,
  userId: "u",
  friendId: userId,
  initiatedBy: userId,
  status: "accepted",
  createdAt: "2026-07-01",
  updatedAt: "2026-07-01",
  person: { userId, displayName, avatarUrl: null },
});
const discovered = (
  sessionId: string,
  hostUserId: string,
  memberCount = 1,
) => ({
  sessionId,
  hostUserId,
  workoutName: "Lower Body B",
  memberCount,
});
beforeEach(() => {
  jest.clearAllMocks();
  usePendingTogetherJoin.getState().reset();
  useOnePhoneSessionStore.getState().reset();
  mockHasLobby = true;
  mockHasCloud = true;
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation(() => ({ remove: jest.fn() }));
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  mockFocused = true;
  mockUser = "u";
  mockParams = {};
  mockActive = null;
  mockAllowed = true;
  mockId = 0;
  mockSharedPlan = plan;
  mockState = { phase: "idle", members: [], pending: [] };
  mockCloudState = {
    phase: "idle",
    requests: [],
    previous: {},
    pendingCount: 0,
  };
  // `emit`, not `publish`: the screen calls these from effects and handlers,
  // where a second `act` breaks the outer flush.
  mockLobby.browse.mockImplementation(async () => {
    emit({ phase: "browsing", searching: true, discovered: [] });
  });
  mockLobby.selectDiscovered.mockImplementation(async (id: string) => {
    const row = (mockState.discovered ?? []).find(
      (d: any) => d.sessionId === id,
    );
    emit({
      phase: "selected",
      selection: { hostUserId: row.hostUserId, workoutName: row.workoutName },
    });
  });
  mockLobby.selectInvite.mockImplementation(async () => {
    emit({
      phase: "selected",
      selection: { hostUserId: "brad", workoutName: "Lower Body B" },
    });
  });
  mockLobby.cancel.mockImplementation(async () => {
    emit({
      phase: "idle",
      discovered: undefined,
      selection: undefined,
      searching: undefined,
    });
  });
  mockSocialFriends.mockResolvedValue(
    page([partner("brad", "Brad Evans"), partner("tom", "Tom Vance")]),
  );
  mockFriends.mockResolvedValue(page([]));
  mockStart.mockReturnValue({
    ok: true,
    value: {
      id: "new-own",
      userId: "u",
      status: "in_progress",
      startedAt: "2026-10-23T09:00:00Z",
      exercises: [],
    },
  });
});

/** The athlete chooses Nearby: only now may the radio start and the phone ask. */
const findNearby = (r: ReturnType<typeof renderWithTheme>) =>
  fireEvent.press(r.getByText("Find an open lobby nearby"));

it("opening lists partners' Online sessions and touches no radio, so no Nearby permission prompt can appear until it is asked for (PER-249)", async () => {
  mockFriends.mockResolvedValue(
    page([
      {
        sessionId: "s-tom",
        host: { userId: "tom", displayName: "Tom Vance", avatarUrl: null },
        occupancy: 2,
        expiresAt: "x",
        workoutName: "Push A",
      },
    ]),
  );
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByLabelText("Join Tom Vance")).toBeTruthy());
  // The QR comes first; searching is the fallback under it.
  expect(r.getByText("Scan a QR code")).toBeTruthy();
  await act(async () =>
    r
      .getByTestId("together-join-scroll")
      .props.refreshControl.props.onRefresh(),
  );
  expect(mockFriends).toHaveBeenCalledTimes(2);
  for (const call of ["browse", "join", "selectInvite"])
    expect(mockLobby[call]).not.toHaveBeenCalled();
  findNearby(r);
  expect(mockLobby.browse).toHaveBeenCalledTimes(1);
  expect(r.queryByText("Find an open lobby nearby")).toBeNull();
  await settle();
});
it("a scanned Nearby QR goes straight to Join this workout without a search, and Back leaves the radio off", async () => {
  mockRequest.mockResolvedValue({ granted: true });
  const r = renderWithTheme(<TogetherJoinContainer />);
  fireEvent.press(r.getByText("Scan a QR code"));
  await waitFor(() => r.getByTestId("together-join-camera"));
  await act(async () =>
    r.getByTestId("together-join-camera").props.onBarcodeScanned({
      data: "persistencemobile://together/join?connection=local&invitation=signed&transport=nearby",
    }),
  );
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(mockLobby.browse).not.toHaveBeenCalled();
  fireEvent.press(r.getByLabelText("Back"));
  await waitFor(() => expect(r.getByText("Join a session")).toBeTruthy());
  expect(mockLobby.browse).not.toHaveBeenCalled();
});
it.each([
  ["paid-required", /needs a qualifying paid subscription to train together/],
  ["offline-unprepared", /Connect to the internet once to prepare Together/],
  ["expired", /Your offline access has expired/],
  ["device-revoked", /access for this device was revoked/],
  ["service-unavailable", /access is unavailable for this account/],
  ["authentication-required", /Sign in again to prepare Together/],
])(
  "%s is said in its own words after a scan, after a search and after Join (PER-249)",
  async (error, line) => {
    const refuse = async () => {
      publish({ phase: "unavailable", error, searching: undefined });
    };
    mockLobby.selectInvite.mockImplementationOnce(refuse);
    mockParams = { connection: "local", invitation: "signed" };
    const r = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() => expect(r.getByText(line)).toBeTruthy());
    expect(r.queryByText(/Could not connect|Wi-Fi is off/)).toBeNull();
    expect(mockReport).not.toHaveBeenCalled();
    mockLobby.browse.mockImplementationOnce(refuse);
    findNearby(r);
    await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
    expect(r.getByText(line)).toBeTruthy();
    expect(r.queryByText(/Wi-Fi is off/)).toBeNull();
    r.unmount();
    publish({ phase: "idle", error: undefined });
    mockLobby.join.mockImplementationOnce(refuse);
    const again = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() =>
      expect(again.getByText("Join this workout")).toBeTruthy(),
    );
    fireEvent.press(again.getByText("Join and start"));
    await waitFor(() => expect(again.getByText(line)).toBeTruthy());
  },
);
it("searches once Nearby is chosen, lists verified partners, non-partners and full sessions, and stops at 30 s keeping the results", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
  expect(r.getByText(/Searching nearby/)).toBeTruthy();
  publish({
    discovered: [
      discovered("s-brad", "brad", 3),
      discovered("s-kai", "kai"),
      discovered("s-lena", "lena", 4),
    ],
  });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  expect(r.getByText("Lower Body B · 3 of 4")).toBeTruthy();
  expect(r.getByText("Verified partner · Nearby")).toBeTruthy();
  expect(r.getByLabelText("Ask to join Lower Body B")).toBeTruthy();
  expect(r.getByText("Full · 4 of 4")).toBeTruthy();
  // The controller stops the radio; the list stays, with pull-to-refresh offered.
  publish({ searching: false });
  expect(r.getByText("Pull down to refresh")).toBeTruthy();
  expect(r.queryByText(/Searching nearby/)).toBeNull();
  // Pull-to-refresh searches again.
  await act(async () =>
    r
      .getByTestId("together-join-scroll")
      .props.refreshControl.props.onRefresh(),
  );
  expect(mockLobby.browse).toHaveBeenCalledTimes(2);
  // Leaving the screen cancels a search; a selection is kept.
  r.unmount();
  expect(mockLobby.cancel).toHaveBeenCalled();
});
it("only a search the athlete asks for may show Android's permission prompt; one resumed on return may not (PER-249)", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
  mockFocused = false;
  r.rerender(<TogetherJoinContainer />);
  mockFocused = true;
  r.rerender(<TogetherJoinContainer />);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(2));
  await act(async () =>
    r
      .getByTestId("together-join-scroll")
      .props.refreshControl.props.onRefresh(),
  );
  // That search is over, so a typed code gets one of its own.
  publish({ phase: "browsing", searching: false });
  mockCloud.preview.mockResolvedValue({
    ok: false,
    error: { kind: "api", code: "not_found", message: "no" },
  });
  fireEvent.changeText(r.getByLabelText("Session code"), "ZZZ-ZZZ");
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(4));
  expect(mockLobby.browse.mock.calls).toEqual([
    ["person"],
    ["automatic"],
    ["person"],
    ["person"],
  ]);
});
it("says nothing found after a search with no results and can't search when the radio is off", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ searching: false });
  expect(r.getByText("No sessions nearby")).toBeTruthy();
  fireEvent.press(r.getByText("Search again"));
  expect(mockLobby.browse).toHaveBeenCalledTimes(2);
  publish({
    phase: "unavailable",
    error: "nearby_unavailable",
    searching: undefined,
  });
  expect(r.getByText("Can’t search nearby")).toBeTruthy();
  expect(r.getByText(/Wi-Fi is off/)).toBeTruthy();
  fireEvent.press(r.getByText("Open Settings"));
  expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  expect(togetherSearchFailure("expired")).toMatch(
    /offline access has expired/,
  );
  expect(togetherSearchFailure("discovery_failed")).toMatch(/Wi-Fi is off/);
  await settle();
});
it("joins a verified partner's nearby session: consent → connecting → admitted → plan adopted → workout", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad", 3)] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(mockLobby.selectDiscovered).toHaveBeenCalledWith("s-brad");
  expect(r.getByText("Brad’s session")).toBeTruthy();
  expect(r.getByText("3 of 4")).toBeTruthy();
  expect(mockLobby.join).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalledTimes(1));
  publish({ phase: "searching" });
  expect(r.getByText("Connecting to Brad’s phone")).toBeTruthy();
  publish({ phase: "joined" });
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockStart).toHaveBeenCalled();
  expect(mockLobby.workout.promote).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "Push",
      exercises: [expect.objectContaining({ exerciseName: "Squat" })],
    }),
  );
  expect(mockStorage.cacheActiveSession).toHaveBeenCalled();
  expect(mockReread).toHaveBeenCalled();
  // The host sees this plan straight away, before any set is logged (PER-60).
  const promoted = mockLobby.workout.promote.mock.calls[0][0];
  expect(mockLobby.workout.getPlan).toHaveBeenCalledWith("u", promoted.id);
  expect(mockLobby.shared.setOwnPlan).toHaveBeenCalledWith(ownPlan);
  expect(mockLobby.shared.publishOwnActivity).toHaveBeenCalledTimes(1);
});
it.each([
  ["the send fails", "publish"],
  ["the plan is refused", "bind"],
])("%s at admission: the workout still opens", async (_label, failure) => {
  if (failure === "publish")
    mockLobby.shared.publishOwnActivity.mockRejectedValueOnce(
      new Error("network"),
    );
  else
    mockLobby.shared.setOwnPlan.mockImplementationOnce(() => {
      throw new Error("invalid");
    });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad", 3)] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalledTimes(1));
  publish({ phase: "joined" });
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockLobby.shared.setOwnPlan).toHaveBeenCalledTimes(1);
  expect(mockLobby.shared.publishOwnActivity).toHaveBeenCalledTimes(
    failure === "publish" ? 1 : 0,
  );
  expect(r.queryByText(/Could not/)).toBeNull();
});
it("admission before the host's plan arrives keeps connecting, then opens the workout once the plan lands (TestFlight 31 Oct)", async () => {
  // The roster frame admits the guest; the host's plan follows in later frames.
  mockSharedPlan = null;
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad", 3)] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalledTimes(1));
  publish({ phase: "joined" });
  await act(async () => {});
  expect(r.queryByText(/Could not connect/)).toBeNull();
  expect(r.getByText("Connecting to Brad’s phone")).toBeTruthy();
  expect(mockLobby.workout.promote).not.toHaveBeenCalled();
  // The plan lands: the controller republishes its snapshot.
  mockSharedPlan = plan;
  publish({});
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockLobby.workout.promote).toHaveBeenCalledTimes(1);
  expect(r.queryByText(/Could not connect/)).toBeNull();
});
it("an admission that lands after the join attempt failed clears the failure and opens the workout", async () => {
  mockParams = {
    connection: "local",
    invitation: "invite",
    transport: "nearby",
  };
  mockLobby.join.mockRejectedValueOnce(new Error("join-late"));
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() =>
    expect(
      r.getByText(/Could not connect\. Your own workout is safe/),
    ).toBeTruthy(),
  );
  // The host taps "Let in" late: the lobby reaches joined after the failure.
  publish({ phase: "joined" });
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockLobby.workout.promote).toHaveBeenCalledTimes(1);
  expect(r.queryByText(/Could not connect/)).toBeNull();
});
it("a failed adoption is retried when the lobby is joined again, not left on Joining (inspector lead)", async () => {
  mockParams = {
    connection: "local",
    invitation: "invite",
    transport: "nearby",
  };
  mockLobby.workout.promote.mockRejectedValueOnce(new Error("blip"));
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalledTimes(1));
  publish({ phase: "joined" });
  await waitFor(() =>
    expect(mockLobby.workout.promote).toHaveBeenCalledTimes(1),
  );
  // The radio blips and comes back: adoption runs again and opens.
  publish({ phase: "reconnecting" });
  await act(async () => {});
  publish({ phase: "joined" });
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockLobby.workout.promote).toHaveBeenCalledTimes(2);
});
it("an admission while another action holds the lock is adopted once the lock frees", async () => {
  let release!: () => void;
  mockLobby.join.mockImplementationOnce(
    () => new Promise<void>((resolve) => (release = resolve)),
  );
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad", 3)] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalledTimes(1));
  // Admitted while the join action is still running.
  publish({ phase: "joined" });
  await act(async () => {});
  expect(mockLobby.workout.promote).not.toHaveBeenCalled();
  await act(async () => release());
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockLobby.workout.promote).toHaveBeenCalledTimes(1);
});
it("scanning the QR of a session you left says you left, and the list is not a radio failure (TestFlight 31 Oct)", async () => {
  mockParams = { connection: "local", invitation: "invite" };
  mockLobby.selectInvite.mockImplementationOnce(async () => {
    publish({ phase: "unavailable", error: "session-left" });
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() =>
    expect(
      r.getByText(
        "You left this session, so you can’t rejoin it. Keep training on your own, or ask the host to start a new session.",
      ),
    ).toBeTruthy(),
  );
  expect(r.queryByText(/Could not connect/)).toBeNull();
  expect(r.queryByText("Can’t search nearby")).toBeNull();
  expect(r.queryByText("Join this workout")).toBeNull();
});
it("a join that ends on the generic line sends its real code to Sentry; specific copy and success do not", async () => {
  mockParams = {
    connection: "local",
    invitation: "invite",
    transport: "nearby",
  };
  mockLobby.join.mockRejectedValueOnce(new Error("plan-unavailable"));
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  publish({ transport: "lan" });
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(r.getByText(/Could not connect\./)).toBeTruthy());
  expect(mockReport).toHaveBeenCalledTimes(1);
  expect(mockReport).toHaveBeenCalledWith({
    mode: "lan",
    stage: "join",
    code: "plan-unavailable",
    copy: "fallback",
  });
  // A failure with its own copy is not a mystery and is not sent.
  mockLobby.join.mockRejectedValueOnce(new Error("workout-already-sharing"));
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() =>
    expect(r.getByText(/You already have a live session/)).toBeTruthy(),
  );
  expect(mockReport).toHaveBeenCalledTimes(1);
  // Admitted: the workout opens and nothing more is reported.
  publish({ phase: "joined" });
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockReport).toHaveBeenCalledTimes(1);
});
it("a non-partner asks to join and waits for the host; cancel returns to the list", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-kai", "kai")] });
  await waitFor(() =>
    expect(r.getByLabelText("Ask to join Lower Body B")).toBeTruthy(),
  );
  fireEvent.press(r.getByLabelText("Ask to join Lower Body B"));
  await waitFor(() =>
    expect(r.getByText("Ask the host and start")).toBeTruthy(),
  );
  fireEvent.press(r.getByText("Ask the host and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalled());
  publish({ phase: "pending-approval" });
  expect(r.getByText("Waiting for the host to let you in")).toBeTruthy();
  fireEvent.press(r.getByText("Cancel"));
  await waitFor(() => expect(mockLobby.cancel).toHaveBeenCalled());
  await waitFor(() => expect(r.getByText("Join a session")).toBeTruthy());
  expect(mockLobby.browse).toHaveBeenCalledTimes(2);
});
it("a refused or full join comes back to the list with the reason", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad")] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  await waitFor(() => expect(r.getByText("Join and start")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalled());
  publish({ phase: "full", error: "full" });
  await waitFor(() => expect(r.getByText("Join a session")).toBeTruthy());
  expect(r.getByText(/This lobby is full|Could not connect/)).toBeTruthy();
});
it("a cold-start link lands on Join this workout, clears the stash, and never joins by itself", async () => {
  usePendingTogetherJoin
    .getState()
    .setPending({ connection: "local", invitation: "signed" });
  mockParams = {
    connection: "local",
    invitation: "signed",
    transport: "nearby",
  };
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(usePendingTogetherJoin.getState().pending).toBeNull();
  expect(mockLobby.selectTransport).toHaveBeenCalledWith("nearby");
  expect(mockLobby.selectInvite).toHaveBeenCalledWith("signed");
  expect(mockLobby.browse).not.toHaveBeenCalled();
  expect(mockLobby.join).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(r.getByText(/Opened from Brad’s QR/)).toBeTruthy(),
  );
  fireEvent.press(r.getByLabelText("Back"));
  await waitFor(() => expect(mockLobby.cancel).toHaveBeenCalled());
  expect(mockLobby.browse).not.toHaveBeenCalled();
});
it("a pasted online link and a scanned QR select without a mode choice; camera denial keeps paste", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  expect(r.queryByText("Nearby")).toBeNull();
  expect(r.queryByText("Online")).toBeNull();
  mockRequest.mockResolvedValueOnce({ granted: false });
  fireEvent.press(r.getByText("Scan a QR code"));
  await waitFor(() =>
    expect(r.getByText(/Camera permission is needed/)).toBeTruthy(),
  );
  fireEvent.changeText(
    r.getByLabelText("Session code"),
    "persistencemobile://together/join?connection=online&invitation=tok",
  );
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(r.getByTestId("together-join-consent")).toBeTruthy();
  expect(mockLobby.selectInvite).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Ask the host and start"));
  await waitFor(() =>
    expect(mockCloud.join).toHaveBeenCalledWith(
      { inviteToken: "tok" },
      undefined,
    ),
  );
  publishCloud({ phase: "pending-approval" });
  expect(r.getByText("Waiting for the host to let you in")).toBeTruthy();
  publishCloud({ phase: "active", snapshot: { sessionId: "c" } });
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session"),
  );
  expect(mockStorage.cacheActiveSession).toHaveBeenCalledWith("u", {
    id: "own-draft",
    userId: "u",
  });
});
it("cancelling a pending Online join withdraws the request even while the nearby search runs (inspector lead)", async () => {
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  // The join screen's own search leaves the lobby browsing behind the Online target.
  publish({ phase: "browsing", discovered: [] });
  fireEvent.changeText(
    r.getByLabelText("Session code"),
    "persistencemobile://together/join?connection=online&invitation=tok",
  );
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  fireEvent.press(r.getByText("Ask the host and start"));
  await waitFor(() => expect(mockCloud.join).toHaveBeenCalled());
  publishCloud({ phase: "pending-approval" });
  expect(r.getByText("Waiting for the host to let you in")).toBeTruthy();
  fireEvent.press(r.getByText("Cancel"));
  await waitFor(() => expect(mockCloud.cancelJoin).toHaveBeenCalledTimes(1));
  expect(mockLobby.cancel).not.toHaveBeenCalled();
  expect(mockCloud.cancel).not.toHaveBeenCalled();
  await waitFor(() => expect(r.getByText("Join a session")).toBeTruthy());
});
it("scans a QR once and selects it; a malformed scan reports without creating a workout", async () => {
  mockRequest.mockResolvedValue({ granted: true });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  fireEvent.press(r.getByText("Scan a QR code"));
  const camera = await r.findByTestId("together-join-camera");
  act(() => {
    camera.props.onBarcodeScanned({ data: "not a link ://" });
    camera.props.onBarcodeScanned({ data: "duplicate" });
  });
  await waitFor(() => expect(r.getByText(/Could not connect/)).toBeTruthy());
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockLobby.selectInvite).not.toHaveBeenCalled();
});
it("joins a partner's Online session from the hub and from the list", async () => {
  mockFriends.mockResolvedValue(
    page([
      {
        sessionId: "s-tom",
        host: { userId: "tom", displayName: "Tom Vance", avatarUrl: null },
        occupancy: 2,
        expiresAt: "x",
        workoutName: "Push A",
        startedAt: "2026-10-23T11:30:00Z",
        plan: [{ name: "Bench Press", sets: 4, reps: 8 }],
      },
    ]),
  );
  mockParams = { session: "s-tom", connection: "online" };
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(r.getByText("Tom’s session")).toBeTruthy();
  expect(r.getByText(/^2 of 4 · started/)).toBeTruthy();
  expect(r.getByText("Push A")).toBeTruthy();
  expect(r.getByText("4 × 8")).toBeTruthy();
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() =>
    expect(mockCloud.join).toHaveBeenCalledWith(
      { sessionId: "s-tom" },
      undefined,
    ),
  );
  fireEvent.press(r.getByText("Cancel"));
  await waitFor(() => expect(mockCloud.cancel).toHaveBeenCalled());
  await waitFor(() => expect(r.getByText("Join a session")).toBeTruthy());
  await waitFor(() =>
    expect(r.getByText("Online · internet required")).toBeTruthy(),
  );
  fireEvent.press(r.getByLabelText("Join Tom Vance"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
});
it("an unknown hub session reports instead of joining", async () => {
  mockParams = { session: "gone", connection: "online" };
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() =>
    expect(r.getByText(/no longer available to join/)).toBeTruthy(),
  );
  expect(mockCloud.join).not.toHaveBeenCalled();
});
it("preserves an existing live workout and gates unpaid access", async () => {
  mockActive = { together: { sessionId: "s" } };
  const r = renderWithTheme(<TogetherJoinContainer />);
  await act(async () => {});
  expect(r.getByText(/You already have a live session/)).toBeTruthy();
  expect(mockLobby.browse).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Back to my workout"));
  expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session");
  mockActive = null;
  mockAllowed = false;
  r.rerender(<TogetherJoinContainer />);
  expect(r.getByText(/qualifying paid subscription/)).toBeTruthy();
  fireEvent.press(r.getByText("Back"));
  expect(mockRouter.back).toHaveBeenCalled();
});
it("keeps logged sets and appends the plan when a solo workout is open", async () => {
  mockActive = {
    id: "own",
    userId: "u",
    name: "Mine",
    status: "in_progress",
    startedAt: "2026-10-23T09:00:00Z",
    exercises: [
      { id: "slot", exerciseId: "x", sortOrder: 0, sets: [{ id: "set" }] },
    ],
  };
  mockStorage.getActiveSession.mockReturnValue(mockActive);
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad")] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  await waitFor(() => expect(r.getByText("Join and start")).toBeTruthy());
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockLobby.join).toHaveBeenCalled());
  publish({ phase: "joined" });
  await waitFor(() => expect(mockLobby.workout.promote).toHaveBeenCalled());
  expect(mockStart).not.toHaveBeenCalled();
  const promoted = mockLobby.workout.promote.mock.calls[0][0];
  expect(promoted.name).toBe("Mine");
  expect(promoted.exercises).toHaveLength(2);
  expect(promoted.exercises[0].sets).toHaveLength(1);
});
it("works without native discovery: no search, code and Online rows only", async () => {
  mockHasLobby = false;
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() =>
    expect(r.getByText(/Nearby search is not available/)).toBeTruthy(),
  );
  expect(mockSocialFriends).toHaveBeenCalled();
});
it("ignores a late selection after the account changes", async () => {
  let resolve!: () => void;
  mockLobby.selectDiscovered.mockReturnValue(
    new Promise<void>((r) => (resolve = r)),
  );
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ discovered: [discovered("s-brad", "brad")] });
  await waitFor(() => expect(r.getByText("Brad Evans")).toBeTruthy());
  fireEvent.press(r.getByLabelText("Join Brad Evans"));
  mockUser = "other";
  r.rerender(<TogetherJoinContainer />);
  await act(async () => resolve());
  expect(r.queryByText("Join this workout")).toBeNull();
});

it("a typed code that a nearby host advertised selects it without the internet (PER-60)", async () => {
  mockLobby.selectCode.mockImplementation(async () => {
    publish({
      phase: "selected",
      selection: {
        hostUserId: "h",
        workoutName: "Push A",
        startedAt: Date.now() - 60_000,
        plan: [{ name: "Squat", sets: 3, reps: 5 }],
      },
    });
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({
    discovered: [
      {
        sessionId: "d1",
        hostUserId: "h",
        workoutName: "Push A",
        memberCount: 1,
        code: "4KQ928",
      },
    ],
  });
  fireEvent.changeText(r.getByLabelText("Session code"), "4kq-928");
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(mockLobby.selectCode).toHaveBeenCalledWith("4KQ928");
  expect(mockCloud.preview).not.toHaveBeenCalled();
  expect(r.getByText("Push A")).toBeTruthy();
  expect(r.getByText("The plan")).toBeTruthy();
  expect(r.getByText("3 × 5")).toBeTruthy();
  expect(r.getByText(/started 1 minute ago/)).toBeTruthy();
});
it("a typed code nobody nearby answers to is previewed Online, then joins with the code (PER-60)", async () => {
  mockCloud.preview.mockResolvedValue({ ok: true, value: preview });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  fireEvent.changeText(r.getByLabelText("Session code"), "4KQ-928");
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(mockLobby.selectCode).not.toHaveBeenCalled();
  expect(mockCloud.preview).toHaveBeenCalledWith({ code: "4KQ928" });
  expect(r.getByText("Kai’s session")).toBeTruthy();
  expect(r.getByText("Push A")).toBeTruthy();
  expect(r.getByText("2 of 4 · started 18 minutes ago")).toBeTruthy();
  expect(r.getByText("4 × 8")).toBeTruthy();
  expect(r.getByTestId("together-join-consent")).toBeTruthy();
  fireEvent.press(r.getByText("Ask Kai and start"));
  await waitFor(() => expect(mockCloud.join).toHaveBeenCalled());
  expect(mockCloud.join.mock.calls[0][0]).toEqual({ code: "4KQ928" });
});
it("a code the backend cannot find, or cannot be checked offline, says so (PER-60)", async () => {
  mockCloud.preview.mockResolvedValueOnce({
    ok: false,
    error: { kind: "api", code: "not_found", message: "no" },
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  fireEvent.changeText(r.getByLabelText("Session code"), "ZZZ-ZZZ");
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(mockCloud.preview).toHaveBeenCalled());
  // Not found is only said once the nearby search has ended without it.
  expect(r.queryByText(/Couldn’t find that code/)).toBeNull();
  publish({ searching: false });
  await waitFor(() =>
    expect(r.getByText(/Couldn’t find that code/)).toBeTruthy(),
  );
  mockCloud.preview.mockResolvedValueOnce({
    ok: false,
    error: { kind: "api", code: "network", message: "offline" },
  });
  fireEvent.press(r.getByText("Continue"));
  // That search is over, so this code gets one of its own.
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(2));
  publish({ searching: false });
  await waitFor(() =>
    expect(r.getByText(/No internet to check that code/)).toBeTruthy(),
  );
  expect(r.queryByText("Join this workout")).toBeNull();
});
it("a mistyped code says not found within the short wait, not after the whole search (inspector lead)", async () => {
  mockCloud.preview.mockResolvedValueOnce({
    ok: false,
    error: { kind: "api", code: "not_found", message: "no" },
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  jest.useFakeTimers();
  try {
    fireEvent.changeText(r.getByLabelText("Session code"), "ZZZ-ZZZ");
    fireEvent.press(r.getByText("Continue"));
    await act(async () => {});
    // The search is still running and never finds it.
    expect(r.queryByText(/Couldn’t find that code/)).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(NEARBY_CODE_WAIT_MS);
    });
    expect(r.getByText(/Couldn’t find that code/)).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});
it("a Nearby code typed before the search has verified its host is not reported as not found (TestFlight 31 Oct)", async () => {
  // A Nearby code is unknown to the server, so the Online preview misses it.
  // The search verifies the host a moment later; the old flow had already
  // said "Couldn’t find that code" while the row for that host appeared.
  mockCloud.preview.mockResolvedValue({
    ok: false,
    error: { kind: "api", code: "not_found", message: "no" },
  });
  mockLobby.selectCode.mockImplementation(async () => {
    publish({
      phase: "selected",
      selection: { hostUserId: "brad", workoutName: "Lower Body B" },
    });
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  fireEvent.changeText(r.getByLabelText("Session code"), "4KQ-928");
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() =>
    expect(mockCloud.preview).toHaveBeenCalledWith({ code: "4KQ928" }),
  );
  await act(async () => {});
  expect(r.queryByText(/Couldn’t find that code/)).toBeNull();
  publish({
    discovered: [{ ...discovered("d1", "brad"), code: "4KQ928" }],
  });
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(mockLobby.selectCode).toHaveBeenCalledWith("4KQ928");
  expect(r.queryByText(/Couldn’t find that code/)).toBeNull();
});
describe("a typed code nobody asked to search for (Inspector, #701)", () => {
  const miss = (code: "not_found" | "network" | "timeout") =>
    mockCloud.preview.mockResolvedValue({
      ok: false,
      error: { kind: "api", code, message: "no" },
    });
  const type = (r: ReturnType<typeof renderWithTheme>, code = "4KQ-928") => {
    fireEvent.changeText(r.getByLabelText("Session code"), code);
    fireEvent.press(r.getByText("Continue"));
  };
  const host = { ...discovered("d1", "brad"), code: "4KQ928" };
  const notFound = /Couldn’t find that code/,
    offline = /No internet to check that code/;
  beforeEach(() => {
    mockLobby.selectCode.mockImplementation(async () =>
      publish({
        phase: "selected",
        selection: { hostUserId: "brad", workoutName: "Lower Body B" },
      }),
    );
  });
  it.each(["network", "not_found"] as const)(
    "searches nearby once the preview misses (%s), and opens the host it finds",
    async (code) => {
      let answer!: (value: unknown) => void;
      mockCloud.preview.mockReturnValue(new Promise((r) => (answer = r)));
      const r = renderWithTheme(<TogetherJoinContainer />);
      type(r);
      await waitFor(() => expect(mockCloud.preview).toHaveBeenCalled());
      expect(mockLobby.browse).not.toHaveBeenCalled();
      await act(async () =>
        answer({ ok: false, error: { kind: "api", code, message: "no" } }),
      );
      expect(mockLobby.browse).toHaveBeenCalledTimes(1);
      expect(r.getByText(/Searching nearby/)).toBeTruthy();
      expect(r.queryByText(notFound)).toBeNull();
      expect(r.queryByText(offline)).toBeNull();
      publish({ discovered: [host] });
      await waitFor(() =>
        expect(r.getByText("Join this workout")).toBeTruthy(),
      );
      expect(mockLobby.selectCode).toHaveBeenCalledWith("4KQ928");
    },
  );
  it("an Online code never starts the radio", async () => {
    mockCloud.preview.mockResolvedValue({ ok: true, value: preview });
    const r = renderWithTheme(<TogetherJoinContainer />);
    type(r);
    await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
    expect(mockLobby.browse).not.toHaveBeenCalled();
  });
  it.each([
    ["network", offline],
    ["timeout", offline],
    ["not_found", notFound],
  ] as const)(
    "says so only when the search ends without it (%s)",
    async (code, copy) => {
      miss(code);
      const r = renderWithTheme(<TogetherJoinContainer />);
      jest.useFakeTimers();
      try {
        type(r);
        await act(async () => {});
        await act(async () => {
          jest.advanceTimersByTime(29_000);
        });
        expect(r.queryByText(copy)).toBeNull();
        // The screen stays usable meanwhile: a scan or another code still works.
        expect(
          r.getByRole("button", { name: "Continue" }).props.accessibilityState
            ?.disabled,
        ).not.toBe(true);
        publish({ searching: false });
        await act(async () => {});
        expect(r.getByText(copy)).toBeTruthy();
      } finally {
        jest.useRealTimers();
      }
    },
  );
  it.each(["idle", "unavailable", "browsing"])(
    "starts a search of its own from %s when none is running",
    async (phase) => {
      miss("network");
      const r = renderWithTheme(<TogetherJoinContainer />);
      publish({ phase, searching: false, error: "discovery_failed" });
      type(r);
      await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
    },
  );
  it("uses the search already running, or still starting, instead of a second", async () => {
    miss("network");
    let begun!: () => void;
    mockLobby.browse.mockImplementation(async () => {
      publish({ phase: "preparing" });
      await new Promise<void>((r) => (begun = r));
      publish({ phase: "browsing", searching: true, discovered: [] });
    });
    const r = renderWithTheme(<TogetherJoinContainer />);
    findNearby(r);
    type(r);
    await act(async () => {});
    await act(async () => begun());
    type(r);
    await act(async () => {});
    expect(mockLobby.browse).toHaveBeenCalledTimes(1);
    publish({ discovered: [host] });
    await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  });
  it.each([
    ["permission_denied", /Wi-Fi is off/],
    ["nearby_unavailable", /Wi-Fi is off/],
    ["paid-required", /qualifying paid subscription/],
  ])(
    "a search that cannot start (%s) gives its own reason, not a code miss",
    async (error, copy) => {
      miss("not_found");
      mockLobby.browse.mockImplementation(async () =>
        emit({ phase: "unavailable", error }),
      );
      const r = renderWithTheme(<TogetherJoinContainer />);
      type(r);
      await waitFor(() => expect(r.getByText(copy)).toBeTruthy());
      expect(r.getByText("Can’t search nearby")).toBeTruthy();
      expect(r.queryByText(notFound)).toBeNull();
    },
  );
  it("a running search that fails gives its own reason too", async () => {
    miss("not_found");
    const r = renderWithTheme(<TogetherJoinContainer />);
    findNearby(r);
    type(r);
    await act(async () => {});
    publish({
      phase: "unavailable",
      error: "nearby_unavailable",
      searching: undefined,
    });
    await act(async () => {});
    expect(r.getByText(/Wi-Fi is off/)).toBeTruthy();
    expect(r.queryByText(notFound)).toBeNull();
  });
  it.each(["leaving the screen", "changing account"])(
    "%s stops the radio and says nothing",
    async (how) => {
      miss("not_found");
      const r = renderWithTheme(<TogetherJoinContainer />);
      type(r);
      await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
      if (how === "leaving the screen") mockFocused = false;
      else mockUser = "other";
      r.rerender(<TogetherJoinContainer />);
      await act(async () => {});
      expect(mockLobby.cancel).toHaveBeenCalledTimes(1);
      expect(mockLobby.browse).toHaveBeenCalledTimes(1);
      expect(r.queryByText(notFound)).toBeNull();
    },
  );
  it("leaving while the search is still starting stops it", async () => {
    miss("network");
    mockLobby.browse.mockImplementation(() => {
      publish({ phase: "preparing" });
      return new Promise<void>(() => {});
    });
    const r = renderWithTheme(<TogetherJoinContainer />);
    type(r);
    await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
    r.unmount();
    expect(mockLobby.cancel).toHaveBeenCalledTimes(1);
  });
  it("leaving while the code is checked never starts the radio", async () => {
    let answer!: (value: unknown) => void;
    mockCloud.preview.mockReturnValue(new Promise((r) => (answer = r)));
    const r = renderWithTheme(<TogetherJoinContainer />);
    type(r);
    await waitFor(() => expect(mockCloud.preview).toHaveBeenCalled());
    mockFocused = false;
    r.rerender(<TogetherJoinContainer />);
    await act(async () =>
      answer({
        ok: false,
        error: { kind: "api", code: "network", message: "no" },
      }),
    );
    expect(mockLobby.browse).not.toHaveBeenCalled();
  });
  it("Android's permission prompt does not drop the code (PER-249)", async () => {
    let lifecycle!: (state: AppStateStatus) => void;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, cb) => {
      lifecycle = cb;
      return { remove: jest.fn() };
    });
    miss("network");
    let granted!: () => void;
    mockLobby.browse.mockImplementation(async () => {
      await new Promise<void>((r) => (granted = r));
      publish({ phase: "browsing", searching: true, discovered: [host] });
    });
    const r = renderWithTheme(<TogetherJoinContainer />);
    type(r);
    await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
    const release = holdBackground();
    act(() => lifecycle("background"));
    act(() => lifecycle("active"));
    release();
    await act(async () => granted());
    await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  });
  describe("a server that is slow to answer", () => {
    let answers: { resolve(v: unknown): void; reject(e: Error): void }[];
    const found = { ok: true, value: preview },
      unknown = {
        ok: false,
        error: { kind: "api", code: "not_found", message: "no" },
      };
    const pass = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms);
      });
    const state = AppState.currentState;
    beforeEach(() => {
      jest.useFakeTimers();
      AppState.currentState = "active";
      answers = [];
      mockCloud.preview.mockImplementation(
        () =>
          new Promise((resolve, reject) => answers.push({ resolve, reject })),
      );
    });
    afterEach(() => {
      jest.useRealTimers();
      AppState.currentState = state;
    });
    const ask = async () => {
      const r = renderWithTheme(<TogetherJoinContainer />);
      type(r);
      await act(async () => {});
      await pass(CODE_PREVIEW_WAIT_MS - 1);
      expect(mockLobby.browse).not.toHaveBeenCalled();
      return r;
    };
    it("within the cap, an Online code opens without the radio", async () => {
      const r = await ask();
      await act(async () => answers[0]!.resolve(found));
      expect(r.getByText("Kai’s session")).toBeTruthy();
      await pass(CODE_PREVIEW_WAIT_MS);
      expect(mockLobby.browse).not.toHaveBeenCalled();
    });
    it("past the cap Nearby searches, and its host wins over a later answer", async () => {
      const r = await ask();
      await pass(1);
      expect(mockLobby.browse).toHaveBeenCalledTimes(1);
      publish({ discovered: [host] });
      await waitFor(() =>
        expect(r.getByText("Join this workout")).toBeTruthy(),
      );
      expect(mockLobby.selectCode).toHaveBeenCalledWith("4KQ928");
      await act(async () => answers[0]!.resolve(found));
      expect(r.queryByText("Kai’s session")).toBeNull();
      expect(r.getByText("Join this workout")).toBeTruthy();
    });
    it("a late Online answer opens it, ends its search, and a later host changes nothing", async () => {
      const r = await ask();
      await pass(1);
      await act(async () => answers[0]!.resolve(found));
      expect(r.getByText("Kai’s session")).toBeTruthy();
      expect(mockLobby.cancel).toHaveBeenCalledTimes(1);
      publish({ phase: "browsing", searching: true, discovered: [host] });
      await act(async () => {});
      expect(mockLobby.selectCode).not.toHaveBeenCalled();
      expect(r.getByText("Kai’s session")).toBeTruthy();
    });
    it("a search the athlete started is left running by a late Online answer", async () => {
      const r = renderWithTheme(<TogetherJoinContainer />);
      findNearby(r);
      type(r);
      await act(async () => {});
      await pass(CODE_PREVIEW_WAIT_MS);
      await act(async () => answers[0]!.resolve(found));
      expect(r.getByText("Kai’s session")).toBeTruthy();
      expect(mockLobby.browse).toHaveBeenCalledTimes(1);
      expect(mockLobby.cancel).not.toHaveBeenCalled();
    });
    it("a late miss is what the end of the search reports", async () => {
      const r = await ask();
      await pass(1);
      await act(async () => answers[0]!.resolve(unknown));
      expect(r.queryByText(notFound)).toBeNull();
      publish({ searching: false });
      await act(async () => {});
      expect(r.getByText(notFound)).toBeTruthy();
    });
    it("a search that ends first still waits for the server", async () => {
      const r = await ask();
      await pass(1);
      publish({ searching: false });
      await act(async () => {});
      expect(r.queryByText(offline)).toBeNull();
      await act(async () => answers[0]!.resolve(found));
      expect(r.getByText("Kai’s session")).toBeTruthy();
    });
    it("asks again when a prompt made the Online side drop the question", async () => {
      const r = await ask();
      await pass(1);
      await act(async () => answers[0]!.reject(new Error("cloud-cancelled")));
      expect(answers).toHaveLength(2);
      await act(async () => answers[1]!.resolve(found));
      expect(r.getByText("Kai’s session")).toBeTruthy();
    });
    it("asks again only once the app is back in front, and gives up after three", async () => {
      let back!: (state: AppStateStatus) => void;
      const r = await ask();
      await pass(1);
      jest.spyOn(AppState, "addEventListener").mockImplementation((_, cb) => {
        back = cb;
        return { remove: jest.fn() };
      });
      AppState.currentState = "inactive";
      await act(async () => answers[0]!.reject(new Error("cloud-cancelled")));
      await act(async () => back("inactive"));
      expect(answers).toHaveLength(1);
      AppState.currentState = "active";
      await act(async () => back("active"));
      expect(answers).toHaveLength(2);
      await act(async () => answers[1]!.reject(new Error("cloud-cancelled")));
      await act(async () => answers[2]!.reject(new Error("cloud-cancelled")));
      expect(answers).toHaveLength(3);
      publish({ searching: false });
      await act(async () => {});
      expect(r.getByText(offline)).toBeTruthy();
    });
    it("leaving the screen ends both", async () => {
      const r = await ask();
      await pass(1);
      mockFocused = false;
      r.rerender(<TogetherJoinContainer />);
      expect(mockLobby.cancel).toHaveBeenCalledTimes(1);
      await act(async () => answers[0]!.resolve(found));
      expect(r.queryByText("Kai’s session")).toBeNull();
    });
  });
  it("editing the code drops the wait: its host is listed, not opened", async () => {
    miss("network");
    const r = renderWithTheme(<TogetherJoinContainer />);
    type(r);
    await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(1));
    fireEvent.changeText(r.getByLabelText("Session code"), "4KQ-92");
    publish({ discovered: [host] });
    await act(async () => {});
    expect(mockLobby.selectCode).not.toHaveBeenCalled();
    expect(r.getByText("Brad Evans")).toBeTruthy();
  });
});
it("a row picked after a code miss opens its card without the miss (TestFlight 31 Oct)", async () => {
  mockCloud.preview.mockResolvedValue({
    ok: false,
    error: { kind: "api", code: "not_found", message: "no" },
  });
  mockFriends.mockResolvedValue(
    page([
      {
        sessionId: "s-tom",
        host: { userId: "tom", displayName: "Tom Vance", avatarUrl: null },
        occupancy: 2,
        expiresAt: "x",
        workoutName: "Push A",
      },
    ]),
  );
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({ searching: false });
  fireEvent.changeText(r.getByLabelText("Session code"), "ZZZ-ZZZ");
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalledTimes(2));
  publish({ searching: false });
  await waitFor(() =>
    expect(r.getByText(/Couldn’t find that code/)).toBeTruthy(),
  );
  fireEvent.press(r.getByLabelText("Join Tom Vance"));
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(r.queryByText(/Couldn’t find that code/)).toBeNull();
});
it("a pasted Online link fills the consent card in from the preview (PER-60)", async () => {
  mockCloud.preview.mockResolvedValue({
    ok: true,
    value: { ...preview, partner: true },
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  fireEvent.changeText(
    r.getByLabelText("Session code"),
    "persistencemobile://together/join?connection=online&invitation=tok",
  );
  fireEvent.press(r.getByText("Continue"));
  await waitFor(() => expect(r.getByText("Kai’s session")).toBeTruthy());
  expect(mockCloud.preview).toHaveBeenCalledWith({ inviteToken: "tok" });
  expect(r.getByText("Push A")).toBeTruthy();
  expect(r.getByText("Bench Press")).toBeTruthy();
  // A partner joins straight in.
  fireEvent.press(r.getByText("Join and start"));
  await waitFor(() => expect(mockCloud.join).toHaveBeenCalled());
  expect(mockCloud.join.mock.calls[0][0]).toEqual({ inviteToken: "tok" });
});

it("a gated user arriving from a cold-start QR is not sent back to the join screen forever (inspector lead 4)", async () => {
  mockAllowed = false;
  usePendingTogetherJoin
    .getState()
    .setPending({ connection: "local", invitation: "signed" });
  mockParams = { connection: "local", invitation: "signed" };
  const r = renderWithTheme(<TogetherJoinContainer />);
  expect(r.getByText(/qualifying paid subscription/)).toBeTruthy();
  await waitFor(() =>
    expect(usePendingTogetherJoin.getState().pending).toBeNull(),
  );
  expect(mockLobby.selectInvite).not.toHaveBeenCalled();
});
it("a row that expired before it was picked says so and offers Search again, not Wi-Fi (inspector lead 5)", async () => {
  mockLobby.selectDiscovered.mockImplementationOnce(async () => {
    publish({
      phase: "unavailable",
      error: "discovery-expired",
      discovered: [],
    });
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  findNearby(r);
  await waitFor(() => expect(mockLobby.browse).toHaveBeenCalled());
  publish({
    discovered: [
      {
        sessionId: "d1",
        hostUserId: "h",
        workoutName: "Push A",
        memberCount: 1,
      },
    ],
  });
  fireEvent.press(r.getByLabelText("Ask to join Push A"));
  await waitFor(() => expect(r.getByText(/no longer nearby/)).toBeTruthy());
  expect(r.queryByText(/Wi-Fi is off/)).toBeNull();
  expect(r.getByText("Search again")).toBeTruthy();
  expect(togetherSearchFailure("discovery-expired")).not.toMatch(/Wi-Fi/);
});

describe("Nearby off: Join is codes, QR, invite links and partners' Online sessions", () => {
  const tomSession = {
    sessionId: "s-tom",
    host: { userId: "tom", displayName: "Tom Vance", avatarUrl: null },
    occupancy: 2,
    expiresAt: "x",
    workoutName: "Push A",
    startedAt: "2026-10-23T11:30:00Z",
    plan: [{ name: "Bench Press", sets: 4, reps: 8 }],
  };
  beforeEach(() => {
    mockNearby.enabled = false;
  });
  it("opening never starts a nearby search; partners' Online sessions are listed and refresh on pull", async () => {
    mockFriends.mockResolvedValue(page([tomSession]));
    const r = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() =>
      expect(r.getByLabelText("Join Tom Vance")).toBeTruthy(),
    );
    expect(mockLobby.browse).not.toHaveBeenCalled();
    expect(r.queryByText(/[Nn]earby/)).toBeNull();
    mockFriends.mockResolvedValue(page([]));
    await act(async () =>
      r
        .getByTestId("together-join-scroll")
        .props.refreshControl.props.onRefresh(),
    );
    await waitFor(() =>
      expect(r.getByText("No partners training right now")).toBeTruthy(),
    );
    expect(
      r.getByTestId("together-join-scroll").props.refreshControl.props
        .refreshing,
    ).toBe(false);
    expect(mockLobby.browse).not.toHaveBeenCalled();
  });
  it("a typed code is checked Online straight away and joins with the code", async () => {
    mockCloud.preview.mockResolvedValue({ ok: true, value: preview });
    const r = renderWithTheme(<TogetherJoinContainer />);
    fireEvent.changeText(r.getByLabelText("Session code"), "4KQ-928");
    fireEvent.press(r.getByText("Continue"));
    await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
    expect(mockLobby.selectCode).not.toHaveBeenCalled();
    expect(mockCloud.preview).toHaveBeenCalledWith({ code: "4KQ928" });
    fireEvent.press(r.getByText("Ask Kai and start"));
    await waitFor(() => expect(mockCloud.join).toHaveBeenCalled());
    expect(mockCloud.join.mock.calls[0][0]).toEqual({ code: "4KQ928" });
  });
  it("an unknown or unreachable code says so at once, with no Nearby advice", async () => {
    mockCloud.preview.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "not_found", message: "no" },
    });
    const r = renderWithTheme(<TogetherJoinContainer />);
    fireEvent.changeText(r.getByLabelText("Session code"), "ZZZ-ZZZ");
    fireEvent.press(r.getByText("Continue"));
    await waitFor(() =>
      expect(
        r.getByText(
          "Couldn’t find that code. Check it with the host, or scan their QR.",
        ),
      ).toBeTruthy(),
    );
    mockCloud.preview.mockResolvedValueOnce({
      ok: false,
      error: { kind: "api", code: "network", message: "offline" },
    });
    fireEvent.press(r.getByText("Continue"));
    await waitFor(() =>
      expect(r.getByText(/No internet to check that code/)).toBeTruthy(),
    );
    expect(r.queryByText(/[Nn]earby/)).toBeNull();
    // Text that is neither a code nor a link is not a session either.
    fireEvent.changeText(r.getByLabelText("Session code"), "hello there");
    fireEvent.press(r.getByText("Continue"));
    await waitFor(() =>
      expect(r.getByText(/Couldn’t find that code/)).toBeTruthy(),
    );
    expect(mockLobby.selectInvite).not.toHaveBeenCalled();
    expect(mockLobby.selectCode).not.toHaveBeenCalled();
  });
  it("an Online invite link (cold start) still opens Join this workout and joins", async () => {
    mockParams = { connection: "online", invitation: "tok" };
    mockCloud.preview.mockResolvedValue({ ok: true, value: preview });
    const r = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
    expect(mockCloud.preview).toHaveBeenCalledWith({ inviteToken: "tok" });
    fireEvent.press(r.getByText("Ask Kai and start"));
    await waitFor(() => expect(mockCloud.join).toHaveBeenCalled());
    expect(mockCloud.join.mock.calls[0][0]).toEqual({ inviteToken: "tok" });
    expect(mockLobby.browse).not.toHaveBeenCalled();
  });
  it("a Nearby invite link explains Nearby isn't available and never starts the radio", async () => {
    mockParams = {
      connection: "local",
      invitation: "signed",
      transport: "nearby",
    };
    const r = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() =>
      expect(
        r.getByText(/That invitation is for a Nearby session/),
      ).toBeTruthy(),
    );
    expect(mockLobby.selectTransport).not.toHaveBeenCalled();
    expect(mockLobby.selectInvite).not.toHaveBeenCalled();
    expect(mockLobby.browse).not.toHaveBeenCalled();
    expect(mockLobby.join).not.toHaveBeenCalled();
    expect(mockReport).not.toHaveBeenCalled();
  });
  it("a partner's session from the hub still joins Online", async () => {
    mockFriends.mockResolvedValue(page([tomSession]));
    mockParams = { session: "s-tom", connection: "online" };
    const r = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
    fireEvent.press(r.getByText("Join and start"));
    await waitFor(() => expect(mockCloud.join).toHaveBeenCalled());
    expect(mockCloud.join.mock.calls[0][0]).toEqual({ sessionId: "s-tom" });
    expect(mockLobby.browse).not.toHaveBeenCalled();
  });
});

it("shows the host's photo on the list, the consent card and while joining (PER-256)", async () => {
  const uri = "https://x.test/tom.jpg";
  const tom = partner("tom", "Tom Vance");
  mockSocialFriends.mockResolvedValue(
    page([{ ...tom, person: { ...tom.person, avatarUrl: uri } }]),
  );
  mockFriends.mockResolvedValue(
    page([
      {
        sessionId: "s1",
        host: { userId: "tom", displayName: "Tom Vance", avatarUrl: uri },
        occupancy: 2,
        expiresAt: "x",
        workoutName: "Push A",
        startedAt: new Date().toISOString(),
        plan: [],
      },
    ]),
  );
  const r = renderWithTheme(<TogetherJoinContainer />);
  await waitFor(() => expect(r.getByText("Tom Vance")).toBeTruthy());
  const shown = () => r.getByTestId("image").props.source.uri;
  expect(shown()).toBe(uri);
  fireEvent.press(
    within(r.getByTestId("together-join-row-s1")).getByText("Join"),
  );
  await waitFor(() => expect(r.getByText("Join this workout")).toBeTruthy());
  expect(shown()).toBe(uri);
  // The request is still on its way: the Joining screen.
  mockCloud.join.mockImplementationOnce(() => new Promise(() => {}));
  await act(async () => fireEvent.press(r.getByText("Join and start")));
  expect(r.getByTestId("together-joining")).toBeTruthy();
  expect(shown()).toBe(uri);
});
it("shows the photo of a host known only from their code (PER-256)", async () => {
  mockCloud.preview.mockResolvedValue({
    ok: true,
    value: {
      ...preview,
      host: { ...preview.host, avatarUrl: "https://x.test/kai.jpg" },
    },
  });
  const r = renderWithTheme(<TogetherJoinContainer />);
  fireEvent.changeText(r.getByLabelText("Session code"), "4KQ928");
  await act(async () => fireEvent.press(r.getByText("Continue")));
  await waitFor(() => expect(r.getByText("Kai’s session")).toBeTruthy());
  expect(r.getByTestId("image").props.source.uri).toBe(
    "https://x.test/kai.jpg",
  );
});

describe("over a one-phone workout (PER-254)", () => {
  const NOTICE = "You already have a live session. Your workout has been kept.";
  const live = {
    localSessionId: "own",
    partners: [],
    exercises: [],
  } as unknown as OnePhoneLive;
  const kept = (value: OnePhoneLive = live) =>
    JSON.stringify({ live: value, sent: [], contacts: [] });
  let read: jest.SpyInstance;
  afterEach(() => read?.mockRestore());
  /** The record is on disk, unread until `finish` is called. */
  const unread = () => {
    let finish!: () => void;
    const raw = new Promise<string>((d) => (finish = () => d(kept())));
    read = jest.spyOn(AsyncStorage, "getItem").mockReturnValue(raw);
    return () => act(async () => finish());
  };
  const known = (userId = "u", value = live) =>
    useOnePhoneSessionStore.setState({ userId, ready: true, live: value });
  beforeEach(() => {
    mockActive = {
      id: "own",
      userId: "u",
      name: "Evening Squats",
      exercises: [{ exerciseId: "squat", sets: [{ isCompleted: true }] }],
    };
    mockRequest.mockResolvedValue({ granted: true });
    mockCloud.preview.mockResolvedValue({ ok: true, value: preview });
    mockFriends.mockResolvedValue(
      page([
        {
          sessionId: "s-tom",
          host: { userId: "tom", displayName: "Tom Vance", avatarUrl: null },
          occupancy: 2,
          expiresAt: "x",
          workoutName: "Push A",
        },
      ]),
    );
  });
  function untouched() {
    for (const call of [
      mockLobby.join,
      mockLobby.selectInvite,
      mockLobby.selectCode,
      mockLobby.selectDiscovered,
      mockLobby.workout.promote,
      mockCloud.join,
      mockCloud.preview,
      mockStorage.cacheActiveSession,
      mockStart,
      mockRequest,
      mockReport,
      mockRouter.replace,
    ])
      expect(call).not.toHaveBeenCalled();
    expect(useOnePhoneSessionStore.getState().live).toEqual(live);
  }
  /** Where the app goes for a tapped link, and what the screen then reads. */
  const paramsOf = (route: string | null) =>
    Object.fromEntries(new URLSearchParams(route!.split("?")[1]));
  const NEARBY =
    "persistencemobile://together/join?connection=local&invitation=signed&transport=nearby";
  const ONLINE =
    "persistencemobile://together/join?connection=online&invitation=token";

  it("the join screen says so, starts nothing, and goes back to that workout", async () => {
    known();
    const r = renderWithTheme(<TogetherJoinContainer />);
    await act(async () => {});
    expect(r.getByText(NOTICE)).toBeTruthy();
    expect(r.queryByText("Join a session")).toBeNull();
    expect(mockLobby.browse).not.toHaveBeenCalled();
    expect(mockFriends).not.toHaveBeenCalled();
    untouched();
    fireEvent.press(r.getByText("Back to my workout"));
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session");
  });

  describe.each([
    ["a Nearby link or QR from the camera app", () => redirected(NEARBY)],
    ["an Online link", () => redirected(ONLINE)],
    ["a tapped notification", () => notified(ONLINE)],
    [
      "a partner's session on the hub",
      () => ({ session: "s-tom", connection: "online" }),
    ],
    ["Scan on the hub", () => ({ scan: "true" })],
  ])("%s", (_name, params) => {
    it("is refused", async () => {
      known();
      mockParams = params();
      const r = renderWithTheme(<TogetherJoinContainer />);
      await act(async () => {});
      expect(r.getByText(NOTICE)).toBeTruthy();
      untouched();
    });
    it("is refused when it starts the app, before the workout has been read", async () => {
      const finish = unread();
      mockParams = params();
      const r = renderWithTheme(<TogetherJoinContainer />);
      await act(async () => {});
      expect(r.queryByText("Join this workout")).toBeNull();
      await finish();
      expect(r.getByText(NOTICE)).toBeTruthy();
      untouched();
    });
    it("carries nothing to the next account when they switch before it's read", async () => {
      const finish = unread();
      mockParams = params();
      const r = renderWithTheme(<TogetherJoinContainer />);
      await act(async () => {});
      mockUser = "other";
      mockActive = null;
      mockParams = {};
      r.rerender(<TogetherJoinContainer />);
      await finish();
      expect(r.getByText("Join a session")).toBeTruthy();
      expect(r.queryByText(NOTICE)).toBeNull();
      for (const call of [
        mockLobby.selectInvite,
        mockCloud.preview,
        mockCloud.join,
        mockRequest,
      ])
        expect(call).not.toHaveBeenCalled();
    });
  });
  function redirected(link: string) {
    return paramsOf(redirectSystemPathForDeepLink(link));
  }
  function notified(link: string) {
    return paramsOf(resolveNotificationRoute(link));
  }

  it.each([
    [
      "a pasted code",
      async (r: ReturnType<typeof renderWithTheme>) => {
        fireEvent.changeText(r.getByLabelText("Session code"), "ABC234");
        fireEvent.press(r.getByText("Continue"));
      },
    ],
    [
      "Scan",
      async (r: ReturnType<typeof renderWithTheme>) => {
        fireEvent.press(r.getByText("Scan a QR code"));
      },
    ],
    [
      "a Nearby session",
      async (r: ReturnType<typeof renderWithTheme>) => {
        findNearby(r);
        await act(async () => {});
        publish({ discovered: [discovered("d1", "brad")] });
        fireEvent.press(r.getByLabelText("Join Brad Evans"));
      },
    ],
    [
      "a partner's Online session",
      async (r: ReturnType<typeof renderWithTheme>) => {
        fireEvent.press(r.getByLabelText("Join Tom Vance"));
        fireEvent.press(r.getByText("Join and start"));
      },
    ],
  ])("%s is refused on a screen that opened first", async (_name, use) => {
    const finish = unread();
    const r = renderWithTheme(<TogetherJoinContainer />);
    await act(async () => {});
    await use(r);
    await act(async () => {});
    await finish();
    expect(r.getByText(NOTICE)).toBeTruthy();
    untouched();
  });

  it("a host's late yes to an earlier request doesn't replace the workout", async () => {
    known();
    mockCloudState = { ...mockCloudState, phase: "pending-approval" };
    const r = renderWithTheme(<TogetherJoinContainer />);
    publishCloud({ phase: "active", snapshot: { sessionId: "s" } });
    await act(async () => {});
    expect(r.getByText(NOTICE)).toBeTruthy();
    untouched();
  });

  it.each([
    ["an earlier workout", () => known("u", { ...live, localSessionId: "x" })],
    ["another account", () => known("other")],
    [
      "a record that can't be read",
      () => {
        read = jest
          .spyOn(AsyncStorage, "getItem")
          .mockRejectedValue(new Error("disk"));
      },
    ],
  ])("partners of %s don't stop a join", async (_name, before) => {
    before();
    mockParams = redirected(ONLINE);
    const r = renderWithTheme(<TogetherJoinContainer />);
    await waitFor(() => expect(r.getByText("Ask Kai and start")).toBeTruthy());
    await act(
      async () => void fireEvent.press(r.getByText("Ask Kai and start")),
    );
    expect(mockCloud.join).toHaveBeenCalledTimes(1);
  });
});
