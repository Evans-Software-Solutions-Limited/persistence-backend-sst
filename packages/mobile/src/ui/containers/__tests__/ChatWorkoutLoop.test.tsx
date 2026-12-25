/**
 * PER-262: the chat and the workout editor together, both real. A coach opens
 * a client's question, changes the workout and comes back to the chat. The
 * client is told once: by the message when it's about a held change, or by the
 * change's own notification.
 */
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { Alert, View as RNView } from "react-native";
import { create } from "zustand";
import {
  clientWorkout,
  finishedWorkout,
} from "@/domain/models/__tests__/clientWorkoutFixtures";
import type { ChatLink } from "@/domain/models/chat";
import type { SavedClientWorkout } from "@/domain/models/clientWorkout";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import { useUserMode } from "@/state/user-mode";
import { ChatThreadContainer } from "@/ui/containers/ChatThreadContainer";
import { CoachQuickEditContainer } from "@/ui/containers/coachClients/CoachQuickEditContainer";
import { FinishedWorkoutContainer } from "@/ui/containers/coachClients/FinishedWorkoutContainer";
import { channel, chatHarness, ME, message } from "./chatTestKit";

type Screen = { pathname: string; params: Record<string, string> };
const CHAT: Screen = {
  pathname: "chat",
  params: { channelId: "coach-rel-1" },
};
/** The screens open, the last one in front; those behind stay mounted. */
const mockStack = create<{ screens: Screen[] }>(() => ({ screens: [CHAT] }));
const mockScreen = createContext<Screen & { inFront: boolean }>({
  ...CHAT,
  inFront: true,
});
const mockRouter = {
  push: (s: Screen) =>
    mockStack.setState(({ screens }) => ({ screens: [...screens, s] })),
  replace: (s: Screen) =>
    mockStack.setState(({ screens }) => ({
      screens: [...screens.slice(0, -1), s],
    })),
  back: () =>
    mockStack.setState(({ screens }) => ({ screens: screens.slice(0, -1) })),
  canGoBack: () => mockStack.getState().screens.length > 1,
};
const mockUse = { useContext, useEffect };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockUse.useContext(mockScreen).params,
  useNavigation: () => ({ setOptions: () => {} }),
  useFocusEffect: (run: () => void) => {
    const { inFront } = mockUse.useContext(mockScreen);
    mockUse.useEffect(() => (inFront ? run() : undefined), [inFront, run]);
  },
}));
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => ({ mine: { workouts: [] } }),
}));
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => ({ cache: { mine: [] } }),
}));
jest.mock("@/ui/hooks/useCoachForms", () => ({
  useCoachFormsLibrary: () => ({ data: undefined }),
}));
jest.mock("@/ui/components/workouts/AddExercisePopover", () => ({
  AddExercisePopover: () => null,
}));
jest.mock("@/ui/components/foundation/BottomSheet", () => {
  const { View: V } = jest.requireActual("react-native");
  return {
    BottomSheet: (p: {
      visible: boolean;
      children: ReactNode;
      footer?: ReactNode;
    }) =>
      p.visible ? (
        <V>
          {p.children}
          {p.footer}
        </V>
      ) : null,
  };
});

const PAGES: Record<string, () => ReactNode> = {
  chat: () => <ChatThreadContainer />,
  "/(app)/clients/[id]/quick-edit": () => <CoachQuickEditContainer />,
  "/(app)/clients/[id]/finished/[sessionId]": () => (
    <FinishedWorkoutContainer />
  ),
};
function Stack() {
  const screens = mockStack((s) => s.screens);
  return (
    <>
      {screens.map((s, i) => (
        <mockScreen.Provider
          key={`${i}:${s.pathname}`}
          value={{ ...s, inFront: i === screens.length - 1 }}
        >
          <RNView>{PAGES[s.pathname]?.()}</RNView>
        </mockScreen.Provider>
      ))}
    </>
  );
}

const CLIENT = "client-1";
const question: ChatLink = {
  kind: "workout",
  id: "w-ub",
  title: "Upper B",
  exercise: { id: "ex-curl", name: "Cable curl" },
};
const swapped: Partial<SavedClientWorkout> = {
  changeId: "chg-1",
  workoutId: "w-sam",
  name: "Upper B",
  changes: [
    {
      kind: "swapped",
      from: { exerciseId: "ex-curl", name: "Cable curl" },
      to: { exerciseId: "ex-db", name: "Incline DB curl" },
    },
  ],
};

async function open(
  link: ChatLink = question,
  from = CLIENT,
  read = clientWorkout(),
) {
  useUserMode.setState({ mode: "coach" });
  const h = chatHarness({ channels: [channel()] });
  h.chat.server.set("coach-rel-1", [
    message("q1", from, 5, {
      text: "Could do with a different curl.",
      attachments: [{ type: "link", link }],
    }),
  ]);
  h.api.clientWorkoutDetails.set("w-ub", read);
  h.api.clientFinishedWorkouts.set("s-1", finishedWorkout());
  h.api.savedClientWorkout = swapped;
  h.api.substitutes = {
    ...h.api.substitutes,
    best: [],
    others: [{ id: "ex-db", name: "Incline DB curl" }] as never,
  };
  const v = h.render(<Stack />);
  await act(async () => {});
  return { h, v };
}
type Open = Awaited<ReturnType<typeof open>>;
type View = Open["v"];
const press = (v: View, id: string) =>
  act(async () => {
    fireEvent.press(v.getByTestId(id));
  });
const swapCurl = async (v: View) => {
  await v.findByTestId("coach-quick-edit-row-1-swap");
  await act(async () => {});
  await press(v, "coach-quick-edit-row-1-swap");
  await waitFor(() => v.getByTestId("swap-exercise-ex-db"));
  await press(v, "swap-exercise-ex-db");
  await press(v, "swap-exercise-confirm");
};
const save = async (v: View) => {
  await press(v, "coach-quick-edit-save");
  await press(v, "save-change-save");
};
const inFront = () => mockStack.getState().screens.at(-1)!.pathname;
const typed = (v: View) => v.getByTestId("chat-input").props.value as string;

/**
 * How often the client's phone alerts: once for each change whose push isn't
 * replaced by a message naming it, and once for each message.
 */
function alerts({ h }: Open) {
  const sent = h.chat.sendCalls.map((c) => c.input.workoutChangeId ?? null);
  const changes = [
    ...h.api.saveClientWorkoutCalls,
    ...h.api.removeClientWorkoutVersionCalls,
  ];
  const own = changes.filter(
    (c) => !(c.input.replyFollows && sent.includes("chg-1")),
  );
  return own.length + sent.length;
}

let alert: jest.SpyInstance;
const answer = async (text: string) => {
  const buttons = alert.mock.calls.at(-1)![2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () => buttons.find((b) => b.text === text)!.onPress?.());
};
beforeEach(() => {
  mockStack.setState({ screens: [CHAT] });
  useClientWorkoutEdit.getState().reset();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => alert.mockRestore());

it("question, change, save, reply: the client is told once", async () => {
  const o = await open();
  const { h, v } = o;
  await press(v, "chat-link-action-q1");
  expect(await v.findByText("“Could do with a different curl.”")).toBeTruthy();
  await swapCurl(v);
  await save(v);
  expect(inFront()).toBe("chat");
  expect(h.api.saveClientWorkoutCalls).toHaveLength(1);
  expect(h.api.saveClientWorkoutCalls[0]!.input.replyFollows).toBe(true);
  expect(typed(v)).toBe(
    "I’ve swapped Cable curl for Incline DB curl in Upper B.",
  );
  expect(v.getByTestId("chat-draft-link")).toBeTruthy();
  expect(h.chat.sendCalls).toHaveLength(0);
  await press(v, "chat-send");
  expect(h.chat.sendCalls[0]!.input).toMatchObject({
    workoutChangeId: "chg-1",
    attachments: [
      { item_id: "w-sam", replaces_id: "w-ub", general_push: true },
    ],
  });
  expect(alerts(o)).toBe(1);
});

it("from a finished workout: one save goes all the way back to the chat", async () => {
  const o = await open({
    kind: "finished_workout",
    id: "s-1",
    title: "Upper B",
    finished: {
      workoutId: "w-ub",
      completedAt: "2026-10-22T17:52:00Z",
      minutes: 52,
      sets: 21,
    },
  });
  await act(async () => {
    fireEvent.press(o.v.getByLabelText(/Upper B/));
  });
  await act(async () => {
    fireEvent.press(await o.v.findByText("Change this workout"));
  });
  await swapCurl(o.v);
  await save(o.v);
  expect(inFront()).toBe("chat");
  expect(typed(o.v)).toContain("I’ve swapped");
  await press(o.v, "chat-send");
  expect(o.h.chat.sendCalls[0]!.input).toMatchObject({
    attachments: [{ item_id: "w-sam", replaces_id: "w-ub" }],
  });
  expect(alerts(o)).toBe(1);
});

it("back to the Library copy: the screen closes with one change to reply about", async () => {
  const o = await open(question, CLIENT, clientWorkout({ version: "ongoing" }));
  const { h, v } = o;
  await press(v, "chat-link-action-q1");
  await press(v, "coach-quick-edit-back-to-library");
  await answer("Go back to the Library copy");
  expect(inFront()).toBe("chat");
  expect(h.api.removeClientWorkoutVersionCalls[0]!.input.replyFollows).toBe(
    true,
  );
  expect(v.getByTestId("chat-draft-link")).toBeTruthy();
  await press(v, "chat-send");
  expect(h.chat.sendCalls[0]!.input.workoutChangeId).toBe("chg-1");
  expect(alerts(o)).toBe(1);
});

it("leaving without saving: nothing changed, nothing started", async () => {
  const o = await open();
  await press(o.v, "chat-link-action-q1");
  await swapCurl(o.v);
  await press(o.v, "coach-quick-edit-back");
  await answer("Leave");
  expect(inFront()).toBe("chat");
  expect(typed(o.v)).toBe("");
  expect(o.v.queryByTestId("chat-draft-link")).toBeNull();
  expect(alerts(o)).toBe(0);
});

it("saved, but the reply is never sent: the change's own alert goes out", async () => {
  const o = await open();
  await press(o.v, "chat-link-action-q1");
  await swapCurl(o.v);
  await save(o.v);
  await press(o.v, "chat-draft-link-remove");
  expect(typed(o.v)).toBe("");
  expect(o.h.chat.sendCalls).toHaveLength(0);
  expect(alerts(o)).toBe(1);
});

it("opened from the coach's own message: the save tells the client, so no reply is started", async () => {
  const o = await open(
    { kind: "workout", id: "w-ub", title: "Upper B", changes: [] },
    ME,
  );
  await act(async () => {
    fireEvent.press(o.v.getByLabelText(/Upper B/));
  });
  await swapCurl(o.v);
  await save(o.v);
  expect(inFront()).toBe("chat");
  expect(o.h.api.saveClientWorkoutCalls[0]!.input.replyFollows).toBeUndefined();
  expect(typed(o.v)).toBe("");
  expect(o.v.queryByTestId("chat-draft-link")).toBeNull();
  expect(alerts(o)).toBe(1);
});
