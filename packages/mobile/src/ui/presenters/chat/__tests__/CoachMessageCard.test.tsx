import { StyleSheet } from "react-native";
import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { CoachMessageCard } from "../CoachMessageCard";

/**
 * PER-180: the Coach tab's latest message is C2e / C10p's plain hairline
 * row (no card): "Ellie" with "Yesterday", the message, a violet unread dot.
 */
const flat = (style: unknown): Record<string, unknown> =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

const LATEST = {
  preview: "Great week. Squat looked strong, so add 2.5 kg on Lower A.",
  time: "Yesterday",
};

describe("CoachMessageCard (C2e / C10p)", () => {
  it("names the coach and the time apart, the message under, and opens the thread", () => {
    const onOpen = jest.fn();
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName="Ellie"
        latest={LATEST}
        unread={1}
        available
        onOpen={onOpen}
      />,
    );
    expect(utils.getByText("Ellie")).toBeTruthy();
    expect(utils.getByTestId("coach-tab-messages-time")).toBeTruthy();
    expect(utils.getByText("Yesterday")).toBeTruthy();
    expect(utils.queryByText("Ellie · Yesterday")).toBeNull();
    expect(utils.getByText(LATEST.preview)).toBeTruthy();
    expect(utils.getByTestId("coach-tab-messages-unread")).toBeTruthy();
    expect(
      utils.getByLabelText(`Ellie, Yesterday, unread: ${LATEST.preview}`),
    ).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-tab-messages"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("is a hairline row, not a card: no fill, no radius, no side borders", () => {
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName="Ellie"
        latest={LATEST}
        unread={0}
        available
        onOpen={() => {}}
      />,
    );
    const row = flat(utils.getByTestId("coach-tab-messages-row").props.style);
    expect(row.backgroundColor).toBeUndefined();
    expect(row.borderRadius).toBeUndefined();
    expect(row.borderLeftWidth ?? 0).toBe(0);
    expect(row.borderBottomWidth).toBe(1);
    expect(utils.queryByTestId("coach-tab-messages-unread")).toBeNull();
  });

  it("under the header (nothing to fill in) it opens with its own top rule", () => {
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName="Ellie"
        latest={LATEST}
        unread={0}
        available
        onOpen={() => {}}
      />,
    );
    const row = flat(utils.getByTestId("coach-tab-messages-row").props.style);
    expect(row.borderTopWidth).toBe(1);
    expect(row.marginTop).toBe(18);
  });

  it("under To fill in it continues the list; before Done, Done's rule closes it", () => {
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName="Ellie"
        latest={LATEST}
        unread={0}
        available
        onOpen={() => {}}
        afterForms
        beforeDone
      />,
    );
    const row = flat(utils.getByTestId("coach-tab-messages-row").props.style);
    expect(row.borderTopWidth ?? 0).toBe(0);
    expect(row.marginTop ?? 0).toBe(0);
    expect(row.borderBottomWidth ?? 0).toBe(0);
  });

  it("before any message: invites one, with no time", () => {
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName="Ellie"
        latest={null}
        unread={0}
        available
        onOpen={() => {}}
      />,
    );
    expect(utils.getByText("No messages yet. Say hello.")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-messages-time")).toBeNull();
    expect(utils.getByLabelText("Message Ellie")).toBeTruthy();
  });

  it("while the conversation isn't ready: says so, nothing to tap", () => {
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName="Ellie"
        latest={null}
        unread={0}
        available={false}
        onOpen={() => {}}
      />,
    );
    expect(utils.getByTestId("coach-tab-messages-pending")).toBeTruthy();
    expect(utils.queryByTestId("coach-tab-messages")).toBeNull();
  });
});

describe("CoachMessageCard with a blank coach name", () => {
  it("reads 'Your coach' / 'Message your coach', never 'Message '", () => {
    const utils = renderWithTheme(
      <CoachMessageCard
        coachFirstName=""
        latest={null}
        unread={0}
        available
        onOpen={() => {}}
      />,
    );
    expect(utils.getByText("Your coach")).toBeTruthy();
    expect(utils.getByLabelText("Message your coach")).toBeTruthy();
    utils.unmount();

    const pending = renderWithTheme(
      <CoachMessageCard
        coachFirstName="  "
        latest={null}
        unread={0}
        available={false}
        onOpen={() => {}}
      />,
    );
    expect(
      pending.getByText(
        "Messages with your coach open here once your conversation is ready.",
      ),
    ).toBeTruthy();
  });
});
