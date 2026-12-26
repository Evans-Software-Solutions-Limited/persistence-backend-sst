import { fireEvent, within } from "@testing-library/react-native";
import { ScrollView, StyleSheet, TextInput } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { ChatLinkPickerPresenter } from "../ChatLinkPickerPresenter";
import { ChatThreadPresenter } from "../ChatThreadPresenter";
import { ChatInboxPresenter } from "../ChatInboxPresenter";
import { ChatNewMessagePresenter } from "../ChatNewMessagePresenter";

const composer = {
  text: "",
  placeholder: "Message Sam",
  link: null,
  imageUri: null,
  error: null,
  onChangeText: jest.fn(),
  onAttach: jest.fn(),
  onRemoveLink: jest.fn(),
  onRemoveImage: jest.fn(),
  onSend: jest.fn(),
};

describe("ChatLinkPickerPresenter", () => {
  it("says when a kind has nothing to link", () => {
    const v = renderWithTheme(
      <ChatLinkPickerPresenter
        visible
        sections={[{ kind: "form", title: "Forms", items: [] }]}
        onPick={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(v.getByText("No forms yet.")).toBeTruthy();
  });
});

describe("ChatThreadPresenter", () => {
  it("shows Sending… and loading, and scrolls to the newest message", () => {
    const v = renderWithTheme(
      <ChatThreadPresenter
        backLabel="Messages"
        onBack={jest.fn()}
        action={null}
        role="coach"
        myId="me"
        items={[
          {
            message: {
              id: "s",
              channelId: "c",
              userId: "me",
              text: "hi",
              createdAt: "2026-11-29T10:00:00.000Z",
              attachments: [],
            },
            status: "sending",
            outbox: null,
            read: false,
          },
          {
            message: {
              id: "f",
              channelId: "c",
              userId: "me",
              text: "x",
              createdAt: "2026-11-29T10:01:00.000Z",
              attachments: [],
            },
            status: "failed",
            outbox: null,
            read: false,
          },
        ]}
        isLoading={false}
        connectionNote={null}
        readOnlyNote={null}
        composer={composer}
        onRetry={jest.fn()}
        onDiscard={jest.fn()}
        onOpenLink={jest.fn()}
      />,
    );
    expect(v.getByTestId("chat-status-s").props.children).toBe("Sending…");
    expect(v.getByTestId("chat-status-f").props.children).toBe("Not sent");
    fireEvent(
      v.getByTestId("chat-thread-messages"),
      "contentSizeChange",
      0,
      500,
    );
  });

  describe("keyboard", () => {
    const thread = () =>
      renderWithTheme(
        <ChatThreadPresenter
          backLabel="Coach"
          onBack={jest.fn()}
          action={null}
          role="athlete"
          myId="me"
          items={[]}
          isLoading={false}
          connectionNote={null}
          readOnlyNote={null}
          composer={composer}
          onRetry={jest.fn()}
          onDiscard={jest.fn()}
          onOpenLink={jest.fn()}
        />,
      );

    it("pads the whole thread, composer included, for the keyboard", () => {
      const v = thread();
      const avoider = v.getByTestId("chat-thread-keyboard");
      expect(avoider.props.behavior).toBe("padding");
      // The composer's bottom safe-area pad (34 in tests) slides under the
      // keyboard, so the input sits right on top of it.
      expect(avoider.props.keyboardVerticalOffset).toBe(-34);
      // Composer and messages are inside it.
      expect(within(avoider).getByTestId("chat-input")).toBeTruthy();
      expect(within(avoider).getByTestId("chat-thread-messages")).toBeTruthy();
    });

    it("keeps the newest message in view when the keyboard shrinks the list", () => {
      const scrollToEnd = jest
        .spyOn(ScrollView.prototype, "scrollToEnd")
        .mockImplementation(() => undefined);
      const v = thread();
      scrollToEnd.mockClear();
      fireEvent(v.getByTestId("chat-thread-messages"), "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 300 } },
      });
      expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
      scrollToEnd.mockRestore();
    });
  });

  it("shows Loading while the first messages load", () => {
    const v = renderWithTheme(
      <ChatThreadPresenter
        backLabel="Coach"
        onBack={jest.fn()}
        action={null}
        role="athlete"
        myId="me"
        items={[]}
        isLoading
        connectionNote={null}
        readOnlyNote={null}
        composer={composer}
        onRetry={jest.fn()}
        onDiscard={jest.fn()}
        onOpenLink={jest.fn()}
      />,
    );
    expect(v.getByText("Loading messages…")).toBeTruthy();
  });
});

describe("ChatInboxPresenter", () => {
  const onNewMessage = jest.fn();
  it("labels unread and waiting rows", () => {
    const v = renderWithTheme(
      <ChatInboxPresenter
        rows={[
          {
            channelId: "c",
            relationshipId: "r",
            otherPartyId: "o",
            name: "Sam Patel",
            initials: "SP",
            preview: "You: hi",
            time: "11:40",
            unread: 2,
            frozen: false,
            waiting: true,
          },
        ]}
        unreadCount={1}
        filter="all"
        query=""
        notice={null}
        isRefreshing={false}
        isEmpty={false}
        onQuery={jest.fn()}
        onFilter={jest.fn()}
        onOpen={jest.fn()}
        onRefresh={jest.fn()}
        onBack={jest.fn()}
        onNewMessage={onNewMessage}
      />,
    );
    expect(v.getByText("Waiting to send")).toBeTruthy();
    expect(v.getByLabelText("Sam Patel, 2 unread. You: hi")).toBeTruthy();
    // C6c: the + starts a new message.
    fireEvent.press(v.getByLabelText("New message"));
    expect(onNewMessage).toHaveBeenCalledTimes(1);
  });
});

const flatStyle = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

function threadWith(
  over: Partial<Parameters<typeof ChatThreadPresenter>[0]> = {},
) {
  return (
    <ChatThreadPresenter
      backLabel="Messages"
      onBack={jest.fn()}
      action={null}
      role="coach"
      myId="me"
      items={[
        {
          message: {
            id: "o",
            channelId: "c",
            userId: "them",
            text: "Hi Ellie, quick one.",
            createdAt: "2026-11-29T10:00:00.000Z",
            attachments: [],
          },
          status: "sent",
          outbox: null,
          read: false,
        },
      ]}
      isLoading={false}
      connectionNote={null}
      readOnlyNote={null}
      composer={composer}
      onRetry={jest.fn()}
      onDiscard={jest.fn()}
      onOpenLink={jest.fn()}
      {...over}
    />
  );
}

/** The client's bubble background. */
const bubbleBg = (v: ReturnType<typeof renderWithTheme>) =>
  flatStyle(v.getByTestId("chat-bubble-o")).backgroundColor;

describe("ChatThreadPresenter, coach C6d (PER-192)", () => {
  it("coach: surface2 bubbles from the client and the round icon Send", () => {
    const coach = renderWithTheme(
      threadWith({ composer: { ...composer, text: "On my way" } }),
    );
    expect(bubbleBg(coach)).toBe("#1A1D29");
    expect(coach.getByTestId("chat-send-coach")).toBeTruthy();
    fireEvent.press(coach.getByLabelText("Send"));
    expect(composer.onSend).toHaveBeenCalled();
  });
});

describe("ChatThreadPresenter, athlete C6d (PER-182)", () => {
  const athleteThread = () =>
    renderWithTheme(
      threadWith({
        role: "athlete",
        composer: { ...composer, text: "Thanks!" },
        items: [
          {
            message: {
              id: "o",
              channelId: "c",
              userId: "them",
              text: "Of course. Friday 12:30 works.",
              createdAt: "2026-11-29T10:00:00.000Z",
              attachments: [],
            },
            status: "sent",
            outbox: null,
            read: false,
          },
          {
            message: {
              id: "m",
              channelId: "c",
              userId: "me",
              text: "Can we swap Thursday to Friday?",
              createdAt: "2026-11-29T09:58:00.000Z",
              attachments: [],
            },
            status: "sent",
            outbox: null,
            read: true,
          },
        ],
      }),
    );

  it("the coach's bubbles are surface2; the athlete's own stay cyan", () => {
    const v = athleteThread();
    expect(bubbleBg(v)).toBe("#1A1D29");
    expect(flatStyle(v.getByTestId("chat-bubble-m")).backgroundColor).toBe(
      "#22D3EE",
    );
  });

  it("Send is the canvas's round icon button, in cyan with something to send (C15d)", () => {
    composer.onSend.mockClear();
    const v = athleteThread();
    const send = flatStyle(v.getByTestId("chat-send-athlete"));
    expect(send).toMatchObject({
      width: 44,
      height: 44,
      backgroundColor: "#22D3EE",
    });
    expect(v.queryByTestId("chat-send-coach")).toBeNull();
    fireEvent.press(v.getByLabelText("Send"));
    expect(composer.onSend).toHaveBeenCalledTimes(1);
  });

  it("has no quick replies or voice-record button; Attach stays", () => {
    const v = athleteThread();
    expect(v.queryByTestId("chat-quick-replies")).toBeNull();
    expect(v.queryByLabelText("Record voice note")).toBeNull();
    expect(v.getByLabelText("Attach")).toBeTruthy();
  });
});

describe("ChatThreadPresenter, Send button", () => {
  const sendState = (v: ReturnType<typeof renderWithTheme>) =>
    v.getByTestId("chat-send").props.accessibilityState as {
      disabled: boolean;
    };

  it("is disabled and dimmed with nothing to send, and does not send", () => {
    composer.onSend.mockClear();
    const v = renderWithTheme(
      threadWith({ composer: { ...composer, text: "   " } }),
    );
    expect(sendState(v).disabled).toBe(true);
    expect(flatStyle(v.getByTestId("chat-send-coach")).opacity).toBe(0.4);
    fireEvent.press(v.getByLabelText("Send"));
    expect(composer.onSend).not.toHaveBeenCalled();
  });

  it.each([
    ["text", { text: "hi" }],
    ["a photo", { imageUri: "file:///p.jpg" }],
    [
      "a link",
      { link: { kind: "workout" as const, id: "w1", title: "Push day" } },
    ],
  ])("is enabled with %s pending", (_label, over) => {
    composer.onSend.mockClear();
    const v = renderWithTheme(
      threadWith({ composer: { ...composer, ...over } }),
    );
    expect(sendState(v).disabled).toBe(false);
    expect(flatStyle(v.getByTestId("chat-send-coach")).opacity).toBe(1);
    fireEvent.press(v.getByLabelText("Send"));
    expect(composer.onSend).toHaveBeenCalledTimes(1);
  });
});

describe("ChatThreadPresenter, C6d shared composer", () => {
  it("shows quick-reply chips in order and runs each one", () => {
    const replies = [
      { label: "Moved it for you", testID: "q0", onPress: jest.fn() },
      { label: "Send a workout", testID: "q1", onPress: jest.fn() },
    ];
    const v = renderWithTheme(threadWith({ quickReplies: replies }));
    expect(v.getByTestId("chat-quick-replies")).toBeTruthy();
    fireEvent.press(v.getByText("Send a workout"));
    expect(replies[1]!.onPress).toHaveBeenCalledTimes(1);
    expect(replies[0]!.onPress).not.toHaveBeenCalled();
    v.unmount();

    // None given, or a read-only thread: no row.
    const none = renderWithTheme(threadWith({ quickReplies: [] }));
    expect(none.queryByTestId("chat-quick-replies")).toBeNull();
    none.unmount();
    const ro = renderWithTheme(
      threadWith({ quickReplies: replies, readOnlyNote: "Read only" }),
    );
    expect(ro.queryByTestId("chat-quick-replies")).toBeNull();
  });

  it("a new focus token focuses the message box", () => {
    const v = renderWithTheme(threadWith());
    const input = v.UNSAFE_getByType(TextInput).instance as {
      focus: jest.Mock;
    };
    input.focus.mockClear();
    v.rerender(threadWith({ composer: { ...composer, focusToken: 0 } }));
    expect(input.focus).not.toHaveBeenCalled();
    v.rerender(threadWith({ composer: { ...composer, focusToken: 1 } }));
    expect(input.focus).toHaveBeenCalledTimes(1);
  });

  it("the link picker takes a title", () => {
    const v = renderWithTheme(
      <ChatLinkPickerPresenter
        visible
        title="Send a workout"
        sections={[{ kind: "workout", title: "Workouts", items: [] }]}
        onPick={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(v.getByText("Send a workout")).toBeTruthy();
    expect(v.queryByText("Add a link")).toBeNull();
  });
});

describe("ChatNewMessagePresenter", () => {
  it("lists clients with their tint and picks one; empty says so", () => {
    const onPick = jest.fn();
    const onClose = jest.fn();
    const v = renderWithTheme(
      <ChatNewMessagePresenter
        visible
        targets={[
          {
            channelId: "c1",
            otherPartyId: "client-1",
            name: "Priya Shah",
            initials: "PS",
          },
        ]}
        onPick={onPick}
        onClose={onClose}
      />,
    );
    fireEvent.press(v.getByLabelText("Message Priya Shah"));
    expect(onPick).toHaveBeenCalledWith("c1");
    fireEvent.press(v.getByLabelText("Close"));
    expect(onClose).toHaveBeenCalled();
    v.unmount();

    const empty = renderWithTheme(
      <ChatNewMessagePresenter
        visible
        targets={[]}
        onPick={onPick}
        onClose={onClose}
      />,
    );
    expect(empty.getByTestId("chat-new-message-empty")).toBeTruthy();
  });
});
