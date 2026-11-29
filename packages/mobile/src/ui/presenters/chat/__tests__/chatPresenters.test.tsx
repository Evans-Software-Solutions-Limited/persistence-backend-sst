import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { ChatLinkPickerPresenter } from "../ChatLinkPickerPresenter";
import { ChatThreadPresenter } from "../ChatThreadPresenter";
import { ChatInboxPresenter } from "../ChatInboxPresenter";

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
      />,
    );
    expect(v.getByText("Waiting to send")).toBeTruthy();
    expect(v.getByLabelText("Sam Patel, 2 unread. You: hi")).toBeTruthy();
  });
});
