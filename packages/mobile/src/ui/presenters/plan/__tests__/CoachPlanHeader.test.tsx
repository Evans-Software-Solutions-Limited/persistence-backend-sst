import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import {
  darkColoursIn,
  fireEvent,
  renderInLight,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { CoachPlanHeader, type CoachPlanHeaderProps } from "../CoachPlanHeader";

const SAM = {
  firstName: "Sam",
  initials: "SL",
  subtitle: "Coaching you since August · Lean bulk",
};
const NAMELESS = { ...SAM, firstName: " " };
const LATEST = {
  preview: "Great week. Squat looked strong, so add 2.5 kg on Lower A.",
  time: "Yest.",
};
const onOpen = jest.fn();
type Messages = NonNullable<CoachPlanHeaderProps["messages"]>;
const chat = (over: Partial<Messages> = {}): Messages => ({
  latest: LATEST,
  unread: 0,
  onOpen,
  ...over,
});

const show = (
  messages: CoachPlanHeaderProps["messages"],
  coach: CoachPlanHeaderProps["coach"] = SAM,
) => renderWithTheme(<CoachPlanHeader coach={coach} messages={messages} />);

/** The one button, with its spoken label. */
const press = (v: ReturnType<typeof show>, label: string) => {
  expect(v.getAllByRole("button")).toHaveLength(1);
  onOpen.mockClear();
  fireEvent.press(v.getByRole("button", { name: label }));
  expect(onOpen).toHaveBeenCalledTimes(1);
};

describe("Chat on Train › Plan (PER-262)", () => {
  it("unread: the message in a bubble, a way to reply, and how many", () => {
    const v = show(chat({ unread: 3 }));
    expect(v.getByText("Chat")).toBeTruthy();
    expect(v.getByText("SL")).toBeTruthy();
    expect(v.getByTestId("coach-tab-messages-bubble")).toBeTruthy();
    expect(v.getByText(LATEST.preview)).toBeTruthy();
    expect(v.getByText("Yest.")).toBeTruthy();
    expect(v.getByText("Reply to Sam")).toBeTruthy();
    expect(v.getByText("3")).toBeTruthy();
    expect(v.queryByText("Coaching with Sam")).toBeNull();
    press(v, `Chat to Sam. 3 unread. Yest.: ${LATEST.preview}`);
  });

  it.each([
    [1, "1"],
    [99, "99"],
    [100, "99+"],
  ])("%i unread shows %s, and is spoken in full", (unread, shown) => {
    const v = show(chat({ unread }));
    expect(v.getByText(shown)).toBeTruthy();
    expect(
      v.getByLabelText(new RegExp(`\\. ${unread} unread\\.`)),
    ).toBeTruthy();
  });

  it("read: one quiet line with the coach, the time and the message", () => {
    const v = show(chat());
    expect(v.getByText("Chat")).toBeTruthy();
    expect(v.getByText("Sam")).toBeTruthy();
    expect(v.getByText("Yest.")).toBeTruthy();
    expect(v.getByText(LATEST.preview).props.numberOfLines).toBe(1);
    expect(v.queryByText("Reply to Sam")).toBeNull();
    expect(v.queryByTestId("coach-tab-messages-bubble")).toBeNull();
    expect(v.queryByTestId("coach-tab-messages-unread")).toBeNull();
    press(v, `Chat to Sam. Yest.: ${LATEST.preview}`);
  });

  it("no messages yet: invites one, with no time or number", () => {
    const v = show(chat({ latest: null, unread: 2 }));
    expect(v.getByText("Chat to Sam")).toBeTruthy();
    expect(v.getByText("No messages yet. Say hello.")).toBeTruthy();
    expect(v.queryByTestId("coach-tab-messages-time")).toBeNull();
    expect(v.queryByTestId("coach-tab-messages-unread")).toBeNull();
    press(v, "Chat to Sam. No messages yet. Say hello.");
  });

  it("not ready: the heading says so, with nothing to tap", () => {
    const v = show(chat({ unread: 1, onOpen: null }));
    expect(v.getByText("Chat")).toBeTruthy();
    expect(
      v.getByText(
        "Messages with Sam open here once your conversation is ready.",
      ),
    ).toBeTruthy();
    expect(v.queryByRole("button")).toBeNull();
    expect(v.queryByText(LATEST.preview)).toBeNull();
  });

  it("Messages off: no Chat, only who coaches them and since when", () => {
    const v = show(null);
    expect(v.queryByText("Chat")).toBeNull();
    expect(v.getByText("Coaching with Sam")).toBeTruthy();
    expect(v.getByText(SAM.subtitle)).toBeTruthy();
    expect(v.queryByRole("button")).toBeNull();
  });

  it("a coach with no name is 'your coach' in every state", () => {
    const unread = show(chat({ unread: 1 }), NAMELESS);
    expect(unread.getByText("Reply to your coach")).toBeTruthy();
    press(unread, `Chat to your coach. 1 unread. Yest.: ${LATEST.preview}`);
    unread.unmount();
    const read = show(chat(), NAMELESS);
    expect(read.getByText("Your coach")).toBeTruthy();
    read.unmount();
    const none = show(chat({ latest: null }), NAMELESS);
    expect(none.getByText("Chat to your coach")).toBeTruthy();
    none.unmount();
    const waiting = show(chat({ onOpen: null }), NAMELESS);
    expect(
      waiting.getByText(
        "Messages with your coach open here once your conversation is ready.",
      ),
    ).toBeTruthy();
    waiting.unmount();
    expect(show(null, NAMELESS).getByText("Your coach")).toBeTruthy();
  });

  it.each([
    ["unread", chat({ unread: 3 })],
    ["read", chat()],
    ["none", chat({ latest: null })],
    ["not ready", chat({ onOpen: null })],
    ["off", null],
  ])("%s has no dark colours in light mode", (_, messages) => {
    const v = renderInLight(
      <CoachPlanHeader coach={SAM} messages={messages} />,
    );
    expect(darkColoursIn(v)).toEqual([]);
  });
});

describe("Chat in German (PER-246)", () => {
  afterEach(backToEnglish);

  it.each([
    [
      SAM,
      chat({ unread: 3 }),
      "Sam antworten",
      /^Mit Sam chatten\. 3 ungelesen\./,
    ],
    [SAM, chat({ latest: null }), "Mit Sam chatten", /Noch keine Nachrichten/],
    [NAMELESS, chat({ unread: 1 }), "Deinem Coach antworten", /1 ungelesen/],
    [NAMELESS, chat({ latest: null }), "Mit deinem Coach chatten", /Sag Hallo/],
    [NAMELESS, chat(), "Dein Coach", /^Mit deinem Coach chatten\. Yest\./],
  ])("%#: %s", (coach, messages, words, label) => {
    const v = show(messages, coach);
    expect(leftAfterGerman(v, [LATEST.time])).toEqual([]);
    expect(v.getByText(words)).toBeTruthy();
    expect(v.getByLabelText(label)).toBeTruthy();
  });
});
