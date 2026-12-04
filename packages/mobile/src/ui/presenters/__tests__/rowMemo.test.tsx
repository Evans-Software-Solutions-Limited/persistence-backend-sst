import { useState } from "react";
import { fireEvent } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { makeNotification } from "@/application/notifications/__tests__/notification.fixture";

/**
 * spec-12.5 (T-12.5.2, PER-163): the heavy rows are memoised, and a parent
 * re-render that changes nothing about a row must not re-render it. Each row
 * is counted through a leaf it always renders.
 */

const mockAvatar = jest.fn();
jest.mock("@/ui/components/foundation/Avatar", () => {
  const actual = jest.requireActual("@/ui/components/foundation/Avatar");
  const React = jest.requireActual("react") as typeof import("react");
  return {
    ...actual,
    Avatar: (props: { initials: string }) => {
      mockAvatar(props.initials);
      return React.createElement(actual.Avatar, props);
    },
  };
});

const mockMedal = jest.fn();
jest.mock("@/ui/components/icons", () => {
  const actual = jest.requireActual("@/ui/components/icons");
  const React = jest.requireActual("react") as typeof import("react");
  return {
    ...actual,
    IconMedal: (props: object) => {
      mockMedal();
      return React.createElement(actual.IconMedal, props);
    },
  };
});

const mockRelativeTime = jest.fn();
jest.mock("@/application/notifications/grouping", () => {
  const actual = jest.requireActual("@/application/notifications/grouping");
  return {
    ...actual,
    relativeTime: (...args: unknown[]) => {
      mockRelativeTime(args[0]);
      return actual.relativeTime(...args);
    },
  };
});

// eslint-disable-next-line import/first
import { ClientsListPresenter } from "../coach/ClientsListPresenter";
// eslint-disable-next-line import/first
import { makeTrainerClients } from "../coach/__tests__/trainerClients.fixture";
// eslint-disable-next-line import/first
import { PRCard } from "@/ui/components/composite/PRCard";
// eslint-disable-next-line import/first
import { NotificationRowPresenter } from "@/ui/components/notifications/NotificationRow";

beforeEach(() => {
  mockAvatar.mockClear();
  mockMedal.mockClear();
  mockRelativeTime.mockClear();
});

/** A parent with unrelated state: pressing "tick" re-renders it. */
function Parent({ children }: { children: (tick: number) => React.ReactNode }) {
  const [tick, setTick] = useState(0);
  return (
    <>
      <Pressable testID="tick" onPress={() => setTick((t) => t + 1)}>
        <Text>{tick}</Text>
      </Pressable>
      {children(tick)}
    </>
  );
}

describe("ClientRow (Clients roster)", () => {
  // PER-188: the clock now shows in the check-in line ("Overdue 4 d").
  const roster = makeTrainerClients().map((c) =>
    c.id === "c-tom"
      ? {
          ...c,
          checkIn: {
            state: "overdue" as const,
            at: "2026-06-18T09:00:00.000Z",
          },
        }
      : c,
  );
  const props = {
    clients: roster,
    activeCount: 5,
    searchQuery: "",
    onSearchChange: jest.fn(),
    filter: "all" as const,
    onFilterChange: jest.fn(),
    isLoading: false,
    error: null,
    onRefresh: jest.fn(),
    onInvite: jest.fn(),
    onOpenClient: jest.fn(),
    onSwitchToAthlete: jest.fn(),
  };

  it("doesn't re-render rows when only the refresh state changes, with the default clock", () => {
    // No `now` prop: the container doesn't pass one.
    const v = renderWithTheme(
      <ClientsListPresenter {...props} isRefreshing={false} />,
    );
    const perRow = roster.length;
    expect(mockAvatar).toHaveBeenCalledTimes(perRow);

    v.rerender(<ClientsListPresenter {...props} isRefreshing />);
    v.rerender(<ClientsListPresenter {...props} isRefreshing={false} />);
    expect(mockAvatar).toHaveBeenCalledTimes(perRow);
  });

  it("re-stamps the clock (and re-renders rows) when the roster is re-read", () => {
    const spy = jest.spyOn(Date, "now");
    spy.mockReturnValue(Date.parse("2026-06-22T09:00:00.000Z"));
    const v = renderWithTheme(
      <ClientsListPresenter {...props} isRefreshing={false} />,
    );
    expect(v.getAllByText(/Overdue 4 d/).length).toBeGreaterThan(0);

    spy.mockReturnValue(Date.parse("2026-06-23T09:00:00.000Z"));
    v.rerender(
      <ClientsListPresenter
        {...props}
        clients={[...roster]}
        isRefreshing={false}
      />,
    );
    expect(mockAvatar).toHaveBeenCalledTimes(roster.length * 2);
    expect(v.getAllByText(/Overdue 5 d/).length).toBeGreaterThan(0);
    spy.mockRestore();
  });
});

describe("PRCard", () => {
  it("doesn't re-render on an unrelated parent update", () => {
    const v = renderWithTheme(
      <Parent>
        {() => (
          <PRCard exerciseName="Squat" value={140} unit="kg" date="Today" />
        )}
      </Parent>,
    );
    expect(mockMedal).toHaveBeenCalledTimes(1);
    fireEvent.press(v.getByTestId("tick"));
    fireEvent.press(v.getByTestId("tick"));
    expect(v.getByText("2")).toBeTruthy();
    expect(mockMedal).toHaveBeenCalledTimes(1);
  });
});

describe("NotificationRowPresenter", () => {
  it("doesn't re-render on an unrelated parent update, given a stable onPress", () => {
    const notification = makeNotification();
    const onPress = jest.fn();
    const now = Date.parse("2026-06-07T12:00:00.000Z");
    const v = renderWithTheme(
      <Parent>
        {() => (
          <NotificationRowPresenter
            notification={notification}
            onPress={onPress}
            now={now}
          />
        )}
      </Parent>,
    );
    expect(mockRelativeTime).toHaveBeenCalledTimes(1);
    fireEvent.press(v.getByTestId("tick"));
    expect(v.getByText("1")).toBeTruthy();
    expect(mockRelativeTime).toHaveBeenCalledTimes(1);
  });
});
