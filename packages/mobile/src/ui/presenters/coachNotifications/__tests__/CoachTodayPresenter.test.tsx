import { fireEvent } from "@testing-library/react-native";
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
import { renderWithTheme } from "../../../../../__tests__/test-utils";

/** PER-186: the coach Today on iPhone follows canvas C2b. */

const noop = () => {};

const row = (over: Partial<TodayRowVM> = {}): TodayRowVM => ({
  eventId: "r1",
  name: "Sam Patel",
  initials: "SP",
  label: "Weekly check-in",
  tone: "violet",
  badge: "answers",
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
    next: {
      time: "12:30",
      title: "Priya Shah",
      kind: "Video call",
      video: true,
    },
    filters: [{ id: "all", label: "All", count: 2 }],
    filter: "all",
    rows: [
      row(),
      row({
        eventId: "r2",
        name: "Jade Moss",
        label: "Missed weekly check-in",
        tone: "ember",
        badge: "missed",
        actionLabel: "Message",
      }),
      row({ eventId: "r3", badge: null }),
    ],
    moreLabel: null,
    unreadCount: 0,
    notice: null,
    isLoading: false,
    loadError: null,
    isRefreshing: false,
    onRefresh: noop,
    onFilter: noop,
    onShowMore: noop,
    onOpenNotifications: noop,
    onShowCalendar: noop,
    onInviteClient: noop,
    onOpenPerson: noop,
    onAction: noop,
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
    expect(label.letterSpacing).toBe(1.6);
    expect(label.fontSize).toBe(10);
    const number = textStyle(v.getByText("9", { exact: false }));
    expect(String(number.fontFamily)).toMatch(/mono/i);
    expect(number.fontSize).toBe(20);
  });

  it("header: 44px round Search, bell and invite; no Calendar icon (PER-195)", () => {
    const onOpenSearch = jest.fn();
    const v = renderWithTheme(
      <CoachTodayPresenter {...props({ onOpenSearch, unreadCount: 3 })} />,
    );
    fireEvent.press(v.getByLabelText("Search clients"));
    expect(onOpenSearch).toHaveBeenCalled();
    expect(v.queryByTestId("coach-today-calendar")).toBeNull();
    expect(v.getByLabelText("Notifications, 3 unread")).toBeTruthy();
    const circle = viewStyle(v.getByTestId("coach-today-search-circle"));
    expect(circle.width).toBe(44);
    expect(circle.height).toBe(44);
    expect(circle.borderRadius ?? circle.borderTopLeftRadius).toBe(9999);
  });

  it("without a search handler there is no Search button", () => {
    const v = renderWithTheme(<CoachTodayPresenter {...props()} />);
    expect(v.queryByLabelText("Search clients")).toBeNull();
  });

  it("queue rows: uppercase eyebrow and a badge for known kinds", () => {
    const v = renderWithTheme(<CoachTodayPresenter {...props()} />);
    const eyebrow = textStyle(v.getByTestId("coach-today-label-r1"));
    expect(eyebrow.textTransform).toBe("uppercase");
    expect(eyebrow.letterSpacing).toBe(1.4);
    expect(v.getByTestId("coach-today-badge-r1")).toBeTruthy();
    expect(v.getByTestId("coach-today-badge-r2")).toBeTruthy();
    expect(v.queryByTestId("coach-today-badge-r3")).toBeNull();
  });

  it("the Next row is a button with a chevron when it can open", () => {
    const onOpenNext = jest.fn();
    const v = renderWithTheme(
      <CoachTodayPresenter {...props({ onOpenNext })} />,
    );
    fireEvent.press(v.getByLabelText("Next 12:30, Priya Shah, Video call"));
    expect(onOpenNext).toHaveBeenCalled();
  });

  it("the Next row is plain text when nothing opens it", () => {
    const v = renderWithTheme(
      <CoachTodayPresenter
        {...props({
          next: {
            time: "17:00",
            title: "Upper A",
            kind: "Your training",
            video: false,
          },
        })}
      />,
    );
    expect(v.getByTestId("coach-today-next")).toBeTruthy();
    expect(v.queryByLabelText(/^Next 17:00/)).toBeNull();
    expect(v.getByText(/Upper A · Your training/)).toBeTruthy();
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
    // Tabs, not pills: 24pt open, 18pt not.
    expect(textStyle(v.getByText("Queue")).fontSize).toBe(24);
    expect(textStyle(v.getByText("Calendar")).fontSize).toBe(18);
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
