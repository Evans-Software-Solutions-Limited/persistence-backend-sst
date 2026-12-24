import { setCurrentLanguage, t } from "@persistence/i18n";
import React from "react";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
  settleDelay,
} from "../../../../../__tests__/test-utils";
import { SHEET_SLIDE_MS } from "../../../../../__tests__/closing-sheet-mock";
import {
  BottomSheet,
  CLOSE_SETTLE_MAX_MS,
} from "@/ui/components/foundation/BottomSheet";
import { useOnePhoneWaitingStore } from "@/state/one-phone-waiting";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import {
  at,
  fakeApi,
  HISTORY,
  ME,
  ok,
  refuse,
  SENDER,
  settledDetail,
  SETS,
  waitingDetail,
  WORKOUT,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { OverlapSheet } from "@/ui/presenters/onePhone/SentWorkoutSheets";
import { SentWorkoutContainer } from "../SentWorkoutContainer";

let mockUser: string | null = ME;
let mockParams: { id?: string | string[] } = {};
let mockApi: ReturnType<typeof fakeApi> | undefined;
let mockUnit: "kg" | "lb" = "kg";
let mockFocus: (() => void) | undefined;
let mockKeys = 0;
const mockUpgrade = jest.fn();
const mockInvalidate = jest.fn();
jest.mock("@gorhom/bottom-sheet", () =>
  jest
    .requireActual("../../../../../__tests__/closing-sheet-mock")
    .closingSheetMock(),
);
jest.mock("expo-crypto", () => ({ randomUUID: () => `key-${++mockKeys}` }));
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
    jest.requireActual("react").useEffect(cb, [cb]);
  },
  useLocalSearchParams: () => mockParams,
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    dismissTo: jest.fn(),
  },
}));
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    api: { onePhone: mockApi },
    storage: { invalidateDashboard: mockInvalidate },
  }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({ payload: { profile: { weightUnit: mockUnit } } }),
}));
jest.mock("@/ui/hooks/useTogetherGate", () => ({
  useTogetherGate: () => ({ onUpgrade: mockUpgrade }),
}));
const { router } = jest.requireMock("expo-router");

afterEach(() => jest.useRealTimers());

beforeEach(() => {
  jest.clearAllMocks();
  useOnePhoneWaitingStore.getState().reset();
  mockUser = ME;
  mockParams = { id: WORKOUT };
  mockUnit = "kg";
  mockApi = fakeApi();
  router.canGoBack.mockReturnValue(true);
});
type View = ReturnType<typeof renderWithTheme>;
async function open(): Promise<View> {
  await useOnePhoneWaitingStore.getState().load(ME, mockApi!);
  const r = renderWithTheme(<SentWorkoutContainer />);
  await waitFor(() => expect(r.queryByText("Loading…")).toBeNull());
  return r;
}
const press = (r: View, testID: string) =>
  act(async () => void fireEvent.press(r.getByTestId(testID)));
const type = (r: View, label: string, text: string) =>
  act(async () => void fireEvent.changeText(r.getByLabelText(label), text));
const sheetOpen = (r: View, testID: string) =>
  r.UNSAFE_getAllByType(BottomSheet).find((s) => s.props.testID === testID)!
    .props.visible;
const waitingCount = () => useOnePhoneWaitingStore.getState().items.length;
const wentToTogether = () => {
  expect(router.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/train");
  expect(useTrainSegment.getState().segment).toBe("Together");
};

it("shows the whole workout and saves it once, with corrections (P6)", async () => {
  const r = await open();
  expect(r.getByText("Bradley logged this with you on one phone")).toBeTruthy();
  expect(r.getByText("Lower Body B")).toBeTruthy();
  expect(r.getByText("52:08")).toBeTruthy();
  expect(r.getByText("1,495")).toBeTruthy();
  expect(r.getByText("Your effort · Moderate")).toBeTruthy();
  expect(r.getByText("You rated this on Bradley’s phone")).toBeTruthy();
  expect(r.queryByText("Edited by you")).toBeNull();
  expect(rawTextOutsideText(r)).toEqual([]);

  await type(r, "Back Squat, set 2, kg", "75");
  expect(r.getAllByText("Edited by you")).toHaveLength(1);
  expect(r.getByText("1,510")).toBeTruthy();

  let answer!: (v: unknown) => void;
  mockApi!.accept.mockReturnValue(new Promise((d) => (answer = d)) as never);
  await act(async () => {
    fireEvent.press(r.getByTestId("sent-workout-save"));
    fireEvent.press(r.getByTestId("sent-workout-save"));
  });
  expect(mockApi!.accept).toHaveBeenCalledTimes(1);
  const [id, , body] = mockApi!.accept.mock.calls[0];
  expect(id).toBe(WORKOUT);
  expect(body.ratings).toEqual({ difficultyRanking: 6, overallRpe: 6 });
  const sets = body.execution.exercises.flatMap((e) => e.sets);
  expect(sets.find((s) => s.setId === SETS[1])).toMatchObject({
    weightKg: 75,
    reps: 6,
  });
  expect(sets.find((s) => s.setId === SETS[0])!.weightKg).toBe(70);

  expect(waitingCount()).toBe(1);
  await act(async () =>
    answer(
      ok({
        id: WORKOUT,
        status: "saved",
        historyId: HISTORY,
        offerPreviousNumbers: false,
      }),
    ),
  );
  expect(r.getByText("Saved to your history")).toBeTruthy();
  expect(waitingCount()).toBe(0);
  expect(mockInvalidate).toHaveBeenCalledWith(ME);
  fireEvent.press(r.getByText("Back to Together"));
  wentToTogether();
});

it("offline: keeps the corrections, and tries again with the same key", async () => {
  const r = await open();
  await type(r, "Back Squat, set 1, reps", "9");
  mockApi!.accept.mockResolvedValue(refuse(undefined, "network"));
  await press(r, "sent-workout-save");
  expect(r.getByText(/Your changes are still here/)).toBeTruthy();
  expect(r.getByLabelText("Back Squat, set 1, reps").props.value).toBe("9");
  expect(waitingCount()).toBe(1);
  mockApi!.accept.mockRejectedValueOnce(new Error("gone"));
  await press(r, "sent-workout-save");
  await type(r, "Back Squat, set 1, reps", "10");
  await press(r, "sent-workout-save");
  const keys = mockApi!.accept.mock.calls.map((c) => c[1]);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

it("holds a set the server would refuse, on its own row", async () => {
  const r = await open();
  await type(r, "Back Squat, set 1, reps", "8.5");
  await press(r, "sent-workout-save");
  expect(
    r.getByText("Reps must be a whole number, up to 10,000."),
  ).toBeTruthy();
  expect(mockApi!.accept).not.toHaveBeenCalled();
});

it("changes the effort in a sheet (P7)", async () => {
  const r = await open();
  fireEvent.press(r.getByLabelText("Change your effort"));
  expect(sheetOpen(r, "sent-workout-effort-sheet")).toBe(true);
  expect(
    r.getByText(
      "You rated 6 on Bradley’s phone. Change it if it felt different.",
    ),
  ).toBeTruthy();
  fireEvent.press(r.getByTestId("workout-rating-9"));
  fireEvent.press(r.getByText("Use 9"));
  expect(sheetOpen(r, "sent-workout-effort-sheet")).toBe(false);
  expect(r.getByText("Your effort · Extremely Hard")).toBeTruthy();
  expect(r.getByText("Edited by you")).toBeTruthy();
  await press(r, "sent-workout-save");
  expect(mockApi!.accept.mock.calls[0][2].ratings).toEqual({
    difficultyRanking: 9,
    overallRpe: 9,
  });
});

it("chooses no effort for someone who skipped it", async () => {
  const detail = waitingDetail();
  detail.workout.ratings = { difficultyRanking: null, overallRpe: null };
  mockApi!.read.mockResolvedValue(ok(detail));
  const r = await open();
  expect(r.queryByTestId("sent-workout-effort")).toBeNull();
  expect(r.queryByText(/You rated/)).toBeNull();
  await press(r, "sent-workout-save");
  expect(mockApi!.accept.mock.calls[0][2].ratings).toEqual({
    difficultyRanking: null,
    overallRpe: null,
  });
});

describe("a workout at the same time (P8)", () => {
  const overlap = {
    historyId: HISTORY,
    name: "Legs",
    startedAt: at(17, 18, 10),
    completedAt: at(17, 18, 50),
    exerciseCount: 4,
    volumeKg: 5120,
  };
  beforeEach(() =>
    mockApi!.read.mockResolvedValue(ok(waitingDetail({ overlap }))),
  );

  it("counts one exercise as one, in pounds for someone who uses them", async () => {
    mockUnit = "lb";
    mockApi!.read.mockResolvedValue(
      ok(waitingDetail({ overlap: { ...overlap, exerciseCount: 1 } })),
    );
    const r = await open();
    await press(r, "sent-workout-save");
    expect(
      r.getByText(/Your workout · 1 exercise · 11,28[78].* lb/),
    ).toBeTruthy();
  });
  it("warns first, then saves", async () => {
    const r = await open();
    await press(r, "sent-workout-save");
    expect(mockApi!.accept).not.toHaveBeenCalled();
    expect(sheetOpen(r, "sent-workout-overlap-sheet")).toBe(true);
    expect(
      r.getByText(
        "Legs on your own phone, Thu 18:10–18:50, overlaps this one. Saving both may count the same training twice.",
      ),
    ).toBeTruthy();
    expect(r.getByText("Your workout · 4 exercises · 5,120 kg")).toBeTruthy();
    expect(rawTextOutsideText(r)).toEqual([]);
    await press(r, "sent-workout-save-anyway");
    expect(mockApi!.accept).toHaveBeenCalledTimes(1);
  });
  it("keeps the Don’t save question open while the first sheet slides away", async () => {
    const r = await open();
    const slide = () =>
      act(() => new Promise<void>((d) => setTimeout(d, SHEET_SLIDE_MS * 1.5)));
    await press(r, "sent-workout-save");
    // The sheet's own button, not the page's.
    await act(
      async () =>
        void fireEvent.press(
          within(r.getByTestId("sent-workout-overlap-sheet")).getByText(
            "Don’t save",
          ),
        ),
    );
    await slide();
    expect(sheetOpen(r, "sent-workout-overlap-sheet")).toBe(false);
    expect(sheetOpen(r, "sent-workout-decline-sheet")).toBe(true);
    // A swipe still closes it.
    await act(async () =>
      fireEvent.press(r.getAllByTestId("sheet-swipe-down").at(-1)!),
    );
    await slide();
    expect(sheetOpen(r, "sent-workout-decline-sheet")).toBe(false);
    expect(mockApi!.decline).not.toHaveBeenCalled();
  });
  it("can be left alone, or not saved", async () => {
    jest.useFakeTimers();
    const r = await open();
    await press(r, "sent-workout-save");
    await act(async () => r.UNSAFE_getByType(OverlapSheet).props.onClose());
    expect(sheetOpen(r, "sent-workout-overlap-sheet")).toBe(false);
    await press(r, "sent-workout-save");
    await act(async () => r.UNSAFE_getByType(OverlapSheet).props.onDecline());
    expect(sheetOpen(r, "sent-workout-overlap-sheet")).toBe(false);
    expect(sheetOpen(r, "sent-workout-decline-sheet")).toBe(true);
    expect(mockApi!.accept).not.toHaveBeenCalled();
    await settleDelay(CLOSE_SETTLE_MAX_MS);
  });
});

describe("previous numbers, after the first save (P9)", () => {
  const saved = async () => {
    mockApi!.accept.mockResolvedValue(
      ok({
        id: WORKOUT,
        status: "saved",
        historyId: HISTORY,
        offerPreviousNumbers: true,
      }),
    );
    const r = await open();
    await press(r, "sent-workout-save");
    expect(
      r.getByText("Show Bradley your previous numbers next time?"),
    ).toBeTruthy();
    expect(rawTextOutsideText(r)).toEqual([]);
    return r;
  };
  it("turns them on only when chosen", async () => {
    const r = await saved();
    expect(mockApi!.setPreviousNumbers).not.toHaveBeenCalled();
    mockApi!.setPreviousNumbers.mockResolvedValueOnce(
      refuse(undefined, "network"),
    );
    await act(
      async () => void fireEvent.press(r.getByText("Show my previous numbers")),
    );
    expect(r.getByText(/Could not change that/)).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
    await act(
      async () => void fireEvent.press(r.getByText("Show my previous numbers")),
    );
    expect(mockApi!.setPreviousNumbers).toHaveBeenLastCalledWith(
      SENDER,
      expect.any(String),
      true,
    );
    wentToTogether();
  });

  it("left while turning them on: doesn't leave the page opened next", async () => {
    const r = await saved();
    let land!: (v: unknown) => void;
    mockApi!.setPreviousNumbers.mockReturnValueOnce(
      new Promise((d) => (land = d)) as never,
    );
    fireEvent.press(r.getByText("Show my previous numbers"));
    r.unmount();
    await act(async () => land(ok(undefined)));
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
  it("leaves them off on Not now", async () => {
    const r = await saved();
    fireEvent.press(r.getByText("Not now"));
    expect(mockApi!.setPreviousNumbers).not.toHaveBeenCalled();
    wentToTogether();
  });
});

describe("ended access (P10)", () => {
  it("can be read and changed, and saves after subscribing", async () => {
    mockApi!.read.mockResolvedValueOnce(ok(waitingDetail({ canSave: false })));
    const r = await open();
    expect(r.getByText(/Your Train together access has ended/)).toBeTruthy();
    expect(r.queryByText("Accept and save")).toBeNull();
    await type(r, "Back Squat, set 1, reps", "9");
    await press(r, "sent-workout-subscribe");
    expect(mockUpgrade).toHaveBeenCalled();
    await act(async () => mockFocus!());
    expect(r.queryByText(/access has ended/)).toBeNull();
    expect(r.getByLabelText("Back Squat, set 1, reps").props.value).toBe("9");
    await press(r, "sent-workout-save");
    expect(mockApi!.accept).toHaveBeenCalledTimes(1);
  });
  it("is noticed when it ends while reading", async () => {
    const r = await open();
    mockApi!.accept.mockResolvedValue(refuse("PAID_REQUIRED"));
    await press(r, "sent-workout-save");
    expect(r.getByText("Subscribe to save")).toBeTruthy();
    expect(waitingCount()).toBe(1);
  });
});

describe("not saving (P11, P12)", () => {
  it("asks once, then says what the sender sees", async () => {
    const r = await open();
    await press(r, "sent-workout-decline");
    expect(mockApi!.decline).not.toHaveBeenCalled();
    expect(
      r.getByText(
        "It’s removed from your list and never added to your history. Bradley sees that you didn’t save it.",
      ),
    ).toBeTruthy();
    fireEvent.press(r.getByText("Keep it"));
    expect(sheetOpen(r, "sent-workout-decline-sheet")).toBe(false);
    await press(r, "sent-workout-decline");
    await press(r, "sent-workout-confirm-decline");
    expect(mockApi!.decline).toHaveBeenCalledTimes(1);
    expect(r.getByText("Not saved")).toBeTruthy();
    expect(
      r.getByText(
        "Lower Body B won’t be added to your history. Bradley sees it as not saved.",
      ),
    ).toBeTruthy();
    expect(rawTextOutsideText(r)).toEqual([]);
    expect(waitingCount()).toBe(0);
  });
  it("offline: stays, and tries again with the same key", async () => {
    const r = await open();
    mockApi!.decline.mockResolvedValueOnce(refuse(undefined, "network"));
    await press(r, "sent-workout-decline");
    await press(r, "sent-workout-confirm-decline");
    expect(r.getByText(/Could not confirm that/)).toBeTruthy();
    expect(waitingCount()).toBe(1);
    await press(r, "sent-workout-confirm-decline");
    const keys = mockApi!.decline.mock.calls.map((c) => c[1]);
    expect(keys[1]).toBe(keys[0]);
    expect(r.getByText("Not saved")).toBeTruthy();
  });
});

describe("refusals", () => {
  it("says so when it expired while open (P13)", async () => {
    const r = await open();
    mockApi!.accept.mockResolvedValue(refuse("WORKOUT_EXPIRED"));
    await press(r, "sent-workout-save");
    expect(r.getByText("This workout was removed")).toBeTruthy();
    expect(
      r.getByText(
        "Bradley’s Lower Body B waited 2 days and wasn’t saved. Bradley’s own workout isn’t affected.",
      ),
    ).toBeTruthy();
    expect(waitingCount()).toBe(0);
  });
  it("shows how it was settled on another phone", async () => {
    const r = await open();
    mockApi!.accept.mockResolvedValue(refuse("NOT_WAITING"));
    mockApi!.read.mockResolvedValue(ok(settledDetail("not_saved")));
    await press(r, "sent-workout-save");
    expect(r.getByText("Not saved")).toBeTruthy();
  });
  it("drops a workout that was taken away", async () => {
    const r = await open();
    mockApi!.accept.mockResolvedValue(refuse("NOT_FOUND"));
    await press(r, "sent-workout-save");
    expect(r.getByText("This workout was removed")).toBeTruthy();
    expect(r.queryByText(/waited 2 days/)).toBeNull();
  });
  it("has nothing to save without a completed set", async () => {
    const r = await open();
    mockApi!.accept.mockResolvedValue(refuse("EMPTY_WORKOUT"));
    await press(r, "sent-workout-save");
    expect(r.getByText("There are no completed sets to save.")).toBeTruthy();
  });
});

it.each([
  ["saved", "Saved to your history"],
  ["not_saved", "Not saved"],
  ["expired", "This workout was removed"],
] as const)(
  "opens an old notification of a %s workout",
  async (status, text) => {
    mockApi!.read.mockResolvedValue(ok(settledDetail(status)));
    const r = await open();
    expect(r.getByText(text)).toBeTruthy();
    expect(waitingCount()).toBe(0);
    expect(rawTextOutsideText(r)).toEqual([]);
  },
);

it("offers another try when it can't be read, and says when it's gone", async () => {
  mockApi!.read.mockRejectedValueOnce(new Error("offline"));
  const r = await open();
  expect(r.getByText(/Could not load this workout/)).toBeTruthy();
  mockApi!.read.mockResolvedValue(refuse("NOT_FOUND"));
  await act(async () => void fireEvent.press(r.getByText("Try again")));
  expect(r.getByText("This workout was removed")).toBeTruthy();
});

it("keeps what is open when a later read fails", async () => {
  const r = await open();
  mockApi!.read.mockResolvedValue(refuse(undefined, "network"));
  await act(async () => mockFocus!());
  expect(r.getByText("Accept and save")).toBeTruthy();
});

it("shows and saves pounds for someone who uses them", async () => {
  mockUnit = "lb";
  const r = await open();
  expect(r.getByLabelText("Back Squat, set 1, lb").props.value).toBe("154.3");
  expect(r.getByText("Lb volume")).toBeTruthy();
  await press(r, "sent-workout-save");
  const sent = mockApi!.accept.mock.calls[0][2].execution;
  expect(sent).toEqual(waitingDetail().workout.execution);
});

describe.each([
  ["en", "de", "1.125", "1,125"],
  ["de", "en", "1,125", "1.125"],
] as const)(
  "the language changes from %s to %s while reviewing (PER-246)",
  (from, to, before, after) => {
    /** What the weight cell is called in the language on screen. */
    const weightLabel = () =>
      t("together:review.weightLabel", {
        exercise: "Back Squat",
        number: 1,
        unit: "kg",
      });
    afterEach(() => act(async () => setCurrentLanguage("en")));

    it("saves an untouched weight exactly, and marks only what was edited", async () => {
      setCurrentLanguage(from);
      const detail = waitingDetail();
      const sent = detail.workout.execution.exercises
        .flatMap((e) => e.sets)
        .find((x) => x.setId === SETS[0])!;
      sent.weightKg = 1.125;
      mockApi!.read.mockResolvedValue(ok(detail));
      const r = await open();
      const weight = () => r.getByLabelText(weightLabel());
      expect(weight().props.value).toBe(before);
      await act(async () => setCurrentLanguage(to));
      expect(weight().props.value).toBe(after);
      expect(r.queryByText(t("together:review.edited"))).toBeNull();
      await type(
        r,
        t("together:review.repsLabel", { exercise: "Back Squat", number: 2 }),
        "7",
      );
      expect(r.getAllByText(t("together:review.edited"))).toHaveLength(1);
      await press(r, "sent-workout-save");
      const sets = mockApi!.accept.mock.calls[0][2].execution.exercises.flatMap(
        (e) => e.sets,
      );
      expect(sets.find((x) => x.setId === SETS[0])!.weightKg).toBe(1.125);
      expect(sets.find((x) => x.setId === SETS[1])!.reps).toBe(7);
    });

    it("keeps a corrected weight, still marked as edited", async () => {
      setCurrentLanguage(from);
      const r = await open();
      await type(r, weightLabel(), before);
      await act(async () => setCurrentLanguage(to));
      expect(r.getByLabelText(weightLabel()).props.value).toBe(after);
      expect(r.getAllByText(t("together:review.edited"))).toHaveLength(1);
      await press(r, "sent-workout-save");
      const sets = mockApi!.accept.mock.calls[0][2].execution.exercises.flatMap(
        (e) => e.sets,
      );
      expect(sets.find((x) => x.setId === SETS[0])!.weightKg).toBeCloseTo(1.13);
    });
  },
);

it("never shows one account's workout or edits to the next", async () => {
  const r = await open();
  await type(r, "Back Squat, set 1, reps", "99");
  mockUser = "55555555-1111-4111-8111-111111111111";
  mockApi!.read.mockReturnValue(new Promise(() => {}) as never);
  r.rerender(<SentWorkoutContainer />);
  expect(r.queryByText("Lower Body B")).toBeNull();
  expect(r.getByText("Loading…")).toBeTruthy();
});

it("goes back, or to Together when opened from outside", async () => {
  const r = await open();
  fireEvent.press(r.getByLabelText("Back to Together"));
  expect(router.back).toHaveBeenCalled();
  router.canGoBack.mockReturnValue(false);
  fireEvent.press(r.getByLabelText("Back to Together"));
  wentToTogether();
});

it("shows nothing of a workout without an id, an account or the port", () => {
  mockParams = { id: ["a", "b"] };
  const r = renderWithTheme(<SentWorkoutContainer />);
  expect(r.getByText("This workout was removed")).toBeTruthy();
  mockParams = { id: WORKOUT };
  mockUser = null;
  r.rerender(<SentWorkoutContainer />);
  expect(r.getByText("This workout was removed")).toBeTruthy();
});

it("lights a cell while it is being typed in", async () => {
  const r = await open();
  const cell = () => r.getByLabelText("Back Squat, set 1, reps");
  const edge = () => JSON.stringify(cell().props.style);
  const quiet = edge();
  fireEvent(cell(), "focus");
  expect(edge()).not.toBe(quiet);
  fireEvent(cell(), "blur");
  expect(edge()).toBe(quiet);
});

it("shows a deleted account and an unnamed exercise without a blank", async () => {
  const detail = waitingDetail({ sender: null });
  detail.workout.exercises = {};
  mockApi!.read.mockResolvedValue(ok(detail));
  const r = await open();
  expect(
    r.getByText("Training partner logged this with you on one phone"),
  ).toBeTruthy();
  expect(r.getAllByText("Exercise")).toHaveLength(2);
});

it("lets someone who skipped the rating choose one, starting at 1", async () => {
  const detail = waitingDetail();
  detail.workout.ratings = { difficultyRanking: null, overallRpe: null };
  mockApi!.read.mockResolvedValue(ok(detail));
  const r = await open();
  fireEvent.press(r.getByLabelText("Change your effort"));
  fireEvent.press(r.getByText("Use 1"));
  await press(r, "sent-workout-save");
  expect(mockApi!.accept.mock.calls[0][2].ratings).toEqual({
    difficultyRanking: 1,
    overallRpe: 1,
  });
});

it("leaves the next account alone when a save lands after a switch", async () => {
  const r = await open();
  let answer!: (v: unknown) => void;
  mockApi!.accept.mockReturnValue(new Promise((d) => (answer = d)) as never);
  await press(r, "sent-workout-save");
  const next = "55555555-1111-4111-8111-111111111111";
  mockUser = next;
  await useOnePhoneWaitingStore.getState().load(next, mockApi!);
  r.rerender(<SentWorkoutContainer />);
  await act(async () =>
    answer(
      ok({
        id: WORKOUT,
        status: "saved",
        historyId: HISTORY,
        offerPreviousNumbers: true,
      }),
    ),
  );
  expect(r.queryByText(/Saved to your history/)).toBeNull();
  expect(waitingCount()).toBe(1);
});
