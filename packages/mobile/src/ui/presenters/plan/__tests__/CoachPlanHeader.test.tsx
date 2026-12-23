import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { CoachPlanHeader, type CoachPlanHeaderProps } from "../CoachPlanHeader";

const ELLIE = {
  firstName: "Ellie",
  initials: "EH",
  subtitle: "Coaching you since August · Lean bulk",
};
const LATEST = {
  preview: "Great week. Squat looked strong, so add 2.5 kg on Lower A.",
  time: "Yesterday",
  quoted: true,
};

const show = (
  messages: CoachPlanHeaderProps["messages"],
  coach: CoachPlanHeaderProps["coach"] = ELLIE,
) => renderWithTheme(<CoachPlanHeader coach={coach} messages={messages} />);

describe("CoachPlanHeader (PER-247, T1)", () => {
  it("names the coach, quotes their latest message, and opens the thread", () => {
    const onOpen = jest.fn();
    const v = show({ latest: LATEST, unread: true, onOpen });
    expect(v.getByText("Coaching with Ellie")).toBeTruthy();
    expect(v.getByText(`“${LATEST.preview}”`)).toBeTruthy();
    expect(v.getByText("Yesterday")).toBeTruthy();
    expect(v.getByTestId("coach-tab-messages-unread")).toBeTruthy();
    expect(v.queryByText(ELLIE.subtitle)).toBeNull();
    fireEvent.press(
      v.getByLabelText(
        `Coaching with Ellie. Yesterday, unread: ${LATEST.preview}`,
      ),
    );
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("the athlete's own message isn't quoted, and a read one has no dot", () => {
    const v = show({
      latest: { ...LATEST, preview: "You: Thanks!", quoted: false },
      unread: false,
      onOpen: jest.fn(),
    });
    expect(v.getByText("You: Thanks!")).toBeTruthy();
    expect(v.queryByTestId("coach-tab-messages-unread")).toBeNull();
  });

  it("before any message: invites one, with no time or dot", () => {
    const onOpen = jest.fn();
    const v = show({ latest: null, unread: true, onOpen });
    expect(v.getByText("No messages yet. Say hello.")).toBeTruthy();
    expect(v.queryByTestId("coach-tab-messages-time")).toBeNull();
    expect(v.queryByTestId("coach-tab-messages-unread")).toBeNull();
    fireEvent.press(v.getByLabelText("Message Ellie"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("while the conversation isn't ready: says so, nothing to tap", () => {
    const v = show({ latest: LATEST, unread: true, onOpen: null });
    expect(
      v.getByText(
        "Messages with Ellie open here once your conversation is ready.",
      ),
    ).toBeTruthy();
    expect(v.queryByTestId("coach-tab-messages")).toBeNull();
    expect(v.queryByTestId("coach-tab-messages-unread")).toBeNull();
  });

  it("with Messages off: how long they've coached, nothing to tap", () => {
    const v = show(null);
    expect(v.getByText(ELLIE.subtitle)).toBeTruthy();
    expect(v.queryByTestId("coach-tab-messages")).toBeNull();
  });

  it("a blank name reads 'Your coach', never 'Coaching with '", () => {
    const nameless = { ...ELLIE, firstName: "" };
    const v = show(
      { latest: null, unread: false, onOpen: jest.fn() },
      nameless,
    );
    expect(v.getByText("Your coach")).toBeTruthy();
    expect(v.getByLabelText("Message your coach")).toBeTruthy();
    v.unmount();
    expect(
      show({ latest: null, unread: false, onOpen: null }, nameless).getByText(
        "Messages with your coach open here once your conversation is ready.",
      ),
    ).toBeTruthy();
  });
});

describe("CoachPlanHeader in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("says the whole sentence with and without the coach's name", () => {
    const onOpen = jest.fn();
    const named = show({ latest: LATEST, unread: true, onOpen });
    expect(leftAfterGerman(named)).toEqual([]);
    expect(named.getByText("Coaching mit Ellie")).toBeTruthy();
    expect(named.getByLabelText(/Yesterday, ungelesen: Great/)).toBeTruthy();
    named.unmount();
    backToEnglish();
    const unnamed = show(
      { latest: null, unread: false, onOpen },
      { ...ELLIE, firstName: "" },
    );
    expect(unnamed.getByLabelText("Message your coach")).toBeTruthy();
    expect(leftAfterGerman(unnamed)).toEqual([]);
    expect(unnamed.getByText("Dein Coach")).toBeTruthy();
    expect(unnamed.getByLabelText("Nachricht an deinen Coach")).toBeTruthy();
  });
});
