import { fireEvent, within } from "@testing-library/react-native";
import {
  StyleSheet,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import {
  CoachTodayPresenter,
  type CoachTodayPresenterProps,
  type TodayRowVM,
} from "@/ui/presenters/coachNotifications/CoachTodayPresenter";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";

/** PER-186: the coach Today on iPhone follows canvas C2b, flat since PER-247 (C1). */

const noop = () => {};

const row = (over: Partial<TodayRowVM> = {}): TodayRowVM => ({
  eventId: "r1",
  name: "Sam Patel",
  initials: "SP",
  label: "Weekly check-in",
  facts: "82.4 kg (+0.4) · 4 of 4 sessions",
  time: "2h",
  unread: true,
  actionLabel: "Review",
  canOpenPerson: true,
  ...over,
});

function props(
  over: Partial<CoachTodayPresenterProps> = {},
): CoachTodayPresenterProps {
  return {
    dateLabel: "Wed 28 Oct",
    cells: [
      { key: "need", value: "7", of: null, label: "Need you" },
      { key: "clients", value: "14", of: "/20", label: "Clients" },
      { key: "training", value: "9", of: "/14", label: "Training" },
      { key: "calories", value: "6", of: "/11", label: "Calories" },
    ],
    sessions: [],
    filters: [{ id: "all", label: "All", count: 2 }],
    filter: "all",
    rows: [
      row(),
      row({
        eventId: "r2",
        name: "Jade Moss",
        label: "Missed weekly check-in",
        actionLabel: "Message",
      }),
      row({ eventId: "r3", canOpenPerson: false }),
    ],
    moreLabel: null,
    notice: null,
    isLoading: false,
    loadError: null,
    isRefreshing: false,
    onRefresh: noop,
    onFilter: noop,
    onShowMore: noop,
    onShowCalendar: noop,
    onOpenPerson: noop,
    onAction: noop,
    onOpenSession: noop,
    onSessionAction: noop,
    ...over,
  };
}

const viewStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as StyleProp<TextStyle>) ??
    {}) as ViewStyle;
const textStyle = (n: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(n.props.style as StyleProp<TextStyle>) ??
    {}) as TextStyle;

describe("CoachTodayPresenter (C2b, PER-186)", () => {
  it("the strip is hairline rules, not a card, with per-area cells", () => {
    const v = renderWithTheme(<CoachTodayPresenter {...props()} />);
    const strip = viewStyle(v.getByTestId("coach-today-strip"));
    expect(strip.backgroundColor).toBeUndefined();
    expect(strip.borderRadius).toBeUndefined();
    expect(strip.borderTopWidth).toBe(1);
    expect(strip.borderBottomWidth).toBe(1);
    expect(strip.borderLeftWidth ?? 0).toBe(0);
    // Per area, never one blended "Adherence" cell (Brad, 3 Dec).
    expect(v.queryByText(/adherence/i)).toBeNull();
    expect(v.getByLabelText("9/14 Training")).toBeTruthy();
    expect(v.getByLabelText("6/11 Calories")).toBeTruthy();
    expect(v.getByLabelText("14/20 Clients")).toBeTruthy();
    // Cells after the first are split by a hairline.
    expect(
      viewStyle(v.getByTestId("coach-today-cell-need")).borderLeftWidth,
    ).toBe(0);
    expect(
      viewStyle(v.getByTestId("coach-today-cell-training")).borderLeftWidth,
    ).toBe(1);
  });

  it("strip labels are uppercase eyebrows; numbers are mono", () => {
    const v = renderWithTheme(<CoachTodayPresenter {...props()} />);
    const label = textStyle(v.getByText("Training"));
    expect(label.textTransform).toBe("uppercase");
    expect(label.letterSpacing).toBe(1.2);
    expect(label.fontSize).toBe(9.5);
    const number = textStyle(v.getByText("9", { exact: false }));
    expect(String(number.fontFamily)).toMatch(/mono/i);
    expect(number.fontSize).toBe(16);
  });

  it("header: avatar and bell only; Search and Invite are on Clients (PER-242)", () => {
    const v = renderWithTheme(<CoachTodayPresenter {...props()} />);
    const header = within(v.getByTestId("tab-header"));
    expect(header.getByTestId("header-avatar")).toBeTruthy();
    expect(header.getByTestId("header-bell")).toBeTruthy();
    expect(v.queryByLabelText("Search clients")).toBeNull();
    expect(v.queryByLabelText("Invite client")).toBeNull();
  });

  it("queue rows: a grey eyebrow, no type badge, the action as text (C1)", () => {
    const onAction = jest.fn();
    const onOpenPerson = jest.fn();
    const v = renderWithTheme(
      <CoachTodayPresenter {...props({ onAction, onOpenPerson })} />,
    );
    const eyebrow = textStyle(v.getByTestId("coach-today-label-r2"));
    expect(eyebrow.textTransform).toBe("uppercase");
    expect(eyebrow.color).toBe("#8A8A98");
    expect(v.queryByTestId(/^coach-today-badge/)).toBeNull();
    fireEvent.press(
      v.getByLabelText("Message: Jade Moss, Missed weekly check-in"),
    );
    expect(onAction).toHaveBeenCalledWith("r2");
    fireEvent.press(v.getByTestId("coach-today-person-r1"));
    expect(onOpenPerson).toHaveBeenCalledWith("r1");
    // Nobody to open: the person isn't a button.
    expect(v.queryByTestId("coach-today-person-r3")).toBeNull();
    expect(rawTextOutsideText(v)).toEqual([]);
  });

  it("booked sessions lead the queue: violet, amber until accepted (C4, C5)", () => {
    const onOpenSession = jest.fn();
    const onSessionAction = jest.fn();
    const v = renderWithTheme(
      <CoachTodayPresenter
        {...props({
          onOpenSession,
          onSessionAction,
          sessions: [
            {
              id: "s1",
              state: "Session today",
              at: "12:30",
              title: "Priya Shah",
              detail: "Video call · Lower Body check-in",
              time: "in 2 h",
              confirmed: true,
              action: { kind: "open", label: "Open" },
            },
            {
              id: "s2",
              state: "Not confirmed",
              at: "17:30",
              title: "Tom Reid",
              detail: "In person · Tom hasn’t accepted yet",
              time: "17:30",
              confirmed: false,
              action: { kind: "message", label: "Message", clientId: "c" },
            },
          ],
        })}
      />,
    );
    const order = within(v.getByTestId("coach-today-queue"))
      .getAllByTestId(/^coach-today-row-/)
      .map((n) => n.props.testID);
    expect([...new Set(order)]).toEqual([
      "coach-today-row-session-s1",
      "coach-today-row-session-s2",
      "coach-today-row-r1",
      "coach-today-row-r2",
      "coach-today-row-r3",
    ]);
    expect(v.queryByText(/^Next /)).toBeNull();
    expect(textStyle(v.getByTestId("coach-today-label-session-s1")).color).toBe(
      "#A78BFA",
    );
    const amber = v.getByTestId("coach-today-label-session-s2");
    expect(textStyle(amber).color).toBe("#FB923C");
    expect(v.getByText("Not confirmed · 17:30")).toBeTruthy();
    fireEvent.press(
      v.getByLabelText("Message: Tom Reid, Not confirmed · 17:30"),
    );
    expect(onSessionAction).toHaveBeenCalledWith("s2");
    fireEvent.press(
      v.getByLabelText(
        "Priya Shah: Session today · 12:30. Video call · Lower Body check-in",
      ),
    );
    expect(onOpenSession).toHaveBeenCalledWith("s1");
    expect(rawTextOutsideText(v)).toEqual([]);
  });

  it("only sessions left is not All clear", () => {
    const session = {
      id: "s1",
      state: "Session today",
      at: "12:30",
      title: "Priya Shah",
      detail: "Video call · 45 min",
      time: "in 2 h",
      confirmed: true,
      action: { kind: "open", label: "Open" },
    } as const;
    const v = renderWithTheme(
      <CoachTodayPresenter {...props({ rows: [], sessions: [session] })} />,
    );
    expect(v.queryByTestId("coach-today-empty")).toBeNull();
    v.unmount();
    const none = renderWithTheme(
      <CoachTodayPresenter {...props({ rows: [], sessions: [] })} />,
    );
    expect(none.getByTestId("coach-today-empty")).toBeTruthy();
  });
});

describe("CoachTodayPresenter — C4b Queue | Calendar tabs (PER-195)", () => {
  it("shows Queue open and Calendar beside it, in place of a Today title", () => {
    const onShowCalendar = jest.fn();
    const v = renderWithTheme(
      <CoachTodayPresenter {...props({ onShowCalendar })} />,
    );
    expect(v.queryByText("Today")).toBeNull();
    expect(v.getByTestId("today-tabs-date").props.children).toBe("Wed 28 Oct");
    const queue = v.getByTestId("today-tabs-queue");
    expect(queue.props.accessibilityState).toEqual({ selected: true });
    expect(
      v.getByTestId("today-tabs-calendar").props.accessibilityState,
    ).toEqual({ selected: false });
    // PER-242 (FC1): the tabs are the header's, underlined when open.
    expect(v.getByTestId("today-tabs-queue-underline")).toBeTruthy();
    expect(v.queryByTestId("today-tabs-calendar-underline")).toBeNull();
    fireEvent.press(queue);
    expect(onShowCalendar).not.toHaveBeenCalled();
    fireEvent.press(v.getByTestId("today-tabs-calendar"));
    expect(onShowCalendar).toHaveBeenCalledTimes(1);
  });

  it("the date eyebrow is the canvas grey, not violet", () => {
    const v = renderWithTheme(<CoachTodayPresenter {...props()} />);
    const date = textStyle(v.getByTestId("today-tabs-date"));
    expect(date.letterSpacing).toBe(2.6);
    expect(date.fontSize).toBe(11);
    expect(date.textTransform).toBe("uppercase");
  });
});
