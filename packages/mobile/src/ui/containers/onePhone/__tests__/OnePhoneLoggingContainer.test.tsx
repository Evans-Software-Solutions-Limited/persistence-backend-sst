import React from "react";
import { View } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import {
  choosePartners,
  startOnePhone,
} from "@/domain/services/onePhoneSession";
import { useOnePhoneSessionStore as store } from "@/state/one-phone-session";
import {
  at,
  fakeApi,
  HINGE,
  jo,
  ME,
  mintUuid,
  ok,
  ownSession,
  refuse,
  sam,
  SQUAT,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import {
  OnePhoneLoggingContainer,
  repsText,
} from "../OnePhoneLoggingContainer";

let mockOnline = true;
let mockIds = 0;
const mockPush = jest.fn();
const mockOnePhone = fakeApi();
let mockName: string | null = "Bradley Evans";
const mockAdapters = {
  api: { onePhone: mockOnePhone },
  storage: {
    getCachedProfilePage: () => ({
      payload: { profile: { fullName: mockName, avatarUrl: null } },
    }),
  },
};
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    `80000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => mockAdapters,
}));
jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockOnline,
}));

const targets = {
  e1: { targetRepsMin: 8, targetRepsMax: 10 },
  e2: { targetSetReps: ["8–10", "10"] },
};
function Screen({ session = ownSession() }) {
  const live = store((s) => s.live);
  return live ? (
    <OnePhoneLoggingContainer
      userId={ME}
      live={live}
      session={session}
      targets={targets}
    >
      {(row, partner) => (
        <View>
          {row}
          {partner ?? <View testID="own-sets" />}
        </View>
      )}
    </OnePhoneLoggingContainer>
  ) : null;
}
const flush = () => act(async () => {});
async function mount() {
  const r = renderWithTheme(<Screen />);
  await flush();
  return r;
}
type Rendered = Awaited<ReturnType<typeof mount>>;
const show = async (r: Rendered, name: string) => {
  fireEvent.press(r.getByRole("tab", { name: `Show ${name}’s workout` }));
  await flush();
};
const partner = (who: { userId: string }) =>
  store.getState().live!.partners.find((p) => p.userId === who.userId)!;
const planOf = (exerciseId: string) =>
  store.getState().live!.exercises.find((e) => e.exerciseId === exerciseId)!
    .planExerciseId;

beforeEach(async () => {
  jest.clearAllMocks();
  mockOnline = true;
  mockName = "Bradley Evans";
  store.getState().reset();
  await store.getState().load(ME);
  await store
    .getState()
    .begin(ME, startOnePhone(ownSession(), [jo, sam], mintUuid));
  mockOnePhone.previousValues.mockImplementation((async (ownerId: string) =>
    ok({
      ownerId,
      values: [
        {
          exerciseId: SQUAT,
          setNumber: 1,
          weightKg: 65,
          reps: 9,
          recordedAt: at(10, 9),
        },
      ],
    })) as never);
});

it("opens on my own workout, with everyone on the strip", async () => {
  const r = await mount();
  expect(r.getByTestId("own-sets")).toBeTruthy();
  expect(r.getByText("One phone · 3 people")).toBeTruthy();
  expect(
    r.getByRole("tab", { name: "Show my workout" }).props.accessibilityState
      .selected,
  ).toBe(true);
  // Initials are the athlete's own, never "Me".
  expect(r.getByText("BE")).toBeTruthy();
  fireEvent.press(r.getByText("Partners"));
  expect(mockPush).toHaveBeenCalledWith("/(app)/together/one-phone");
  expect(rawTextOutsideText(r)).toEqual([]);
});

it("draws a person icon for me when this phone has no name for me (PER-256)", async () => {
  mockName = null;
  const r = await mount();
  expect(r.getByTestId("together-avatar-icon")).toBeTruthy();
  expect(r.queryByText("Y")).toBeNull();
  expect(r.getByText("JH")).toBeTruthy();
});

it("logs a partner's sets on this phone as they're typed, for that partner only", async () => {
  const r = await mount();
  await show(r, "Sam Patel");
  expect(r.getByText("Sam’s sets · 2 sets · 8–10 reps")).toBeTruthy();
  expect(r.getByText("Sam’s sets · 1 set · 8–10, 10 reps")).toBeTruthy();
  expect(
    r.getByText(
      "Sam hasn’t shared previous numbers with you, so Prev is empty.",
    ),
  ).toBeTruthy();
  expect(r.queryByText(/changes Sam’s record/)).toBeNull();
  const first = partner(sam).rows[planOf(SQUAT)]![0]!.setId;
  const field = (name: string) =>
    r
      .getByTestId(`set-logger-${first}`)
      .findAll(
        (n) =>
          typeof n.type === "string" &&
          String(n.props.testID ?? "").includes(name) &&
          !!n.props.onChangeText,
      )[0]!;
  fireEvent.changeText(field("reps"), "10");
  await flush();
  expect(partner(sam).rows[planOf(SQUAT)]![0]).toMatchObject({
    reps: 10,
    weightKg: null,
  });
  fireEvent.changeText(field("weight"), "42.5");
  await flush();
  expect(partner(sam).rows[planOf(SQUAT)]![0]).toMatchObject({
    reps: 10,
    weightKg: 42.5,
  });
  expect(partner(jo).rows[planOf(SQUAT)]![0]!.reps).toBeNull();
  expect(rawTextOutsideText(r)).toEqual([]);
});

it("adds a set for a partner", async () => {
  const r = await mount();
  await show(r, "Sam Patel");
  fireEvent.press(r.getAllByText(/add set/i)[0]!);
  await flush();
  expect(partner(sam).rows[planOf(SQUAT)]).toHaveLength(3);
});

it("reads previous numbers only from who shares them, for this workout's exercises, once", async () => {
  const r = await mount();
  expect(mockOnePhone.previousValues.mock.calls).toEqual([
    [jo.userId, [SQUAT, HINGE]],
  ]);
  await show(r, "Jo Hart");
  expect(r.getByText(/9 reps/)).toBeTruthy();
  expect(r.queryByText(/hasn’t shared previous numbers/)).toBeNull();
  r.rerender(<Screen session={ownSession({ name: "again" })} />);
  await flush();
  expect(mockOnePhone.previousValues).toHaveBeenCalledTimes(1);
});

it("waits for a connection to read them, and asks again after a fault", async () => {
  mockOnline = false;
  const r = await mount();
  expect(mockOnePhone.previousValues).not.toHaveBeenCalled();
  mockOnline = true;
  mockOnePhone.previousValues.mockResolvedValueOnce(refuse());
  r.rerender(<Screen />);
  await flush();
  expect(partner(jo).sharesPrevious).toBe(true);
  mockOnline = false;
  r.rerender(<Screen />);
  mockOnline = true;
  mockOnePhone.previousValues.mockRejectedValueOnce(new Error("lost"));
  r.rerender(<Screen />);
  await flush();
  expect(partner(jo).previous).toEqual([]);
});

it("drops numbers a partner stopped sharing", async () => {
  mockOnePhone.previousValues.mockResolvedValueOnce(refuse("FORBIDDEN"));
  const r = await mount();
  await show(r, "Jo Hart");
  expect(
    r.getByText(
      "Jo hasn’t shared previous numbers with you, so Prev is empty.",
    ),
  ).toBeTruthy();
});

it("follows my exercises, and goes back to mine when the partner on show is taken out", async () => {
  const r = await mount();
  await show(r, "Sam Patel");
  const session = ownSession();
  r.rerender(
    <Screen session={{ ...session, exercises: [session.exercises[0]!] }} />,
  );
  await flush();
  expect(store.getState().live!.exercises).toHaveLength(1);
  await act(async () =>
    store
      .getState()
      .update(ME, "local-1", (l) => choosePartners(l, [jo], mintUuid)),
  );
  expect(r.getByTestId("own-sets")).toBeTruthy();
  expect(r.getByText("One phone · 2 people")).toBeTruthy();
});

it("words the reps as the plan has them", () => {
  expect(repsText(undefined)).toBe("");
  expect(repsText({ targetRepsMin: 5, targetRepsMax: 5 })).toBe("5 reps");
  expect(repsText({ targetRepsMin: 5 })).toBe("5 reps");
});
