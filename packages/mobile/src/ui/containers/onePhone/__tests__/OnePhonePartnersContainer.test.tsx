import React from "react";
import { AppState, Share } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, within } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import {
  activePartners,
  editRow,
  startOnePhone,
} from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore as store } from "@/state/one-phone-session";
import { keptPartnerCode } from "@/state/partner-code";
import { usePartnerRequests } from "@/state/partner-requests";
import { INVITED_POLL_MS } from "@/ui/hooks/useAddPartner";
import { PARTNER_REQUEST_POLL_MS } from "@/ui/hooks/usePartnerRequestOffer";
import {
  alex,
  fakeApi,
  jo,
  kemi,
  ME,
  mintUuid,
  ok,
  ownSession,
  refuse,
  sam,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { OnePhoneHost } from "../OnePhoneHost";
import { OnePhonePartnersContainer } from "../OnePhonePartnersContainer";
import { AddPartnerSheet } from "@/ui/presenters/onePhone/PickPartnersPresenter";

const CODE = "a".repeat(32);
let mockOnline = true;
let mockAllowed = true;
let mockActive: ReturnType<typeof ownSession> | null = null;
let mockParams: { workoutId?: string } = {};
let mockGranted = true;
let mockIds = 0;
let mockScan: ((e: { data: string }) => void) | null = null;
const mockSocial = {
  friends: jest.fn(),
  requests: jest.fn(),
  request: jest.fn(),
  decide: jest.fn(),
  personCode: jest.fn(),
  resolvePersonCode: jest.fn(),
};
const mockOnePhone = fakeApi();
const mockAdapters = {
  api: {
    togetherSocial: mockSocial as object | undefined,
    onePhone: mockOnePhone,
  },
  storage: { getActiveSession: () => mockActive },
  notifications: { addNotificationReceivedListener: () => () => undefined },
  auth: { getSession: async () => ({ ok: true, value: null }) },
};
const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn() };
const mockStart = jest.fn();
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
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams,
  useSegments: () => ["(app)", "together", "one-phone"],
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    `90000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("expo-linking", () => ({
  createURL: (path: string, o: { queryParams: { code: string } }) =>
    `app://${path}?code=${o.queryParams.code}`,
}));
jest.mock("expo-camera", () => ({
  CameraView: (p: { onBarcodeScanned: typeof mockScan }) => {
    mockScan = p.onBarcodeScanned;
    return null;
  },
  useCameraPermissions: () => [
    null,
    async () => {
      if (mockGranted === null) throw new Error("camera");
      return { granted: mockGranted };
    },
  ],
}));
jest.mock("react-native-qrcode-svg", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ value }: { value: string }) => <Text>{`QR ${value}`}</Text>,
  };
});
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => mockAdapters,
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({
    session: { userId: "11111111-1111-4111-8111-111111111111" },
  }),
}));
jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockOnline,
}));
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => ({ allowed: mockAllowed }),
}));
const mockWorkouts = {
  mine: { workouts: [{ id: "w1", name: "Lower Body B" }] },
  assigned: { workouts: [] },
  default: { workouts: [] },
};
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => mockWorkouts,
}));
jest.mock("@/application/commands/session", () => ({
  startSessionCommand: (...a: unknown[]) => mockStart(...a),
}));

type Person = typeof jo;
const friend = (p: Person, can: boolean | null = true) => ({
  id: `f-${p.userId}`,
  userId: ME,
  friendId: p.userId,
  initiatedBy: ME,
  status: "accepted",
  person: { userId: p.userId, displayName: p.displayName, avatarUrl: null },
  ...(can === null ? {} : { canReceiveOnePhoneWorkout: can }),
});
const page = (data: unknown[], nextCursor: string | null = null) =>
  ok({ data, nextCursor });
const friends = (...rows: ReturnType<typeof friend>[]) =>
  mockSocial.friends.mockResolvedValue(page(rows));
let appState: Set<(s: string) => void>;
const goTo = (s: string) => act(async () => appState.forEach((l) => l(s)));
const settle = (ms = 0) =>
  act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
async function mount() {
  const r = renderWithTheme(<OnePhonePartnersContainer />);
  await settle();
  return r;
}
type View = Awaited<ReturnType<typeof mount>>;
const box = (r: View, p: Person) =>
  r.queryByTestId(`one-phone-partner-${p.userId}`);
const tick = async (r: View, p: Person) => {
  fireEvent.press(box(r, p)!);
  await settle();
};
const checked = (r: View, p: Person) =>
  box(r, p)!.props.accessibilityState.checked as boolean;
const press = async (r: View, text: string) => {
  // The list's row, not the sheet's title.
  fireEvent.press(r.getAllByText(text)[0]!);
  await settle();
};
async function scan(r: View, data: string) {
  await press(r, "Add a training partner");
  await press(r, "Scan their QR");
  await act(async () => mockScan!({ data }));
  await settle();
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  appState = new Set();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _t: string,
    l: (s: string) => void,
  ) => {
    appState.add(l);
    return { remove: () => appState.delete(l) };
  }) as never);
  await AsyncStorage.clear();
  store.getState().reset();
  usePartnerRequests.setState({
    ownQrVisible: false,
    atQr: null,
    revision: 0,
  });
  mockOnline = true;
  mockAllowed = true;
  mockActive = null;
  mockGranted = true;
  mockScan = null;
  mockParams = { workoutId: "w1" };
  mockAdapters.api.togetherSocial = mockSocial;
  friends(friend(jo), friend(sam), friend(kemi), friend(alex));
  mockOnePhone.previousNumbers.mockResolvedValue(
    ok(
      [jo, kemi].map((person) => ({
        person,
        allowed: false,
        allowedSince: null,
        sharesWithMe: true,
      })),
    ),
  );
  mockSocial.requests.mockResolvedValue(page([]));
  mockSocial.personCode.mockResolvedValue(
    ok({ code: CODE, expiresAt: new Date(Date.now() + 9e6).toISOString() }),
  );
  mockSocial.resolvePersonCode.mockResolvedValue(
    ok({ userId: jo.userId, displayName: "Jo Hart", avatarUrl: null }),
  );
  mockSocial.request.mockResolvedValue(
    ok({ requestId: "r1", status: "pending" }),
  );
  mockSocial.decide.mockResolvedValue(
    ok({ requestId: "r1", status: "accepted" }),
  );
  mockStart.mockReturnValue({ ok: true, value: ownSession() });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("the list (A2, A5–A7)", () => {
  it("ticks nobody, says who shares numbers, and hides who can't be logged for without naming them", async () => {
    friends(friend(jo), friend(sam), friend(kemi, false), friend(alex, null));
    const r = await mount();
    expect(r.getByText("0 of 3")).toBeTruthy();
    expect(checked(r, jo)).toBe(false);
    expect(checked(r, sam)).toBe(false);
    expect(r.getByText("Shares previous numbers")).toBeTruthy();
    expect(r.getByText("No previous numbers")).toBeTruthy();
    expect(r.queryByText(/Kemi/)).toBeNull();
    expect(r.queryByText("No training partners yet")).toBeNull();
    expect(r.getByText(/Can’t see a training partner\?/)).toBeTruthy();
    expect(r.getByText("Choose at least one partner")).toBeTruthy();
    expect(rawTextOutsideText(r)).toEqual([]);
  });
  it("starts the workout with the partners picked, in that order", async () => {
    const r = await mount();
    await tick(r, sam);
    await tick(r, jo);
    await press(r, "Start with Sam and Jo");
    expect(mockStart).toHaveBeenCalledWith(
      expect.objectContaining({ userId: ME }),
      { workout: mockWorkouts.mine.workouts[0] },
    );
    const live = store.getState().live!;
    expect(live.localSessionId).toBe("local-1");
    expect(live.partners.map((p) => p.userId)).toEqual([sam.userId, jo.userId]);
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session");
  });
  it("starts once however fast it's tapped", async () => {
    const r = await mount();
    await tick(r, jo);
    const button = r.getByTestId("one-phone-start");
    await act(async () => {
      fireEvent.press(button);
      fireEvent.press(button);
    });
    await settle();
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  });
  it("dims the rest at three, and unticking someone frees a place", async () => {
    const r = await mount();
    for (const p of [jo, sam, kemi]) await tick(r, p);
    expect(r.getByText("Start with Jo, Sam and Kemi")).toBeTruthy();
    expect(r.getByText(/That’s three, the most for one phone/)).toBeTruthy();
    expect(box(r, alex)!.props.accessibilityState.disabled).toBe(true);
    await tick(r, alex);
    expect(r.getByText("3 of 3")).toBeTruthy();
    await tick(r, jo);
    await tick(r, alex);
    expect(r.getByText("Start with Sam, Kemi and Alex")).toBeTruthy();
  });
  it("finds a partner by name", async () => {
    const r = await mount();
    fireEvent.changeText(r.getByTestId("one-phone-search"), " pat ");
    expect(box(r, sam)).toBeTruthy();
    expect(box(r, jo)).toBeNull();
  });
  it("offers to add someone or train alone when there are no partners", async () => {
    friends();
    const r = await mount();
    expect(r.getByText("No training partners yet")).toBeTruthy();
    await press(r, "Train on my own");
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(store.getState().live).toBeNull();
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/session");
  });
  it("doesn't claim there are none when every partner is hidden", async () => {
    friends(friend(jo, false));
    const r = await mount();
    expect(r.queryByText("No training partners yet")).toBeNull();
    expect(r.getByText(/Can’t see a training partner\?/)).toBeTruthy();
  });
  it("shows the partners saved on this phone while offline, and starts with them", async () => {
    await store.getState().load(ME);
    await store.getState().saveContacts(ME, [jo, sam]);
    mockOnline = false;
    const r = await mount();
    expect(mockSocial.friends).not.toHaveBeenCalled();
    expect(
      r.getByText(/^You’re offline\. These are the partners/),
    ).toBeTruthy();
    expect(
      r.getByText("Previous numbers load when you’re online"),
    ).toBeTruthy();
    await tick(r, jo);
    await press(r, "Start with Jo");
    expect(store.getState().live!.partners[0]!.userId).toBe(jo.userId);
  });
  it("keeps the saved list and says so when it can't be refreshed", async () => {
    await store.getState().load(ME);
    await store.getState().saveContacts(ME, [jo]);
    mockSocial.friends
      .mockResolvedValueOnce(page([friend(sam)], "next"))
      .mockResolvedValueOnce(refuse());
    const r = await mount();
    expect(box(r, jo)).toBeTruthy();
    expect(box(r, sam)).toBeNull();
    expect(r.getByText(/Could not refresh training partners/)).toBeTruthy();
    // Back in the app, it reads again; numbers unreadable keep the last answer.
    friends(friend(jo));
    mockOnePhone.previousNumbers.mockRejectedValueOnce(new Error("x"));
    await goTo("background");
    await goTo("active");
    await settle();
    expect(r.queryByText(/Could not refresh/)).toBeNull();
    expect(r.getByText("Shares previous numbers")).toBeTruthy();
  });
  it("knows a partner whichever of us asked, and keeps one without a name", async () => {
    friends(
      {
        ...friend(jo),
        userId: jo.userId,
        friendId: ME,
        initiatedBy: jo.userId,
      },
      { ...friend(sam), person: null } as never,
    );
    const r = await mount();
    expect(r.getByText("Shares previous numbers")).toBeTruthy();
    await tick(r, jo);
    await tick(r, sam);
    await press(r, "Start with Jo and Training partner");
    expect(store.getState().live!.partners.map((p) => p.userId)).toEqual([
      jo.userId,
      sam.userId,
    ]);
  });
  it("lets only the newest answer decide who is on the list", async () => {
    let late!: (v: unknown) => void;
    mockSocial.friends
      .mockReset()
      .mockReturnValueOnce(new Promise((d) => (late = d)))
      .mockResolvedValue(page([friend(sam)]));
    const r = await mount();
    await act(async () => usePartnerRequests.getState().answered());
    await settle();
    await act(async () => late(page([friend(jo)])));
    expect(box(r, sam)).toBeTruthy();
    expect(box(r, jo)).toBeNull();
  });
  it("reads every page", async () => {
    mockSocial.friends
      .mockReset()
      .mockResolvedValueOnce(page([friend(jo)], "2"))
      .mockResolvedValueOnce(page([friend(sam)]));
    const r = await mount();
    expect(mockSocial.friends).toHaveBeenLastCalledWith("2");
    expect(box(r, jo) && box(r, sam)).toBeTruthy();
  });
  it("unticks someone who turned logging off meanwhile", async () => {
    const r = await mount();
    await tick(r, jo);
    await tick(r, sam);
    friends(friend(sam));
    await act(async () => usePartnerRequests.getState().answered());
    await settle();
    expect(r.getByText("Start with Sam")).toBeTruthy();
  });
  it("starts nothing without access, or when the workout can't open", async () => {
    mockAllowed = false;
    let r = await mount();
    await tick(r, jo);
    await press(r, "Start with Jo");
    expect(r.getByText(/Could not start sharing/)).toBeTruthy();
    expect(mockStart).not.toHaveBeenCalled();
    r.unmount();
    mockAllowed = true;
    mockActive = { ...ownSession(), together: { sessionId: "t" } } as never;
    r = await mount();
    await tick(r, jo);
    await press(r, "Start with Jo");
    expect(r.getByText(/Could not start sharing/)).toBeTruthy();
    expect(store.getState().live).toBeNull();
    r.unmount();
    mockActive = null;
    mockParams = { workoutId: "gone" };
    friends();
    r = await mount();
    await press(r, "Train on my own");
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
  it("adds partners to a workout already open", async () => {
    mockParams = {};
    mockActive = ownSession();
    const r = await mount();
    await tick(r, jo);
    await press(r, "Start with Jo");
    expect(mockStart).not.toHaveBeenCalled();
    expect(store.getState().live!.localSessionId).toBe("local-1");
  });
  it("changes who is here mid-workout, keeping what was logged", async () => {
    mockParams = {};
    mockActive = ownSession();
    mockAllowed = false; // Access ended during the workout.
    await store.getState().load(ME);
    const live = startOnePhone(mockActive, [jo, sam], mintUuid);
    await store.getState().begin(ME, live);
    const r = await mount();
    expect(r.getByText("2 of 3")).toBeTruthy();
    await tick(r, sam);
    await tick(r, kemi);
    expect(r.queryByText(/^Start with/)).toBeNull();
    await press(r, "Continue with Jo and Kemi");
    const now = store.getState().live!;
    expect(activePartners(now).map((p) => p.userId)).toEqual([
      jo.userId,
      kemi.userId,
    ]);
    expect(now.clientWorkoutId).toBe(live.clientWorkoutId);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("left while changing who is here: doesn't leave the next page", async () => {
    mockParams = {};
    mockActive = ownSession();
    await store.getState().load(ME);
    await store
      .getState()
      .begin(ME, startOnePhone(mockActive, [jo, sam], mintUuid));
    const r = await mount();
    await tick(r, sam);
    fireEvent.press(r.getByText("Continue with Jo"));
    r.unmount();
    await settle(50);
    expect(activePartners(store.getState().live!)).toHaveLength(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
  it("left while the partners are saving: doesn't leave the next page", async () => {
    mockParams = {};
    mockActive = ownSession();
    const r = await mount();
    await tick(r, jo);
    fireEvent.press(r.getByText("Start with Jo"));
    r.unmount();
    await settle(50);
    expect(store.getState().live!.localSessionId).toBe("local-1");
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

it("frees the place of someone in the workout who turned logging off", async () => {
  mockParams = {};
  mockActive = ownSession();
  await store.getState().load(ME);
  await store
    .getState()
    .begin(ME, startOnePhone(mockActive, [jo, sam], mintUuid));
  friends(friend(sam));
  const r = await mount();
  expect(r.getByText("1 of 3")).toBeTruthy();
  expect(r.getByText("Continue with Sam")).toBeTruthy();
});

describe("adding a partner in place (A3–A4b)", () => {
  it("mid-workout: they scan my QR, I accept over it, and the workout is as I left it", async () => {
    mockParams = {};
    mockActive = ownSession();
    await store.getState().load(ME);
    const live = startOnePhone(mockActive, [sam], mintUuid);
    const [row] = Object.values(live.partners[0]!.rows)[0]!;
    await store
      .getState()
      .begin(
        ME,
        editRow(live, sam.userId, row!.setId, { reps: 8, weightKg: 70 }),
      );
    const before = store.getState().live;
    friends(friend(sam));
    const r = renderWithTheme(
      <>
        <OnePhoneHost />
        <OnePhonePartnersContainer />
      </>,
    );
    await settle();
    await press(r, "Add a training partner");
    expect(r.getByText(`QR ${CODE}`)).toBeTruthy();
    mockSocial.requests.mockResolvedValue(
      page([
        {
          ...friend(jo),
          id: "r1",
          initiatedBy: jo.userId,
          status: "pending",
          createdAt: new Date().toISOString(),
        },
      ]),
    );
    await settle(PARTNER_REQUEST_POLL_MS);
    // One sheet, on this screen: the app's root is behind it mid-workout.
    expect(r.getAllByText(/wants to be your training partner/)).toHaveLength(1);
    expect(
      within(r.UNSAFE_getByType(OnePhonePartnersContainer)).getByText(
        /wants to be your training partner/,
      ),
    ).toBeTruthy();
    friends(friend(sam), friend(jo));
    mockSocial.requests.mockResolvedValue(page([]));
    await press(r, "Accept");
    expect(mockSocial.decide).toHaveBeenCalledWith(
      expect.any(String),
      "r1",
      "accept",
    );
    fireEvent.press(r.getByLabelText("Close"));
    await settle();
    expect(checked(r, sam)).toBe(true);
    expect(checked(r, jo)).toBe(false);
    expect(store.getState().live).toBe(before);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    fireEvent.press(r.getByLabelText("Back to Train together"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(store.getState().live).toBe(before);
  });
  it("shows my QR at once, tells the app it's showing, and shares my link", async () => {
    const share = jest
      .spyOn(Share, "share")
      .mockRejectedValue(new Error("closed"));
    const r = await mount();
    await press(r, "Add a training partner");
    expect(r.getByText(`QR ${CODE}`)).toBeTruthy();
    expect(usePartnerRequests.getState().ownQrVisible).toBe(true);
    await press(r, "Share or copy your link");
    expect(share).toHaveBeenCalledWith({
      message: `Become my training partner on Persistence: app://together/partners?code=${CODE}`,
    });
    fireEvent.press(r.getByLabelText("Close"));
    await settle();
    expect(usePartnerRequests.getState().ownQrVisible).toBe(false);
    // The same code, not a new one that would cancel the last.
    await press(r, "Add a training partner");
    expect(mockSocial.personCode).toHaveBeenCalledTimes(1);
    expect(rawTextOutsideText(r)).toEqual([]);
  });
  it("shares one code with Training partners, so neither cancels the other's link", async () => {
    // The one Training partners issued and kept.
    const kept = "b".repeat(32);
    await keptPartnerCode.write(ME, {
      code: kept,
      expiresAt: new Date(Date.now() + 9e6).toISOString(),
    });
    const r = await mount();
    await press(r, "Add a training partner");
    expect(r.getByText(`QR ${kept}`)).toBeTruthy();
    expect(mockSocial.personCode).not.toHaveBeenCalled();
    r.unmount();

    // With none kept, the one issued here is kept for both.
    await keptPartnerCode.clear();
    await press(await mount(), "Add a training partner");
    expect(mockSocial.personCode).toHaveBeenCalledTimes(1);
    expect((await keptPartnerCode.read(ME))?.code).toBe(CODE);
  });
  it("never shows or keeps a code that had expired when it came", async () => {
    mockSocial.personCode.mockResolvedValueOnce(
      ok({ code: CODE, expiresAt: new Date(Date.now() - 1).toISOString() }),
    );
    const r = await mount();
    await press(r, "Add a training partner");
    expect(r.queryByText(`QR ${CODE}`)).toBeNull();
    expect(r.getByText(/Could not confirm that change/)).toBeTruthy();
    expect(
      await AsyncStorage.getItem("persistence.together.partner-code.v1"),
    ).toBeNull();
  });
  it("retries a code that didn't arrive under the same key", async () => {
    mockSocial.personCode.mockResolvedValueOnce(refuse());
    const r = await mount();
    await press(r, "Add a training partner");
    expect(r.getByText(/Could not confirm that change/)).toBeTruthy();
    fireEvent.press(r.getByLabelText("Close"));
    await press(r, "Add a training partner");
    const keys = mockSocial.personCode.mock.calls.map(([k]) => k);
    expect(keys[0]).toBe(keys[1]);
    expect(r.getByText(`QR ${CODE}`)).toBeTruthy();
  });
  it("invites from a scan, then ticks them the moment they accept", async () => {
    friends(friend(sam));
    const r = await mount();
    await scan(r, `app://together/partners?code=${CODE}`);
    expect(mockSocial.request).toHaveBeenCalledWith(
      expect.any(String),
      jo.userId,
      CODE,
    );
    expect(r.getByText("Invitation sent to Jo Hart")).toBeTruthy();
    expect(r.getByText("Waiting for Jo to accept on their phone")).toBeTruthy();
    expect(r.getByText("Invited")).toBeTruthy();
    expect(r.getByText("0 of 3")).toBeTruthy();
    await settle(INVITED_POLL_MS);
    expect(r.getByText("Invited")).toBeTruthy();
    friends(friend(jo), friend(sam));
    await settle(INVITED_POLL_MS);
    expect(r.getByText("Jo accepted. You’re training partners.")).toBeTruthy();
    expect(checked(r, jo)).toBe(true);
    expect(r.queryByText("Invited")).toBeNull();
    // Nothing left to wait for.
    const reads = mockSocial.friends.mock.calls.length;
    await settle(INVITED_POLL_MS * 3);
    expect(mockSocial.friends).toHaveBeenCalledTimes(reads);
  });
  it("lets a slow check finish before the next one", async () => {
    friends(friend(sam));
    const r = await mount();
    await scan(r, CODE);
    let answer!: (v: unknown) => void;
    mockSocial.friends.mockReturnValueOnce(new Promise((d) => (answer = d)));
    const before = mockSocial.friends.mock.calls.length;
    await settle(INVITED_POLL_MS * 3);
    expect(mockSocial.friends).toHaveBeenCalledTimes(before + 1);
    await act(async () => answer(page([friend(jo), friend(sam)])));
    await settle();
    expect(checked(r, jo)).toBe(true);
  });
  it("reads one code at a time, and changes nothing once the screen has gone", async () => {
    const r = await mount();
    let found!: (v: unknown) => void;
    mockSocial.resolvePersonCode.mockReturnValueOnce(
      new Promise((d) => (found = d)),
    );
    await scan(r, CODE);
    await act(async () => mockScan!({ data: CODE }));
    expect(mockSocial.resolvePersonCode).toHaveBeenCalledTimes(1);
    r.unmount();
    await act(async () => found(ok({ userId: jo.userId, displayName: "Jo" })));
    await settle(INVITED_POLL_MS * 2);
    expect(store.getState().live).toBeNull();
    expect(usePartnerRequests.getState().ownQrVisible).toBe(false);
  });

  it("opened again while a scan is answering: stays open", async () => {
    const r = await mount();
    let found!: (v: unknown) => void;
    mockSocial.resolvePersonCode.mockReturnValueOnce(
      new Promise((d) => (found = d)),
    );
    await scan(r, CODE);
    const sheet = () => r.UNSAFE_getByType(AddPartnerSheet).props;
    act(() => void sheet().onClose());
    expect(sheet().visible).toBe(false);
    await press(r, "Add a training partner");
    await act(async () =>
      found(ok({ userId: jo.userId, displayName: "Jo", avatarUrl: null })),
    );
    await settle();
    expect(sheet().visible).toBe(true);
  });
  it("says yes for both when each scanned the other", async () => {
    friends(friend(sam));
    mockSocial.requests.mockResolvedValue(
      page([{ id: "r1", initiatedBy: jo.userId }]),
    );
    const r = await mount();
    friends(friend(jo), friend(sam));
    await scan(r, CODE);
    expect(mockSocial.decide).toHaveBeenCalledWith(
      expect.any(String),
      "r1",
      "accept",
    );
    expect(r.getByText(/^Jo accepted/)).toBeTruthy();
    expect(checked(r, jo)).toBe(true);
  });
  it("doesn't tick a fourth, or someone it can't log for", async () => {
    mockSocial.request.mockResolvedValue(
      ok({ requestId: "r1", status: "accepted" }),
    );
    friends(friend(jo, false), friend(sam));
    const r = await mount();
    await scan(r, CODE);
    expect(r.getByText(/^Jo accepted/)).toBeTruthy();
    expect(r.getByText("0 of 3")).toBeTruthy();
  });
  it.each<[string, () => void, string, RegExp]>([
    ["another QR", () => {}, "https://x.y", /not a partner code/],
    [
      "a partner link without a code",
      () => {},
      "app://together/partners?code=short",
      /not a partner code/,
    ],
    [
      "a partner link that lost its code",
      () => {},
      "app://together/partners?x=1",
      /not a partner code/,
    ],
    [
      "an old code",
      () =>
        mockSocial.resolvePersonCode.mockResolvedValue(
          refuse(undefined, "not_found"),
        ),
      CODE,
      /unavailable or expired/,
    ],
    [
      // Only the server can say a code has gone (PER-265).
      "a lookup that failed for another reason",
      () => mockSocial.resolvePersonCode.mockResolvedValue(refuse()),
      CODE,
      /Search is unavailable/,
    ],
    [
      "my own code",
      () => mockSocial.resolvePersonCode.mockResolvedValue(ok({ userId: ME })),
      CODE,
      /not a partner code/,
    ],
    [
      "a request that failed",
      () => mockSocial.request.mockRejectedValue(new Error("x")),
      CODE,
      /Could not confirm/,
    ],
    [
      "an answer that failed",
      () => {
        mockSocial.requests.mockResolvedValue(
          page([{ id: "r1", initiatedBy: jo.userId }]),
        );
        mockSocial.decide.mockResolvedValue(refuse());
      },
      CODE,
      /Could not confirm/,
    ],
    [
      "a lost connection",
      () => mockSocial.resolvePersonCode.mockRejectedValue(new Error("x")),
      CODE,
      /Could not confirm/,
    ],
  ])("stays on the sheet for %s", async (_name, arrange, data, message) => {
    arrange();
    const r = await mount();
    await scan(r, data);
    expect(r.getByText(message)).toBeTruthy();
    expect(r.queryByText("Invited")).toBeNull();
  });
  it("closes the camera in the background, on Cancel, and when it isn't allowed", async () => {
    const r = await mount();
    await press(r, "Add a training partner");
    await press(r, "Scan their QR");
    expect(r.getByText("Cancel scanning")).toBeTruthy();
    expect(usePartnerRequests.getState().ownQrVisible).toBe(false);
    await goTo("background");
    expect(r.queryByText("Cancel scanning")).toBeNull();
    await press(r, "Scan their QR");
    await press(r, "Cancel scanning");
    expect(r.getByText("Scan their QR")).toBeTruthy();
    for (const answer of [false, null]) {
      mockGranted = answer as boolean;
      await press(r, "Scan their QR");
      expect(r.getByText("Camera is unavailable.")).toBeTruthy();
    }
  });
  it("still opens in a build without the partner service", async () => {
    mockAdapters.api.togetherSocial = undefined;
    const r = await mount();
    await press(r, "Add a training partner");
    expect(r.getByText(/Could not refresh training partners/)).toBeTruthy();
  });
});

it("goes back to Train together", async () => {
  const r = await mount();
  fireEvent.press(r.getByLabelText("Back to Train together"));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});
