import React from "react";
import { setCurrentLanguage } from "@persistence/i18n";
import { AppState, Share } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, within } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { OnePhoneSentPartner } from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore as store } from "@/state/one-phone-session";
import { bestSetText } from "@/ui/presenters/onePhone/OnePhoneSavedPresenter";
import {
  at,
  fakeApi,
  jo,
  kemi,
  ME,
  ok,
  ownSession,
  refuse,
  sam,
  SENDER as OTHER,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { SentByMeContainer } from "../SentByMeContainer";

const CLIENT = "55555555-5555-4555-8555-555555555555";
let mockUser: string | null = ME;
let mockOnline = true;
let mockParams: object = {};
let mockStorage: InMemoryStorageAdapter;
const mockRouter = { back: jest.fn(), replace: jest.fn() };
const mockOnePhone = fakeApi();
jest.mock("@react-native-async-storage/async-storage", () => {
  const kept = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: async (key: string) => kept.get(key) ?? null,
      setItem: async (key: string, value: string) => void kept.set(key, value),
      clear: async () => kept.clear(),
    },
  };
});
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams,
}));
const mockApi = { onePhone: mockOnePhone };
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({ storage: mockStorage, api: mockApi }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));
jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockOnline,
}));
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({ payload: null }),
}));

const serverId = (who: typeof jo) =>
  who.userId.replace("6666-4666", "5555-4555");
const half = (
  who: typeof jo,
  over: Partial<OnePhoneSentPartner> = {},
): OnePhoneSentPartner => ({
  userId: who.userId,
  displayName: who.displayName,
  avatarUrl: null,
  key: CLIENT,
  body: null,
  status: "waiting",
  serverId: serverId(who),
  expiresAt: at(19, 19, 2),
  resolvedAt: null,
  ...over,
});
let appState: Set<(s: string) => void>;
const settle = () =>
  act(async () => void (await jest.advanceTimersByTimeAsync(0)));
async function open(...partners: OnePhoneSentPartner[]) {
  const s = store.getState();
  await s.load(ME);
  // Read back by its start, since the sync gives the workout a new id.
  await s.finish(ME, "local-1", null);
  store.setState({
    sent: [
      {
        clientWorkoutId: CLIENT,
        localSessionId: "local-1",
        startedAt: at(17, 18, 5),
        partners,
      },
    ],
  });
  const r = renderWithTheme(<SentByMeContainer />);
  await settle();
  return r;
}

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: Date.parse(at(18, 9)) });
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
  mockUser = ME;
  mockOnline = true;
  mockParams = { id: CLIENT };
  mockOnePhone.sentStatus.mockReset().mockResolvedValue(ok([]) as never);
  mockStorage = new InMemoryStorageAdapter();
  const own = ownSession({
    id: "server-1",
    status: "completed",
    completedAt: at(17, 18, 57),
  });
  mockStorage.saveTrainingLogEntry(ME, { ...own, rating: 7 } as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("waiting: says when it's removed, and what stays private (A12)", async () => {
  const r = await open(half(jo));
  expect(r.getByText("Lower Body B")).toBeTruthy();
  expect(r.getByText("52:00")).toBeTruthy();
  expect(r.getByText("7")).toBeTruthy();
  expect(r.getByText("Waiting")).toBeTruthy();
  expect(r.getByText("Removed Sat 19:02 if Jo doesn’t save it")).toBeTruthy();
  expect(
    r.getByText(
      "You’ll see when Jo saves it. Their changes to sets and ratings stay private to Jo.",
    ),
  ).toBeTruthy();
  expect(r.getByText("2 sets · best 100 kg × 6")).toBeTruthy();
  expect(rawTextOutsideText(r)).toEqual([]);
});

it("saved, declined and expired, once the server says so (A13)", async () => {
  mockOnePhone.sentStatus.mockResolvedValue(
    ok([
      {
        id: serverId(jo),
        status: "saved",
        expiresAt: null,
        resolvedAt: at(17, 21, 14),
      },
      {
        id: serverId(sam),
        status: "not_saved",
        expiresAt: null,
        resolvedAt: at(17, 22),
      },
    ]) as never,
  );
  const r = await open(
    half(jo),
    half(sam),
    half(kemi, { expiresAt: at(18, 8) }),
  );
  expect(mockOnePhone.sentStatus).toHaveBeenCalledWith(CLIENT);
  for (const text of [
    "Saved",
    "Saved Thu 21:14",
    "Not saved",
    "Sam chose not to save it",
    "Expired",
    "Not saved within 2 days",
    "Each partner decides for themselves. You see the outcome, never their edits.",
  ])
    expect(r.getByText(text)).toBeTruthy();
});

it("gives no reason for a half that never waited", async () => {
  const r = await open(half(sam, { status: "not_saved", expiresAt: null }));
  expect(r.getByText("Not saved")).toBeTruthy();
  expect(r.queryByText(/chose not to/)).toBeNull();
  expect(mockOnePhone.sentStatus).not.toHaveBeenCalled();
});

it("not sent: says what happens next, offline (A14) and online", async () => {
  mockOnline = false;
  const unsent = { status: "unsent" as const, expiresAt: null, serverId: null };
  const r = await open(half(jo, unsent), half(sam, unsent));
  expect(r.getAllByText("Not sent")).toHaveLength(2);
  expect(r.getAllByText("Will send when you’re back online")).toHaveLength(2);
  expect(
    r.getByText(
      "Your own workout is saved on this phone. Jo and Sam get theirs once you’re online; their 2 days start then.",
    ),
  ).toBeTruthy();
  expect(r.queryByText(/We’ll keep trying/)).toBeNull();
  // Online but refused: still on the phone and still tried, with no reason.
  mockOnline = true;
  r.rerender(<SentByMeContainer />);
  await settle();
  expect(r.getAllByText("Not sent")).toHaveLength(2);
  expect(
    r.getAllByText("We’ll keep trying. It’s saved on this phone until then."),
  ).toHaveLength(2);
  expect(r.queryByText(/back online|once you’re online/)).toBeNull();
});

it("only the unsent half says we'll keep trying", async () => {
  const r = await open(
    half(jo),
    half(sam, { status: "unsent", expiresAt: null, serverId: null }),
  );
  const line = /We’ll keep trying/;
  expect(
    within(r.getByTestId(`one-phone-status-${sam.userId}`)).getByText(line),
  ).toBeTruthy();
  expect(r.getAllByText(line)).toHaveLength(1);
});

it("one unsent half reads for one person", async () => {
  mockOnline = false;
  const r = await open(
    half(jo, { status: "unsent", expiresAt: null, serverId: null }),
  );
  expect(r.getByText(/Jo gets theirs once you’re online/)).toBeTruthy();
});

it("asks again on return to the app and keeps the last answer through a fault", async () => {
  const r = await open(half(jo));
  expect(mockOnePhone.sentStatus).toHaveBeenCalledTimes(1);
  mockOnePhone.sentStatus.mockRejectedValue(new Error("offline"));
  await act(async () => appState.forEach((l) => l("background")));
  await act(async () => appState.forEach((l) => l("active")));
  expect(mockOnePhone.sentStatus).toHaveBeenCalledTimes(2);
  expect(r.getByText("Waiting")).toBeTruthy();
});

it("keeps the last answer when the server refuses", async () => {
  mockOnePhone.sentStatus.mockResolvedValue(refuse() as never);
  const r = await open(half(jo));
  expect(r.getByText("Waiting")).toBeTruthy();
});

it("shows nothing signed out, and doesn't send anyone to History", async () => {
  mockUser = null;
  const r = renderWithTheme(<SentByMeContainer />);
  await settle();
  expect(r.queryByTestId("one-phone-saved")).toBeNull();
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

it("shares my own workout and goes back", async () => {
  const share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction" } as never);
  const r = await open(half(jo));
  fireEvent.press(r.getByLabelText("Share"));
  const { message } = share.mock.calls[0]![0] as { message: string };
  expect(message).toContain("Lower Body B");
  expect(message).not.toContain("Jo");
  fireEvent.press(r.getByLabelText("Back to history"));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

it("opens History for a workout this phone doesn't hold, or another account's", async () => {
  mockParams = { id: OTHER };
  await open(half(jo));
  expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/history");
  mockRouter.replace.mockClear();
  mockParams = { id: CLIENT };
  mockUser = OTHER;
  const r = renderWithTheme(<SentByMeContainer />);
  await settle();
  expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/history");
  expect(r.queryByText("Jo Hart")).toBeNull();
});

it("names the best set, or just the count without one", () => {
  const set = (weightKg: number | null, reps: number | null) => ({
    weightKg,
    reps,
  });
  const row = (...sets: ReturnType<typeof set>[]) => ({ sets }) as never;
  expect(bestSetText(row(set(80, 5), set(100, 4), set(100, 6)), "kg")).toBe(
    "3 sets · best 100 kg × 6",
  );
  expect(bestSetText(row(set(null, 10)), "kg")).toBe("1 set");
});

it("writes weights and volume the German way in German", async () => {
  const { OnePhoneSavedPresenter } = jest.requireActual<
    typeof import("@/ui/presenters/onePhone/OnePhoneSavedPresenter")
  >("@/ui/presenters/onePhone/OnePhoneSavedPresenter");
  setCurrentLanguage("de");
  try {
    const row = {
      name: "Squat",
      sets: [{ weightKg: 82.5, reps: 6 }],
    } as unknown as Parameters<typeof bestSetText>[0];
    expect(bestSetText(row, "kg")).toMatch(/82,5 kg/);
    const r = renderWithTheme(
      <OnePhoneSavedPresenter
        model={
          {
            name: "Beine",
            startedAt: at(17, 18, 5),
            durationSeconds: 60,
            volumeKg: 4820,
            exercises: [],
          } as never
        }
        rating={null}
        partners={[]}
        now={Date.parse(at(18, 9))}
        onBack={jest.fn()}
        onShare={jest.fn()}
      />,
    );
    expect(r.getByText("4.820")).toBeTruthy();
  } finally {
    act(() => setCurrentLanguage("en"));
  }
});
