import React from "react";
import { Alert, BackHandler } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { editRow, startOnePhone } from "@/domain/services/onePhoneSession";
import {
  onePhoneSessionKey,
  useOnePhoneSessionStore as store,
} from "@/state/one-phone-session";
import {
  jo,
  kemi,
  ME,
  mintUuid,
  ownSession,
  sam,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { RateWorkoutContainer } from "../OnePhoneRatingContainer";

let mockUser: string | null = ME;
let mockIds = 0;
let mockStorage: InMemoryStorageAdapter;
const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  dismissAll: jest.fn(),
};
const mockSync = jest.fn(async () => undefined);
jest.mock("@react-native-async-storage/async-storage", () => {
  const kept = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => kept.get(key) ?? null),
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
  useLocalSearchParams: () => ({}),
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    `70000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("@/application/commands/sync.command", () => ({
  processSyncQueue: () => mockSync(),
}));
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({ storage: mockStorage, auth: {}, api: {} }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));
jest.mock("../../WorkoutRatingContainer", () => {
  const { Text } = jest.requireActual("react-native");
  return { WorkoutRatingContainer: () => <Text>Shipped rating</Text> };
});

const flush = () =>
  act(async () => void (await new Promise((r) => setTimeout(r, 5))));
/** My open workout, and a set logged for each of these partners. */
async function logged(people = [jo, sam], without: (typeof jo)[] = []) {
  mockStorage.cacheActiveSession(ME, ownSession());
  let live = startOnePhone(ownSession(), [...people, ...without], mintUuid);
  for (const who of people) {
    const p = live.partners.find((x) => x.userId === who.userId)!;
    live = editRow(live, who.userId, Object.values(p.rows)[0]![0]!.setId, {
      reps: 8,
      weightKg: 70,
    });
  }
  await store.getState().load(ME);
  await store.getState().begin(ME, live);
}
async function mount() {
  const r = renderWithTheme(<RateWorkoutContainer />);
  await flush();
  return r;
}
type View = Awaited<ReturnType<typeof mount>>;
const press = async (r: View, text: string) => {
  fireEvent.press(r.getByText(text));
  await flush();
};
const rate = async (r: View, n: number, button: string) => {
  fireEvent.press(r.getByTestId(`workout-rating-${n}`));
  await press(r, button);
};
const sent = () => store.getState().sent[0]!;
const ratings = () =>
  sent().partners.map((p) => p.body!.ratings.difficultyRanking);
let hardwareBack: () => boolean | null | undefined;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(BackHandler, "addEventListener").mockImplementation(((
    _t: string,
    l: typeof hardwareBack,
  ) => {
    hardwareBack = l;
    return { remove: jest.fn() };
  }) as never);
  mockUser = ME;
  mockStorage = new InMemoryStorageAdapter();
  store.getState().reset();
  await AsyncStorage.clear();
});

it("takes my rating, then hands the phone to each partner, then saves everything once (A9–A11)", async () => {
  await logged();
  const r = await mount();
  expect(r.getByText("Save your workout")).toBeTruthy();
  expect(r.getAllByText("Rates on this phone next")).toHaveLength(2);
  expect(
    r.getByText("Then pass the phone so each partner rates their own effort."),
  ).toBeTruthy();
  fireEvent.changeText(r.getByTestId("workout-rating-notes"), "Mine only");
  await rate(r, 7, "Next: Jo’s rating");
  expect(r.getByText("Partner 1 of 2")).toBeTruthy();
  expect(r.getByText("Pass the phone to Jo")).toBeTruthy();
  expect(rawTextOutsideText(r)).toEqual([]);
  await press(r, "I’m Jo, rate my workout");
  expect(r.getByText("Jo, how hard was that for you?")).toBeTruthy();
  expect(r.getByText("Jo can change this before saving")).toBeTruthy();
  // My notes are never put in front of a partner.
  expect(r.queryByTestId("workout-rating-notes")).toBeNull();
  expect(rawTextOutsideText(r)).toEqual([]);
  await rate(r, 6, "Next: Sam");
  // Nothing is saved until the last person is done.
  expect(mockStorage.getActiveSession(ME)).not.toBeNull();
  await press(r, "I’m Sam, rate my workout");
  await rate(r, 9, "Submit Workout");
  expect(mockStorage.getActiveSession(ME)).toBeNull();
  expect(ratings()).toEqual([6, 9]);
  expect(JSON.stringify(sent())).not.toContain("Mine only");
  expect(store.getState().live).toBeNull();
  expect(mockSync).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).toHaveBeenCalledWith({
    pathname: "/(app)/session/summary",
    params: {
      rating: "7",
      together: JSON.stringify({
        self: "",
        names: ["Jo Hart", "Sam Patel"],
        connection: "One phone",
      }),
    },
  });
});

it("draws a person icon for me when this phone has no name for me, never a Y for You (PER-256)", async () => {
  await logged([jo]);
  const r = await mount();
  expect(r.getByText("You")).toBeTruthy();
  expect(r.getByTestId("together-avatar-icon")).toBeTruthy();
  expect(r.queryByText("Y")).toBeNull();
  expect(r.getByText("JH")).toBeTruthy();
});

it("sends no rating for a partner who skips, from either step", async () => {
  await logged();
  const r = await mount();
  await rate(r, 7, "Next: Jo’s rating");
  await press(r, "Skip Jo’s rating");
  await press(r, "I’m Sam, rate my workout");
  await press(r, "Skip");
  expect(ratings()).toEqual([null, null]);
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
});

it("steps Back a person at a time, keeping what each chose", async () => {
  await logged();
  const r = await mount();
  await rate(r, 7, "Next: Jo’s rating");
  await press(r, "I’m Jo, rate my workout");
  await rate(r, 4, "Next: Sam");
  const back = () => act(async () => void hardwareBack());
  await back();
  expect(r.getByText("Jo’s rating")).toBeTruthy();
  expect(r.getByText("Easy")).toBeTruthy();
  await back();
  expect(r.getByText("Pass the phone to Jo")).toBeTruthy();
  await back();
  expect(r.getByText("Save your workout")).toBeTruthy();
  await press(r, "Next: Jo’s rating");
  await press(r, "I’m Jo, rate my workout");
  await press(r, "Next: Sam");
  await press(r, "Skip Sam’s rating");
  expect(ratings()).toEqual([4, null]);
});

it("Back from my own rating returns to the workout", async () => {
  await logged();
  await mount();
  await act(async () => void hardwareBack());
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

it("goes nowhere on Back while it's saving", async () => {
  await logged([jo]);
  const r = await mount();
  await rate(r, 5, "Next: Jo’s rating");
  await act(async () => {
    fireEvent.press(r.getByText("Skip Jo’s rating"));
    await Promise.resolve();
    await Promise.resolve();
    hardwareBack();
  });
  await flush();
  expect(mockRouter.back).not.toHaveBeenCalled();
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  expect(store.getState().sent).toHaveLength(1);
});

it("steps Back from the second hand-over to the first rating", async () => {
  await logged();
  const r = await mount();
  await rate(r, 7, "Next: Jo’s rating");
  await press(r, "Skip Jo’s rating");
  fireEvent.press(r.getByText("I’m Sam, rate my workout"));
  await act(async () => void hardwareBack());
  await act(async () => void hardwareBack());
  expect(r.getByText("Jo’s rating")).toBeTruthy();
});

it("shows nothing until someone is signed in", async () => {
  mockUser = null;
  const r = await mount();
  expect(r.queryByText("Shipped rating")).toBeNull();
  expect(r.queryByTestId("workout-rating-screen")).toBeNull();
});

it("leaves out a partner with nothing logged", async () => {
  await logged([sam], [kemi]);
  const r = await mount();
  expect(r.queryByText("Kemi Obi")).toBeNull();
  await rate(r, 5, "Next: Sam’s rating");
  expect(r.getByText("Partner 1 of 1")).toBeTruthy();
  await press(r, "Skip Sam’s rating");
  expect(sent().partners.map((p) => p.userId)).toEqual([sam.userId]);
});

it("saves once however fast the last button is tapped", async () => {
  await logged([jo]);
  const r = await mount();
  await rate(r, 5, "Next: Jo’s rating");
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const skip = r.getByText("Skip Jo’s rating");
  await act(async () => {
    fireEvent.press(skip);
    fireEvent.press(skip);
  });
  await flush();
  expect(alert).not.toHaveBeenCalled();
  expect(mockSync).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  expect(store.getState().sent).toHaveLength(1);
});

it("sends nothing when my own workout couldn't be saved, and lets me try again", async () => {
  await logged([jo]);
  const r = await mount();
  await rate(r, 5, "Next: Jo’s rating");
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const open = jest
    .spyOn(mockStorage, "getActiveSession")
    .mockReturnValue(null);
  await press(r, "Skip Jo’s rating");
  expect(alert).toHaveBeenCalledWith(
    "Workout kept on this device",
    expect.any(String),
    expect.any(Array),
    expect.any(Object),
  );
  expect(store.getState().sent).toEqual([]);
  expect(store.getState().live!.finishingAt).toBeUndefined();
  open.mockRestore();
  await press(r, "Skip Jo’s rating");
  expect(store.getState().sent).toHaveLength(1);
});

it("picks up my rating and Jo's after a restart", async () => {
  await logged();
  let r = await mount();
  await rate(r, 7, "Next: Jo’s rating");
  await press(r, "I’m Jo, rate my workout");
  await rate(r, 4, "Next: Sam");
  r.unmount();
  store.getState().reset();
  r = await mount();
  for (const button of [
    "Next: Jo’s rating",
    "I’m Jo, rate my workout",
    "Next: Sam",
    "Skip Sam’s rating",
  ])
    await press(r, button);
  expect(ratings()).toEqual([4, null]);
  expect(mockRouter.replace.mock.calls[0][0].params.rating).toBe("7");
});

describe("the shipped rating screen", () => {
  it("is used when no partner has a logged set", async () => {
    await logged([], [jo]);
    expect((await mount()).getByText("Shipped rating")).toBeTruthy();
  });
  it("is used for any other workout", async () => {
    mockStorage.cacheActiveSession(ME, ownSession({ id: "another" }));
    expect((await mount()).getByText("Shipped rating")).toBeTruthy();
  });
  it("still opens when this phone's record can't be read", async () => {
    await logged();
    store.getState().reset();
    (AsyncStorage.getItem as jest.Mock).mockRejectedValue(new Error("disk"));
    expect((await mount()).getByText("Shipped rating")).toBeTruthy();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  });
});

it("shows another account nothing of this one's", async () => {
  await logged();
  const r = await mount();
  mockUser = "other";
  r.rerender(<RateWorkoutContainer />);
  await flush();
  expect(r.queryByText(/Jo|Sam/)).toBeNull();
  expect(onePhoneSessionKey("other")).not.toBe(onePhoneSessionKey(ME));
});
