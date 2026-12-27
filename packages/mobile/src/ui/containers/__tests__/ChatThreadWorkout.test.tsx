/** PER-262: asking about a workout (C15) and changing it from the chat (C14i, C14j). */
import { act, fireEvent, within } from "@testing-library/react-native";
import { Alert } from "react-native";
import { finishedWorkouts } from "@/domain/services/askAboutWorkout.service";
import type { ChatLink } from "@/domain/models/chat";
import type { TodaysTrainingItem } from "@/domain/models/progress";
import type { WorkoutSession } from "@/domain/models/session";
import type { Workout } from "@/domain/models/workout";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import { fail } from "@/shared/errors";
import { useUserMode } from "@/state/user-mode";
import { ChatThreadContainer } from "@/ui/containers/ChatThreadContainer";
import { useChatStatus } from "@/ui/hooks/useChatSession";
import { remoteDayFixture } from "@/application/queries/__tests__/youRemoteFixtures";
import { channel, chatHarness, ME, message } from "./chatTestKit";

const COACH = "coach-1";
const CLIENT = "client-1";
const mockPush = jest.fn();
const mockParams: { channelId?: string; ask?: string } = {};
const mockFocus: { run: (() => void) | null } = { run: null };
jest.mock("expo-router", () => ({
  router: { push: (r: unknown) => mockPush(r) },
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (run: () => void) => {
    mockFocus.run = run;
  },
}));
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => ({ mine: { workouts: [{ id: "w9", name: "Lower A" }] } }),
}));
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => ({ cache: { mine: [] } }),
}));
jest.mock("@/ui/hooks/useCoachForms", () => ({
  useCoachFormsLibrary: () => ({ data: undefined }),
}));

const row = (
  i: number,
  workoutId: string,
  name: string,
  over: Partial<TodaysTrainingItem> = {},
): TodaysTrainingItem => ({
  assignmentId: `wa-${i}`,
  workoutId,
  name,
  estimatedDurationMinutes: 50,
  dueDate: null,
  assignedByType: "personal_trainer",
  assignedByName: "Ellie Hart",
  sequenceIndex: i,
  ...over,
});

const workout = (id: string, name: string, exercises: [string, string][]) =>
  ({
    id,
    name,
    description: null,
    createdBy: COACH,
    visibility: "private",
    estimatedDurationMinutes: 50,
    showInOwnerLibrary: false,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    exercises: exercises.map(([exerciseId, exerciseName], i) => ({
      id: `we-${i}`,
      exerciseId,
      sortOrder: i,
      supersetGroup: null,
      targetSets: 3,
      targetRepsMin: 8,
      targetRepsMax: 8,
      targetDurationSeconds: null,
      restSeconds: null,
      notes: null,
      exercise: {
        id: exerciseId,
        name: exerciseName,
        category: "strength",
        difficultyLevel: "beginner",
        videoUrl: null,
        thumbnailUrl: null,
      },
    })),
  }) satisfies Workout;

const session = (
  id: string,
  over: Partial<WorkoutSession> = {},
): WorkoutSession => {
  const end = new Date(Date.now() - 3 * 86_400_000);
  return {
    id,
    userId: ME,
    workoutId: "w1",
    name: "Upper B",
    status: "completed",
    startedAt: new Date(end.getTime() - 52 * 60_000).toISOString(),
    completedAt: end.toISOString(),
    exercises: [],
    notes: null,
    ...over,
  };
};

type Setup = {
  coached?: boolean;
  frozen?: boolean;
  plan?: boolean;
  /** The workout they have as Upper B. */
  upperB?: string;
  online?: boolean;
  finished?: WorkoutSession[];
  messages?: ReturnType<typeof message>[];
};

/** The athlete's thread with their coach, Ellie. */
async function athlete(o: Setup = {}) {
  useUserMode.setState({ mode: "athlete" });
  const h = chatHarness({
    online: o.online,
    channels: [
      channel({
        otherParty: { id: COACH, name: "Ellie Hart", avatarUrl: null },
        state: o.frozen ? "frozen" : "active",
      }),
    ],
  });
  if (o.coached !== false) {
    h.api.myCoaching = {
      asOf: "2026-11-23T09:00:00Z",
      coaches: [
        {
          relationshipId: "rel-1",
          trainerId: COACH,
          name: "Ellie Hart",
          avatarUrl: null,
          since: null,
          features: {} as never,
          due: { forms: 0 },
          newPlans: 0,
          resources: 0,
        },
      ],
    };
    h.storage.cacheMyCoaches(ME, h.api.myCoaching);
  }
  h.api.clientRelationships = [
    {
      relationshipId: "rel-1",
      trainerId: COACH,
      trainerName: "Ellie Hart",
      trainerRole: "personal_trainer",
      trainerAvatarUrl: null,
      status: "active",
      relationshipReason: null,
      since: null,
      initiatedBy: "trainer",
      assignment: {
        activeProgramme:
          o.plan === false
            ? null
            : {
                assignmentId: "pa-1",
                programId: "p-1",
                name: "Lean bulk",
                week: 1,
                totalWeeks: 12,
                endDate: null,
                startDate: "2026-11-01",
                assignedByName: "Ellie Hart",
                scheduleMode: "sequence",
                nextAssignmentId: "wa-0",
                weekOfProgramme: { week: 6, of: 12 },
              },
        upcomingWorkouts:
          o.plan === false
            ? []
            : [
                row(0, o.upperB ?? "w1", "Upper B"),
                row(1, "w2", "Lower A"),
                row(2, o.upperB ?? "w1", "Upper B"),
              ],
        habits: [],
        nutritionTarget: null,
        activeGoal: null,
        visibleBriefs: [],
      },
    },
  ];
  h.storage.cacheWorkoutDetail(
    ME,
    workout("w1", "Upper B", [
      ["e0", "Bench press"],
      ["e1", "Cable curl"],
    ]),
  );
  h.storage.cacheWorkoutDetail(ME, workout("w2", "Lower A", [["e3", "Squat"]]));
  for (const s of o.finished ?? []) h.storage.saveTrainingLogEntry(ME, s);
  h.chat.server.set("coach-rel-1", o.messages ?? []);
  const v = h.render(<ChatThreadContainer />);
  await act(async () => {});
  await act(async () => {});
  return { h, v };
}

/** The coach's thread with a client, Priya. */
async function coach(messages: ReturnType<typeof message>[], frozen = false) {
  useUserMode.setState({ mode: "coach" });
  const h = chatHarness({
    channels: [channel({ state: frozen ? "frozen" : "active" })],
  });
  h.chat.server.set("coach-rel-1", messages);
  const v = h.render(<ChatThreadContainer />);
  await act(async () => {});
  return { h, v };
}

type View = Awaited<ReturnType<typeof athlete>>["v"];
const press = async (v: View, id: string) => {
  await act(async () => {
    fireEvent.press(v.getByTestId(id));
  });
};

const question: ChatLink = {
  kind: "workout",
  id: "w1",
  title: "Upper B",
  programme: "Lean bulk",
  exercise: { id: "e1", name: "Kabelcurl" },
};
const asks = (link: ChatLink = question) =>
  message("q1", CLIENT, 5, {
    text: "Could do with a different curl.",
    attachments: [{ type: "link", link }],
  });
const changedLink: ChatLink = {
  kind: "workout",
  id: "w1-sam",
  title: "Upper B",
  changes: [
    {
      kind: "swapped",
      from: { id: "e1", name: "Cable curl" },
      to: { id: "e2", name: "Incline DB curl" },
    },
  ],
};
const finishedCard = (at: string): ChatLink => ({
  kind: "finished_workout",
  id: "s1",
  title: "Upper B",
  finished: { workoutId: "w1", completedAt: at, minutes: 52, sets: 21 },
});

beforeEach(() => {
  mockPush.mockReset();
  mockFocus.run = null;
  delete mockParams.ask;
  mockParams.channelId = "coach-rel-1";
  useChatStatus.setState({ status: "idle", openChannelId: null });
  useClientWorkoutEdit.getState().reset();
});
afterEach(() => jest.restoreAllMocks());

describe("an athlete asks about a workout", () => {
  it("picks the next workout and an exercise; both and the comment go as one message", async () => {
    const { h, v } = await athlete({ finished: [session("s1")] });
    await press(v, "chat-ask-workout");
    const sheet = within(v.getByTestId("ask-workout-sheet"));
    expect(sheet.getByText("Lean bulk")).toBeTruthy();
    // Once each, though the plan has Upper B twice.
    expect(sheet.getByText("Next · 2 exercises")).toBeTruthy();
    expect(sheet.getByText("1 exercise")).toBeTruthy();
    expect(sheet.getByText("Finished")).toBeTruthy();
    await press(v, "ask-workout-coach-w1");
    expect(
      v.getByTestId("ask-workout-exercise-whole").props.accessibilityState,
    ).toEqual({ checked: true });
    await press(v, "ask-workout-exercise-e1");
    expect(
      v.getByTestId("ask-workout-exercise-whole").props.accessibilityState,
    ).toEqual({ checked: false });
    await press(v, "ask-workout-add");
    expect(h.chat.sendCalls).toHaveLength(0);
    expect(v.getByTestId("chat-draft-link")).toBeTruthy();
    // The quick actions give way to the workout.
    expect(v.queryByTestId("chat-ask-workout")).toBeNull();
    fireEvent.changeText(v.getByTestId("chat-input"), "Sore elbow");
    await press(v, "chat-send");
    expect(h.chat.sendCalls.map((c) => c.input)).toEqual([
      {
        id: expect.any(String),
        text: "Sore elbow",
        attachments: [
          {
            type: "persistence_link",
            link_kind: "workout",
            item_id: "w1",
            title: "Upper B",
            programme: "Lean bulk",
            exercise_id: "e1",
            exercise_name: "Cable curl",
            general_push: true,
          },
        ],
      },
    ]);
  });

  it("shares a finished workout in one step", async () => {
    const { h, v } = await athlete({
      finished: [
        session("s1"),
        session("local-9"),
        session("s0", { workoutId: null, name: "Quick one" }),
      ],
    });
    await press(v, "chat-share-workout");
    expect(v.queryByTestId("ask-workout-coach-w1")).toBeNull();
    // Not on the server yet, so the coach couldn't open it.
    expect(v.queryByTestId("ask-workout-finished-local-9")).toBeNull();
    await press(v, "ask-workout-finished-s1");
    await press(v, "chat-send");
    expect(h.chat.sendCalls[0]!.input.attachments).toEqual([
      expect.objectContaining({
        link_kind: "workout",
        item_id: "w1",
        session_id: "s1",
        from_workout: true,
        minutes: 52,
      }),
    ]);
  });

  it("asks about an exercise in a finished one", async () => {
    const done = session("s1", {
      exercises: [
        {
          id: "se1",
          sessionId: "s1",
          exerciseId: "e1",
          exerciseName: "Cable curl",
          sortOrder: 0,
          supersetGroup: null,
          isSubstituted: false,
          originalExerciseId: null,
          notes: null,
          sets: [],
        },
      ],
    });
    const { v } = await athlete({ finished: [done] });
    await press(v, "chat-ask-workout");
    await press(v, "ask-workout-finished-s1");
    await press(v, "ask-workout-exercise-e1");
    await press(v, "ask-workout-add");
    expect(
      within(v.getByTestId("chat-draft-link")).getByText(/about Cable curl$/),
    ).toBeTruthy();
    await press(v, "chat-draft-link-remove");
    expect(v.queryByTestId("chat-draft-link")).toBeNull();
    expect(v.getByTestId("chat-ask-workout")).toBeTruthy();
  });

  it("with nothing to pick, says so", async () => {
    const { v } = await athlete({ plan: false });
    await press(v, "chat-ask-workout");
    expect(v.getByText("No workouts yet")).toBeTruthy();
    expect(
      v.getByText("When Ellie gives you a workout, you can ask about it here."),
    ).toBeTruthy();
  });

  it("only with someone who coaches them now", async () => {
    const other = await athlete({ coached: false });
    expect(other.v.queryByTestId("chat-ask-workout")).toBeNull();
    expect(other.v.queryByTestId("chat-share-workout")).toBeNull();
    other.v.unmount();
    const ended = await athlete({ frozen: true });
    expect(ended.v.queryByTestId("chat-ask-workout")).toBeNull();
  });

  it("no signal: the workout waits with its message and goes by itself, once", async () => {
    const { h, v } = await athlete();
    await act(async () => h.netInfo.setConnected(false));
    await act(async () => {
      await h.chat.disconnect();
    });
    await press(v, "chat-ask-workout");
    await press(v, "ask-workout-coach-w1");
    await press(v, "ask-workout-add");
    await press(v, "chat-send");
    const [item] = h.storage.getChatOutbox(ME);
    expect(item!.link).toMatchObject({ id: "w1", programme: "Lean bulk" });
    expect(
      v.getByText("You’re offline. This sends when you’re back."),
    ).toBeTruthy();
    await act(async () => h.netInfo.setConnected(true));
    await act(async () => {});
    expect(h.chat.sendCalls.map((c) => c.input.id)).toEqual([item!.id]);
    expect(h.chat.sendCalls[0]!.input.attachments[0]).toMatchObject({
      item_id: "w1",
    });
    expect(h.storage.getChatOutbox(ME)).toEqual([]);
  });

  it("opened from a workout's page: that workout is attached, once", async () => {
    mockParams.ask = "w2";
    const { v } = await athlete();
    expect(
      within(v.getByTestId("chat-draft-link")).getByText("Lower A"),
    ).toBeTruthy();
    await press(v, "chat-draft-link-remove");
    await act(async () => {});
    expect(v.queryByTestId("chat-draft-link")).toBeNull();
  });
});

describe("what an athlete's workout cards open", () => {
  it("the changed workout opens the workout they have now", async () => {
    const { v } = await athlete({
      upperB: "w1-sam",
      messages: [
        message("r1", COACH, 5, {
          text: "Swapped it.",
          attachments: [{ type: "link", link: changedLink }],
        }),
      ],
    });
    expect(v.getByText("Cable curl is now Incline DB curl")).toBeTruthy();
    await press(v, "chat-link-action-r1");
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/workouts/[id]",
      params: { id: "w1-sam", from: "chat" },
    });
  });

  const mine = (minute = 4) =>
    message("q1", ME, minute, {
      text: "Different curl?",
      attachments: [{ type: "link", link: question }],
    });
  const opens = async (v: View, id: string) => {
    await act(async () => {
      fireEvent.press(v.getAllByLabelText(/Upper B/)[0]!);
    });
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/workouts/[id]",
      params: { id, from: "chat" },
    });
  };

  it("their own question opens that workout, then the changed one once it's changed", async () => {
    const before = await athlete({ messages: [mine()] });
    await opens(before.v, "w1");
    before.v.unmount();
    // The coach replied; the plan on this phone is from before.
    const replied = await athlete({
      messages: [
        mine(),
        message("r1", COACH, 5, {
          createdAt: new Date(Date.now() + 60_000).toISOString(),
          attachments: [
            { type: "link", link: { ...changedLink, replaces: "w1" } },
          ],
        }),
      ],
    });
    await opens(replied.v, "w1-sam");
    replied.v.unmount();
    // Changed without a reply: the plan has it.
    const noReply = await athlete({ messages: [mine()], upperB: "w1-new" });
    await opens(noReply.v, "w1-new");
  });

  it("a finished workout still being read opens once, and not after they've left", async () => {
    const done = session("s1");
    const link = finishedCard(done.completedAt!);
    const { h, v } = await athlete({
      messages: [
        message("f1", ME, 5, { attachments: [{ type: "link", link }] }),
      ],
    });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    let answer: () => void = () => {};
    const day = jest.spyOn(h.api, "getHistoryDay").mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () =>
            resolve(fail({ kind: "api", code: "server" } as never));
        }),
    );
    const tap = () =>
      act(async () => {
        fireEvent.press(v.getByLabelText(/Upper B/));
      });
    await tap();
    await tap();
    expect(day).toHaveBeenCalledTimes(1);
    const leave = mockFocus.run!() as unknown as () => void;
    leave();
    for (let i = 0; i < 2; i++) await act(async () => answer());
    expect(alert).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("their finished workout opens from the phone, or is read first; else it says so", async () => {
    const done = session("s1");
    const link = finishedCard(done.completedAt!);
    const messages = [
      message("f1", ME, 5, { attachments: [{ type: "link", link }] }),
    ];
    const here = await athlete({ finished: [done], messages });
    await act(async () => {
      fireEvent.press(here.v.getByLabelText(/Upper B/));
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/history-workout",
      params: { id: "s1", at: done.completedAt },
    });
    here.v.unmount();
    mockPush.mockReset();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const gone = await athlete({ messages });
    await act(async () => {
      fireEvent.press(gone.v.getByLabelText(/Upper B/));
    });
    await act(async () => {});
    expect(mockPush).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledTimes(1);
  });
});

describe("a finished workout that ran past midnight", () => {
  it("is found under the day it started", async () => {
    const completedAt = new Date(2026, 8, 15, 0, 20).toISOString();
    const link: ChatLink = {
      ...finishedCard(completedAt),
      id: "srv-1",
      finished: { workoutId: "w1", completedAt, minutes: 50, sets: 21 },
    };
    const { h, v } = await athlete({
      messages: [
        message("f1", ME, 5, { attachments: [{ type: "link", link }] }),
      ],
    });
    h.api.historyDays.set("2026-09-14", remoteDayFixture);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await act(async () => {
      fireEvent.press(v.getByLabelText(/Upper B/));
    });
    await act(async () => {});
    expect(alert).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(app)/history-workout",
      params: { id: "srv-1", at: completedAt },
    });
  });
});

describe("a coach answers", () => {
  it("Change this workout opens the editor with the client's words, kept out of the route", async () => {
    const { h, v } = await coach([asks()]);
    await act(async () => {
      h.storage.cacheExercises([{ id: "e1", name: "Cable curl" } as never]);
    });
    expect(v.getByText("Change this workout")).toBeTruthy();
    await press(v, "chat-link-action-q1");
    const route = mockPush.mock.calls[0]![0] as {
      params: Record<string, string>;
    };
    expect(route.params).toMatchObject({ id: CLIENT, workoutId: "w1" });
    expect(JSON.stringify(route)).not.toContain("curl");
    expect(
      useClientWorkoutEdit.getState().contexts[route.params.editKey!],
    ).toMatchObject({
      clientId: CLIENT,
      origin: "messages",
      ask: { text: "Could do with a different curl.", exerciseId: "e1" },
    });
  });

  /** The coach has opened the editor from the question, saved and come back. */
  const backFromSaving = async () => {
    const { h, v } = await coach([asks()]);
    await press(v, "chat-link-action-q1");
    const { editKey } = (
      mockPush.mock.calls[0]![0] as { params: { editKey: string } }
    ).params;
    act(() =>
      useClientWorkoutEdit.getState().finish(editKey, {
        clientId: CLIENT,
        changeId: "chg-1",
        workoutId: "w1-sam",
        workoutName: "Upper B",
        scope: "client",
        changes: [
          {
            kind: "swapped",
            from: { exerciseId: "e1", name: "Cable curl" },
            to: { exerciseId: "e2", name: "Incline DB curl" },
          },
        ],
      }),
    );
    await act(async () => mockFocus.run?.());
    return { h, v };
  };

  it("after a save: the change is attached and a reply started; it sends only on Send, with the change's id", async () => {
    const { h, v } = await backFromSaving();
    expect(v.getByTestId("chat-input").props.value).toBe(
      "I’ve swapped Cable curl for Incline DB curl in Upper B.",
    );
    expect(v.queryByTestId("chat-quick-replies")).toBeNull();
    expect(h.chat.sendCalls).toHaveLength(0);
    await press(v, "chat-send");
    expect(h.chat.sendCalls).toHaveLength(1);
    expect(h.chat.sendCalls[0]!.input).toMatchObject({
      workoutChangeId: "chg-1",
      attachments: [
        { item_id: "w1-sam", general_push: true, changes: [{ from_id: "e1" }] },
      ],
    });
    // Coming back again starts nothing new.
    await act(async () => mockFocus.run?.());
    expect(v.getByTestId("chat-input").props.value).toBe("");
  });

  it("a reply never sent tells the server nothing, then or later, so the client still gets the held alert", async () => {
    const first = await backFromSaving();
    expect(first.v.getByTestId("chat-draft-link")).toBeTruthy();
    first.v.unmount();
    await act(async () => {});
    expect(first.h.chat.sendCalls).toHaveLength(0);
    expect(first.h.storage.getChatOutbox(ME)).toEqual([]);

    const later = await coach([asks()]);
    await act(async () => mockFocus.run?.());
    expect(later.v.queryByTestId("chat-draft-link")).toBeNull();
    fireEvent.changeText(later.v.getByTestId("chat-input"), "See you Friday");
    await press(later.v, "chat-send");
    expect(later.h.chat.sendCalls).toHaveLength(1);
    expect(later.h.chat.sendCalls[0]!.input.workoutChangeId ?? null).toBeNull();
  });

  it("a second save before sending replaces the first one's reply", async () => {
    const { v } = await backFromSaving();
    mockPush.mockReset();
    await press(v, "chat-link-action-q1");
    const { editKey } = (
      mockPush.mock.calls[0]![0] as { params: { editKey: string } }
    ).params;
    act(() =>
      useClientWorkoutEdit.getState().finish(editKey, {
        clientId: CLIENT,
        changeId: "chg-2",
        workoutId: "w1-sam",
        workoutName: "Upper B",
        scope: "client",
        changes: [{ kind: "reordered" }],
      }),
    );
    await act(async () => mockFocus.run?.());
    expect(v.getByTestId("chat-input").props.value).toBe(
      "I’ve changed Upper B.",
    );
    await press(v, "chat-draft-link-remove");
    expect(v.getByTestId("chat-input").props.value).toBe("");
  });

  it("taking the workout off takes our words with it, but not the coach's own", async () => {
    const first = await backFromSaving();
    await press(first.v, "chat-draft-link-remove");
    expect(first.v.getByTestId("chat-input").props.value).toBe("");
    first.v.unmount();
    mockPush.mockReset();

    const { h, v } = await backFromSaving();
    fireEvent.changeText(v.getByTestId("chat-input"), "Try it on Friday");
    await press(v, "chat-draft-link-remove");
    expect(v.getByTestId("chat-input").props.value).toBe("Try it on Friday");
    await press(v, "chat-send");
    expect(h.chat.sendCalls[0]!.input.attachments).toEqual([]);
  });

  it("back without saving leaves the chat as it was", async () => {
    const { v } = await coach([asks()]);
    await press(v, "chat-link-action-q1");
    await act(async () => mockFocus.run?.());
    expect(v.getByTestId("chat-input").props.value).toBe("");
    expect(v.queryByTestId("chat-draft-link")).toBeNull();
  });

  it("replies that fit a question about a workout", async () => {
    const { v } = await coach([asks()]);
    expect(v.getByText("Good question")).toBeTruthy();
    expect(v.getByText("I’ll take a look")).toBeTruthy();
    expect(v.queryByTestId("chat-quick-workout")).toBeNull();
  });

  it("a finished workout opens itself", async () => {
    const at = "2026-10-22T18:00:00.000Z";
    const { v } = await coach([asks(finishedCard(at))]);
    expect(v.queryByTestId("chat-link-action-q1")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByLabelText(/Upper B/));
    });
    expect(JSON.stringify(mockPush.mock.calls[0]![0])).toContain("s1");
  });

  it("nothing of the client's opens once coaching has ended", async () => {
    const { v } = await coach([asks()], true);
    expect(v.queryByTestId("chat-link-action-q1")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByLabelText(/Upper B/));
    });
    expect(mockPush).not.toHaveBeenCalled();
  });
});

it("finished workouts: the newest 10", () => {
  const many = Array.from({ length: 12 }, (_, i) =>
    session(`s${i}`, {
      completedAt: new Date(Date.UTC(2026, 10, i + 1)).toISOString(),
    }),
  );
  expect(finishedWorkouts(many).map((w) => w.id)).toEqual(
    Array.from({ length: 10 }, (_, i) => `s${11 - i}`),
  );
});
