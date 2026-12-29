import * as popUps from "@/ui/components/foundation/popUpQueue";
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { act, fireEvent, within } from "@testing-library/react-native";
import { FROZEN } from "@/adapters/chat/__tests__/fake-chat.adapter";
import { useUserMode } from "@/state/user-mode";
import {
  ChatThreadContainer,
  linkRoute,
  threadNotice,
} from "@/ui/containers/ChatThreadContainer";
import { useChatStatus } from "@/ui/hooks/useChatSession";
import { ChatLinkPickerPresenter } from "@/ui/presenters/chat/ChatLinkPickerPresenter";
import { channel, chatHarness, ME, message } from "./chatTestKit";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockParams: { channelId?: string; back?: string; from?: string } = {};
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: jest.fn(),
}));
const mockPick = jest.fn<
  Promise<{ uri: string; width?: number; height?: number } | string | null>,
  []
>();
// The chat keeps the picker's size (PER-163); a bare string stands for a
// photo whose size the picker didn't report.
jest.mock("@/ui/hooks/formPhotoPicker", () => ({
  pickFormPhotoAsset: async () => {
    const picked = await mockPick();
    return typeof picked === "string" ? { uri: picked } : picked;
  },
}));
// PER-163: the picked photo goes through the shared upload compression.
const mockCompress = jest.fn(
  async (source: { uri: string }, _options: unknown) => ({
    uri: source.uri.replace(".jpg", "-800kb.jpg"),
  }),
);
jest.mock("@/shared/utils/uploadImage", () => ({
  compressImageForUpload: (source: { uri: string }, options: unknown) =>
    mockCompress(source, options),
}));
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => ({ mine: { workouts: [{ id: "w1", name: "Upper B" }] } }),
}));
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => ({
    cache: {
      mine: [
        { id: "p1", name: "Lean bulk", archivedAt: null },
        { id: "p2", name: "Old", archivedAt: "2026-01-01" },
      ],
    },
  }),
}));
jest.mock("@/ui/hooks/useCoachForms", () => ({
  useCoachFormsLibrary: () => ({
    data: mockFormsLoaded
      ? {
          forms: [
            { id: "f1", title: "Weekly check-in", archivedAt: null },
            { id: "f2", title: "Gone", archivedAt: "x" },
          ],
        }
      : undefined,
  }),
}));
/** False: the coach's forms haven't loaded yet. */
let mockFormsLoaded = true;

beforeEach(() => {
  mockFormsLoaded = true;
  mockPush.mockReset();
  mockBack.mockReset();
  mockPick.mockReset();
  mockCompress.mockClear();
  for (const k of Object.keys(mockParams))
    delete mockParams[k as keyof typeof mockParams];
  mockParams.channelId = "coach-rel-1";
  useChatStatus.setState({ status: "idle", openChannelId: null });
  useUserMode.setState({ mode: "coach" });
});

async function open(h = chatHarness()) {
  h.chat.server.set("coach-rel-1", [
    message("m1", "client-1", 1, { text: "Can we swap Thursday?" }),
    message("m2", ME, 2, { text: "Of course." }),
  ]);
  const v = h.render(<ChatThreadContainer />);
  await act(async () => {});
  return { h, v };
}

describe("ChatThreadContainer (C6d / C3.6b)", () => {
  it("loads the thread, marks it read and shows read state", async () => {
    const h = chatHarness();
    h.chat.loadResults.push({
      ok: true,
      value: {
        messages: [
          message("m1", "client-1", 1, { text: "Can we swap Thursday?" }),
          message("m2", ME, 2, { text: "Of course." }),
        ],
        summary: {
          channelId: "coach-rel-1",
          lastMessage: null,
          unread: 1,
          otherLastReadAt: new Date(Date.UTC(2026, 10, 29, 9, 3)).toISOString(),
        },
      },
    });
    const v = h.render(<ChatThreadContainer />);
    await act(async () => {});
    expect(v.getByText("Can we swap Thursday?")).toBeTruthy();
    expect(v.getByTestId("chat-status-m2").props.children).toMatch(/· read$/);
    expect(h.chat.markReadCalls).toContain("coach-rel-1");
    expect(useChatStatus.getState().openChannelId).toBe("coach-rel-1");
    expect(v.getByPlaceholderText("Message Priya")).toBeTruthy();
    fireEvent.press(v.getByTestId("chat-thread-back"));
    expect(mockBack).toHaveBeenCalled();
    v.unmount();
    expect(useChatStatus.getState().openChannelId).toBeNull();
  });

  it("sends through the outbox with react-hook-form; Send is off while empty", async () => {
    const { h, v } = await open();
    expect(v.getByTestId("chat-send").props.accessibilityState).toEqual({
      disabled: true,
    });
    fireEvent.press(v.getByTestId("chat-send"));
    await act(async () => {});
    expect(h.chat.sendCalls).toHaveLength(0);
    fireEvent.changeText(v.getByTestId("chat-input"), "See you Friday");
    expect(v.getByTestId("chat-send").props.accessibilityState).toEqual({
      disabled: false,
    });
    expect(v.queryByTestId("chat-composer-error")).toBeNull();
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    expect(h.chat.sendCalls.map((c) => c.input.text)).toEqual([
      "See you Friday",
    ]);
    expect(v.getByText("See you Friday")).toBeTruthy();
    expect(v.getByTestId("chat-input").props.value).toBe("");
  });

  it("offline: the message waits, then goes once with its id", async () => {
    const h = chatHarness({ online: false });
    h.storage.cacheChatThreads(ME, [
      { ...channel(), lastMessage: null, unread: 0, otherLastReadAt: null },
    ]);
    const v = h.render(<ChatThreadContainer />);
    await act(async () => {});
    expect(v.getByTestId("chat-thread-connection")).toBeTruthy();
    await h.chat.disconnect();
    fireEvent.changeText(v.getByTestId("chat-input"), "On the train");
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    const [item] = h.storage.getChatOutbox(ME);
    expect(v.getByTestId(`chat-status-${item!.id}`).props.children).toBe(
      "Waiting to send",
    );
    await act(async () => h.netInfo.setConnected(true));
    expect(h.chat.sendCalls.map((c) => c.input.id)).toEqual([item!.id]);
    expect(h.storage.getChatOutbox(ME)).toEqual([]);
  });

  it("a refused message offers Retry and Delete", async () => {
    const { h, v } = await open();
    h.chat.sendResults.push(FROZEN);
    fireEvent.changeText(v.getByTestId("chat-input"), "late");
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    const [item] = h.storage.getChatOutbox(ME);
    expect(v.getByText("Not sent. This conversation has ended.")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId(`chat-retry-${item!.id}`));
    });
    expect(h.chat.sendCalls).toHaveLength(2);
    expect(h.storage.getChatOutbox(ME)).toEqual([]);

    h.chat.sendResults.push(FROZEN);
    fireEvent.changeText(v.getByTestId("chat-input"), "again");
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    const [again] = h.storage.getChatOutbox(ME);
    await act(async () => {
      fireEvent.press(v.getByTestId(`chat-discard-${again!.id}`));
    });
    expect(h.storage.getChatOutbox(ME)).toEqual([]);
  });

  it("frozen: read-only for the coach, no composer (C9d)", async () => {
    const h = chatHarness({ channels: [channel({ state: "frozen" })] });
    const { v } = await open(h);
    expect(v.getByTestId("chat-thread-readonly")).toBeTruthy();
    expect(v.getByText(/Coaching has ended/)).toBeTruthy();
    expect(v.queryByTestId("chat-input")).toBeNull();
    expect(v.getByText("Can we swap Thursday?")).toBeTruthy();
  });

  it("an unknown thread is unavailable", async () => {
    mockParams.channelId = "coach-unknown";
    const { v } = await open();
    expect(v.getByText("This conversation isn't available.")).toBeTruthy();
  });

  it("coach: attaches a photo and a link; the week button opens the client", async () => {
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const { h, v } = await open();
    mockPick.mockResolvedValueOnce("file:///photo.jpg");
    fireEvent.press(v.getByTestId("chat-attach"));
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons[0]!.onPress!());
    expect(v.getByTestId("chat-draft-photo")).toBeTruthy();
    fireEvent.press(v.getByTestId("chat-draft-photo-remove"));
    expect(v.queryByTestId("chat-draft-photo")).toBeNull();
    mockPick.mockResolvedValueOnce(null);
    await act(async () => buttons[0]!.onPress!());
    expect(v.queryByTestId("chat-draft-photo")).toBeNull();

    await act(async () => buttons[1]!.onPress!());
    expect(v.getByText("Add a link")).toBeTruthy();
    expect(v.getByTestId("chat-link-pick-meal_plan-p1")).toBeTruthy();
    expect(v.queryByTestId("chat-link-pick-meal_plan-p2")).toBeNull();
    expect(v.queryByTestId("chat-link-pick-form-f2")).toBeNull();
    fireEvent.press(v.getByTestId("chat-link-pick-workout-w1"));
    expect(v.getByText("Workout · Upper B")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    expect(h.chat.sendCalls[0]!.input.attachments).toEqual([
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w1",
        title: "Upper B",
      },
    ]);
    fireEvent.press(v.getByTestId("chat-link-workout-w1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/workouts/[id]",
      params: { id: "w1" },
    });

    await act(async () => buttons[1]!.onPress!());
    fireEvent.press(v.getByTestId("chat-link-pick-form-f1"));
    fireEvent.press(v.getByTestId("chat-draft-link-remove"));
    expect(v.queryByTestId("chat-draft-link")).toBeNull();
    await act(async () => buttons[1]!.onPress!());
    fireEvent.press(v.getByTestId("chat-link-picker-close"));

    fireEvent.press(v.getByTestId("chat-thread-action"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]",
      params: { id: "client-1", name: "Priya Shah" },
    });
    alert.mockRestore();
  });

  it("coach quick replies fill the box without sending; Send a workout picks workouts only (C6d, PER-192)", async () => {
    const { h, v } = await open();
    const row = v.getByTestId("chat-quick-replies");
    expect(row).toBeTruthy();
    expect(
      ["chat-quick-reply-0", "chat-quick-reply-1", "chat-quick-workout"].map(
        (id) => v.getByTestId(id),
      ),
    ).toHaveLength(3);
    expect(v.getByText("Moved it for you")).toBeTruthy();
    expect(v.getByText("See you then")).toBeTruthy();
    expect(v.getByText("Send a workout")).toBeTruthy();

    // Send is off while empty; a quick reply fills the box and turns it on.
    expect(v.getByTestId("chat-send").props.accessibilityState).toEqual({
      disabled: true,
    });
    fireEvent.press(v.getByTestId("chat-quick-reply-1"));
    expect(v.getByTestId("chat-send").props.accessibilityState).toEqual({
      disabled: false,
    });
    expect(v.getByTestId("chat-input").props.value).toBe("See you then");
    expect(h.chat.sendCalls).toHaveLength(0);

    // Typed text is kept: the reply goes in front.
    fireEvent.changeText(v.getByTestId("chat-input"), "Friday 12:30 works.");
    fireEvent.press(v.getByTestId("chat-quick-reply-0"));
    expect(v.getByTestId("chat-input").props.value).toBe(
      "Moved it for you Friday 12:30 works.",
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    expect(h.chat.sendCalls.map((c) => c.input.text)).toEqual([
      "Moved it for you Friday 12:30 works.",
    ]);

    // Send a workout: the picker titled for it, workouts only.
    fireEvent.press(v.getByTestId("chat-quick-workout"));
    expect(
      within(v.getByTestId("chat-link-picker")).getByText("Send a workout"),
    ).toBeTruthy();
    expect(v.getByTestId("chat-link-pick-workout-w1")).toBeTruthy();
    expect(v.queryByTestId("chat-link-pick-meal_plan-p1")).toBeNull();
    expect(v.queryByTestId("chat-link-pick-form-f1")).toBeNull();
    fireEvent.press(v.getByTestId("chat-link-pick-workout-w1"));
    expect(v.queryByTestId("chat-link-picker")).toBeNull();
    expect(v.getByText("Workout · Upper B")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    expect(h.chat.sendCalls[1]!.input.attachments).toEqual([
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w1",
        title: "Upper B",
      },
    ]);
  });

  it("Send a workout before the forms load still lists workouts; no route id is unavailable", async () => {
    mockFormsLoaded = false;
    delete mockParams.channelId;
    const { v } = await open();
    expect(v.getByText("This conversation isn't available.")).toBeTruthy();
    expect(v.queryByTestId("chat-quick-replies")).toBeNull();
    v.unmount();

    mockParams.channelId = "coach-rel-1";
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const again = await open();
    fireEvent.press(again.v.getByTestId("chat-attach"));
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    expect(again.v.getByTestId("chat-link-picker-empty-form")).toBeTruthy();
    fireEvent.press(again.v.getByTestId("chat-link-picker-close"));
    fireEvent.press(again.v.getByTestId("chat-quick-workout"));
    expect(again.v.getByTestId("chat-link-pick-workout-w1")).toBeTruthy();
    alert.mockRestore();
  });

  it("the Send a workout sheet keeps its title and sections while it closes; Attach reopens it for every kind", async () => {
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const { v } = await open();
    const picker = () => v.UNSAFE_getByType(ChatLinkPickerPresenter).props;
    const kinds = () =>
      (picker().sections as { kind: string }[]).map((s) => s.kind);

    fireEvent.press(v.getByTestId("chat-quick-workout"));
    expect(picker().visible).toBe(true);
    fireEvent.press(v.getByTestId("chat-link-pick-workout-w1"));
    // Closing (the slide-out): still "Send a workout", still workouts only.
    expect(picker().visible).toBe(false);
    expect(picker().title).toBe("Send a workout");
    expect(kinds()).toEqual(["workout"]);

    // Closing with the cross keeps the mode too.
    fireEvent.press(v.getByTestId("chat-quick-workout"));
    fireEvent.press(v.getByTestId("chat-link-picker-close"));
    expect(picker().visible).toBe(false);
    expect(picker().title).toBe("Send a workout");
    expect(kinds()).toEqual(["workout"]);

    // Attach opens it as "Add a link" with every kind, and keeps that on close.
    fireEvent.press(v.getByTestId("chat-attach"));
    await act(async () => alert.mock.calls[0]![2]![1]!.onPress!());
    expect(picker().visible).toBe(true);
    expect(picker().title).toBeUndefined();
    expect(kinds()).toEqual(["workout", "meal_plan", "form"]);
    fireEvent.press(v.getByTestId("chat-link-picker-close"));
    expect(picker().visible).toBe(false);
    expect(picker().title).toBeUndefined();
    expect(kinds()).toEqual(["workout", "meal_plan", "form"]);
    alert.mockRestore();
  });

  it("no quick replies in a read-only thread or for the athlete", async () => {
    const frozen = chatHarness({ channels: [channel({ state: "frozen" })] });
    const a = await open(frozen);
    expect(a.v.queryByTestId("chat-quick-replies")).toBeNull();
    a.v.unmount();

    useUserMode.setState({ mode: "athlete" });
    const b = await open();
    expect(b.v.getByTestId("chat-input")).toBeTruthy();
    expect(b.v.queryByTestId("chat-quick-replies")).toBeNull();
  });

  it("opened inside the client: back to the client, no week button", async () => {
    mockParams.channelId = "client-client-1";
    mockParams.back = "Priya Shah";
    mockParams.from = "client";
    const { v } = await open();
    expect(v.getByLabelText("Back to Priya Shah")).toBeTruthy();
    expect(v.queryByTestId("chat-thread-action")).toBeNull();
    expect(v.getByText("Can we swap Thursday?")).toBeTruthy();
    // C3.6b: the quick replies show inside the client too.
    expect(v.getByTestId("chat-quick-replies")).toBeTruthy();
  });

  it("athlete: attach goes straight to the photo, cyan bubbles, back to Coach", async () => {
    useUserMode.setState({ mode: "athlete" });
    const h = chatHarness({
      channels: [
        channel({
          otherParty: { id: "coach-1", name: "Ellie Hart", avatarUrl: null },
        }),
      ],
    });
    const { v } = await open(h);
    expect(v.getByLabelText("Back to Coach")).toBeTruthy();
    expect(v.queryByTestId("chat-thread-action")).toBeNull();
    expect(v.getByPlaceholderText("Message Ellie")).toBeTruthy();
    mockPick.mockResolvedValueOnce("file:///p.jpg");
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-attach"));
    });
    expect(v.getByTestId("chat-draft-photo")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-send"));
    });
    expect(h.chat.uploadCalls).toHaveLength(1);
    // The compressed JPEG is uploaded, not the camera original.
    expect(mockCompress).toHaveBeenCalledWith(
      { uri: "file:///p.jpg" },
      { maxEdge: 1600, quality: 0.8 },
    );
    expect(h.chat.uploadCalls[0]!.uri).toBe("file:///p-800kb.jpg");
  });

  it("passes the picker's size so the photo isn't upscaled or over the long-edge cap", async () => {
    useUserMode.setState({ mode: "athlete" });
    const { v } = await open();
    mockPick.mockResolvedValueOnce({
      uri: "file:///shot.jpg",
      width: 750,
      height: 1334,
    });
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-attach"));
    });
    expect(mockCompress).toHaveBeenCalledWith(
      { uri: "file:///shot.jpg", width: 750, height: 1334 },
      { maxEdge: 1600, quality: 0.8 },
    );
    expect(v.getByTestId("chat-draft-photo")).toBeTruthy();
  });

  it("a photo that can't be compressed isn't attached, and says so", async () => {
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    useUserMode.setState({ mode: "athlete" });
    const { v } = await open();
    mockPick.mockResolvedValueOnce("file:///broken.jpg");
    mockCompress.mockRejectedValueOnce(
      new Error("read failed (file): Photo file is empty"),
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-attach"));
    });
    expect(mockCompress).toHaveBeenCalledWith(
      { uri: "file:///broken.jpg" },
      { maxEdge: 1600, quality: 0.8 },
    );
    expect(v.queryByTestId("chat-draft-photo")).toBeNull();
    // The log names the failing step and what the picker handed over.
    expect(warn).toHaveBeenCalledWith(
      "[ChatThread] photo failed:",
      "read failed (file): Photo file is empty",
      { uri: "file:///broken.jpg", width: undefined, height: undefined },
    );
    expect(alert).toHaveBeenCalledWith(
      "Something went wrong",
      "We couldn't use that photo. Please try again.",
    );

    // A non-Error rejection is logged as-is.
    mockPick.mockResolvedValueOnce("file:///broken.jpg");
    mockCompress.mockRejectedValueOnce("native");
    await act(async () => {
      fireEvent.press(v.getByTestId("chat-attach"));
    });
    expect(warn).toHaveBeenLastCalledWith(
      "[ChatThread] photo failed:",
      "native",
      { uri: "file:///broken.jpg", width: undefined, height: undefined },
    );
    alert.mockRestore();
    warn.mockRestore();
  });

  it("shows system lines, photos and link cards from Stream", async () => {
    const h = chatHarness();
    const { v } = await open(h);
    await act(async () =>
      h.chat.emit({
        type: "message",
        channelId: "coach-rel-1",
        message: message("sys", "client-1", 3, {
          text: "Session moved",
          system: true,
        }),
      }),
    );
    await act(async () =>
      h.chat.emit({
        type: "message",
        channelId: "coach-rel-1",
        message: message("pic", "client-1", 4, {
          text: "",
          attachments: [
            { type: "image", url: "https://cdn/x.jpg" },
            {
              type: "link",
              link: { kind: "meal_plan", id: "p1", title: "Lean bulk" },
            },
          ],
        }),
      }),
    );
    expect(v.getByText("Session moved")).toBeTruthy();
    expect(v.getByTestId("chat-image-pic")).toBeTruthy();
    fireEvent.press(v.getByTestId("chat-link-meal_plan-p1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/(tabs)/library",
    });
  });
});

describe("helpers", () => {
  it("links open in the right place per role", () => {
    const f = { kind: "form" as const, id: "f", title: "F" };
    const w = { kind: "workout" as const, id: "w", title: "W" };
    const p = { kind: "meal_plan" as const, id: "p", title: "P" };
    expect(linkRoute(f, "coach")).toEqual({
      pathname: "/(app)/coach-forms/[id]",
      params: { id: "f" },
    });
    expect(linkRoute(w, "athlete")).toEqual({
      pathname: "/(app)/(tabs)/train",
    });
    expect(linkRoute(p, "athlete")).toEqual({ pathname: "/(app)/(tabs)/fuel" });
    expect(linkRoute(f, "athlete")).toEqual({
      pathname: "/(app)/(tabs)/train",
    });
    expect(useTrainSegment.getState().pendingSegment).toBe("Training");
  });

  it("thread notices", () => {
    expect(threadNotice("offline")).toMatch(/offline/);
    expect(threadNotice("not_configured")).toMatch(/aren't available/);
    expect(threadNotice("error")).toMatch(/Couldn't connect/);
    expect(threadNotice("ready")).toBeNull();
  });
});
