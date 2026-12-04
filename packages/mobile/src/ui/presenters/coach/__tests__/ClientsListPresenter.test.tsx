import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { StyleSheet } from "react-native";
import type { ApiError } from "@/shared/errors";
import {
  ClientsListPresenter,
  type ClientsListPresenterProps,
} from "../ClientsListPresenter";
import { FIXED_NOW, makeTrainerClients } from "./trainerClients.fixture";

const ROSTER = makeTrainerClients();

function baseProps(
  overrides: Partial<ClientsListPresenterProps> = {},
): ClientsListPresenterProps {
  return {
    clients: ROSTER,
    activeCount: 5,
    searchQuery: "",
    onSearchChange: jest.fn(),
    filter: "all",
    onFilterChange: jest.fn(),
    isLoading: false,
    isRefreshing: false,
    error: null,
    onRefresh: jest.fn(),
    onInvite: jest.fn(),
    onOpenClient: jest.fn(),
    onSwitchToAthlete: jest.fn(),
    now: FIXED_NOW,
    ...overrides,
  };
}

describe("ClientsListPresenter", () => {
  it("renders C8c: eyebrow, title, search before one row of pills, flat rows", () => {
    const {
      getByText,
      getByTestId,
      getAllByTestId,
      queryByTestId,
      queryByText,
    } = renderWithTheme(<ClientsListPresenter {...baseProps()} />);
    expect(StyleSheet.flatten(getByText("Clients").props.style)).toEqual(
      expect.objectContaining({
        fontSize: 34,
        fontFamily: "Geist_800ExtraBold",
      }),
    );
    // Uncapped: the active count; the old COACHING eyebrow and slots line go.
    expect(getByTestId("clients-eyebrow").props.children).toBe("5 ACTIVE");
    expect(queryByText(/COACHING/)).toBeNull();
    expect(queryByText(/client slots used/)).toBeNull();
    // The old controls are gone.
    expect(queryByTestId("clients-summary-attention")).toBeNull();
    expect(queryByTestId("clients-segmented")).toBeNull();
    expect(queryByText(/Sorted by/i)).toBeNull();
    expect(queryByTestId("clients-legend-toggle")).toBeNull();
    // Rows sit in a plain list, not a bordered card.
    expect(queryByTestId("clients-card")).toBeNull();
    expect(getByTestId("clients-list")).toBeTruthy();
    // Search comes before the pills.
    expect(
      getAllByTestId(/^clients-(search|filter-all)$/).map(
        (n) => n.props.testID,
      ),
    ).toEqual(["clients-search", "clients-filter-all"]);
    // "All" shows pending clients too.
    expect(getByTestId("client-row-c-priya")).toBeTruthy();
    expect(getByTestId("client-row-c-noah")).toBeTruthy();
  });

  it("the + is a 44px round violet button", () => {
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps()} />,
    );
    expect(getByTestId("clients-invite-circle").props.style).toEqual(
      expect.objectContaining({
        width: 44,
        height: 44,
        borderTopLeftRadius: 9999,
        backgroundColor: "rgba(167,139,250,0.14)",
      }),
    );
  });

  it("shows 'N OF M SEATS' for a finite cap", () => {
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter
        {...baseProps({ activeCount: 14, clientLimit: 20 })}
      />,
    );
    expect(getByTestId("clients-eyebrow").props.children).toBe(
      "14 OF 20 SEATS",
    );
  });

  describe("filter pills (PER-188)", () => {
    // Tom: overdue check-in (needs attention). Priya: to review, programme
    // ending in 5 days. Aisha: training behind. Jonas: on track, ending in
    // 30 days. Noah: pending.
    const PILL_ROSTER = ROSTER.map((c) => {
      switch (c.id) {
        case "c-tom":
          return {
            ...c,
            adherenceByArea: {},
            checkIn: {
              state: "overdue" as const,
              at: "2026-06-19T08:00:00.000Z",
            },
          };
        case "c-priya":
          return {
            ...c,
            adherenceByArea: {},
            programEndDate: "2026-06-27",
            checkIn: {
              state: "toReview" as const,
              at: "2026-06-21T09:00:00.000Z",
            },
          };
        case "c-aisha":
          return {
            ...c,
            adherenceByArea: {
              training: {
                done: 1,
                target: 3,
                label: "1 of 3",
                state: "behind" as const,
              },
            },
          };
        case "c-jonas":
          return {
            ...c,
            adherenceByArea: {
              training: {
                done: 3,
                target: 3,
                label: "3 of 3",
                state: "met" as const,
              },
            },
            programEndDate: "2026-07-22",
          };
        case "c-marcus":
          return { ...c, adherenceByArea: {} };
        default:
          return c;
      }
    });

    it("shows All · Need attention · To review · Ending with counts over the whole roster", () => {
      const { getByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({ clients: PILL_ROSTER, searchQuery: "zzz" })}
        />,
      );
      expect(getByTestId("clients-filter-all").props.accessibilityLabel).toBe(
        `All, ${ROSTER.length}`,
      );
      expect(
        getByTestId("clients-filter-attention").props.accessibilityLabel,
      ).toBe("Need attention, 2");
      expect(
        getByTestId("clients-filter-toReview").props.accessibilityLabel,
      ).toBe("To review, 1");
      expect(
        getByTestId("clients-filter-ending").props.accessibilityLabel,
      ).toBe("Ending, 1");
      expect(
        getByTestId("clients-filter-all").props.accessibilityState?.selected,
      ).toBe(true);
    });

    it.each([
      ["attention", ["c-tom", "c-aisha"]],
      ["toReview", ["c-priya"]],
      ["ending", ["c-priya"]],
    ] as const)("the %s pill shows only its clients", (filter, ids) => {
      const { queryAllByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({ clients: PILL_ROSTER, filter })}
        />,
      );
      const rows = queryAllByTestId(/^client-row-c-[a-z]+$/).map(
        (n) => n.props.testID,
      );
      expect(rows).toEqual(ids.map((id) => `client-row-${id}`));
    });

    it("tapping a pill tells the container", () => {
      const onFilterChange = jest.fn();
      const { getByTestId } = renderWithTheme(
        <ClientsListPresenter {...baseProps({ onFilterChange })} />,
      );
      fireEvent.press(getByTestId("clients-filter-toReview"));
      expect(onFilterChange).toHaveBeenCalledWith("toReview");
    });

    it("shows each row's check-in line", () => {
      const { getByTestId } = renderWithTheme(
        <ClientsListPresenter {...baseProps({ clients: PILL_ROSTER })} />,
      );
      expect(getByTestId("client-row-c-priya-checkin").props.children).toBe(
        "Sun · to review",
      );
      expect(getByTestId("client-row-c-tom-checkin").props.children).toBe(
        "Overdue 3 d",
      );
    });
  });

  it("filters rows by the search query", () => {
    const { getByTestId, queryByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ searchQuery: "marcus" })} />,
    );
    expect(getByTestId("client-row-c-marcus")).toBeTruthy();
    expect(queryByTestId("client-row-c-priya")).toBeNull();
  });

  it("renders the loader only when there's no cached data", () => {
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ isLoading: true, clients: [] })} />,
    );
    expect(getByTestId("clients-loader")).toBeTruthy();
  });

  it("renders the error state only when there's no cached data", () => {
    const error: ApiError = {
      kind: "api",
      code: "server",
      message: "boom",
    };
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ error, clients: [] })} />,
    );
    expect(getByTestId("clients-error-state")).toBeTruthy();
  });

  it("offers a switch-to-athlete escape from the error state (strand-guard)", () => {
    const error: ApiError = {
      kind: "api",
      code: "unauthorized",
      message: "403",
    };
    const onSwitchToAthlete = jest.fn();
    const { getByText } = renderWithTheme(
      <ClientsListPresenter
        {...baseProps({ error, clients: [], onSwitchToAthlete })}
      />,
    );
    fireEvent.press(getByText("Switch to athlete mode"));
    expect(onSwitchToAthlete).toHaveBeenCalledTimes(1);
  });

  it("renders the invite empty state when the roster is wholly empty", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ clients: [], activeCount: 0 })} />,
    );
    expect(getByTestId("clients-empty")).toBeTruthy();
    expect(getByText("No clients yet")).toBeTruthy();
  });

  it("renders the filtered-empty state when search matches nothing", () => {
    const { getByText } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ searchQuery: "zzzz" })} />,
    );
    expect(getByText("No clients match those filters.")).toBeTruthy();
  });

  it("fires onInvite from the header +", () => {
    const onInvite = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ onInvite })} />,
    );
    fireEvent.press(getByTestId("clients-invite-btn"));
    expect(onInvite).toHaveBeenCalledTimes(1);
  });

  describe("client-slot cap", () => {
    it("no warning when the cap is unknown/unlimited (null limit)", () => {
      const { queryByTestId } = renderWithTheme(
        <ClientsListPresenter {...baseProps({ clientLimit: null })} />,
      );
      expect(queryByTestId("clients-no-seats-warning")).toBeNull();
    });

    it("at cap: shows the no-seats warning, disables invite, and routes the upgrade CTA", () => {
      const onInvite = jest.fn();
      const onUpgrade = jest.fn();
      const { getByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({
            clientLimit: 2,
            atCap: true,
            onInvite,
            onUpgrade,
          })}
        />,
      );
      expect(getByTestId("clients-no-seats-warning")).toBeTruthy();
      // Invite affordance is disabled — pressing it does nothing.
      fireEvent.press(getByTestId("clients-invite-btn"));
      expect(onInvite).not.toHaveBeenCalled();
      // The "change subscription" CTA routes to selection.
      fireEvent.press(getByTestId("clients-no-seats-upgrade"));
      expect(onUpgrade).toHaveBeenCalledTimes(1);
    });

    it("under cap: no warning, invite stays enabled", () => {
      const onInvite = jest.fn();
      const { queryByTestId, getByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({
            clientLimit: 30,
            atCap: false,
            onInvite,
          })}
        />,
      );
      expect(queryByTestId("clients-no-seats-warning")).toBeNull();
      fireEvent.press(getByTestId("clients-invite-btn"));
      expect(onInvite).toHaveBeenCalledTimes(1);
    });
  });

  it("fires onOpenClient with the row id", () => {
    const onOpenClient = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ onOpenClient })} />,
    );
    fireEvent.press(getByTestId("client-row-c-priya"));
    expect(onOpenClient).toHaveBeenCalledWith("c-priya");
  });

  it("forwards search changes to the container", () => {
    const onSearchChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ClientsListPresenter {...baseProps({ onSearchChange })} />,
    );
    fireEvent.changeText(getByTestId("clients-search-input"), "ai");
    expect(onSearchChange).toHaveBeenCalledWith("ai");
  });

  describe("Coach Mode Phase 8 (invite/QR) — threading accept/decline to ClientRow", () => {
    const clientsWithPendingCoachRequest = ROSTER.map((c) =>
      c.id === "c-noah"
        ? { ...c, relationshipId: "rel-noah", initiatedBy: "client" as const }
        : c,
    );

    it("wires onAcceptClient/onDeclineClient + pendingActionIds through to the row", () => {
      const onAcceptClient = jest.fn();
      const onDeclineClient = jest.fn();
      const { getByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({
            clients: clientsWithPendingCoachRequest,
            onAcceptClient,
            onDeclineClient,
            pendingActionIds: new Set(["rel-noah"]),
          })}
        />,
      );
      // Busy (relationshipId is in pendingActionIds) → both disabled.
      expect(
        getByTestId("client-row-c-noah-accept").props.accessibilityState
          ?.disabled,
      ).toBe(true);
      expect(
        getByTestId("client-row-c-noah-decline").props.accessibilityState
          ?.disabled,
      ).toBe(true);
    });

    it("fires onAcceptClient/onDeclineClient with the relationshipId when not busy", () => {
      const onAcceptClient = jest.fn();
      const onDeclineClient = jest.fn();
      const { getByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({
            clients: clientsWithPendingCoachRequest,
            onAcceptClient,
            onDeclineClient,
          })}
        />,
      );
      fireEvent.press(getByTestId("client-row-c-noah-accept"));
      expect(onAcceptClient).toHaveBeenCalledWith("rel-noah");
      fireEvent.press(getByTestId("client-row-c-noah-decline"));
      expect(onDeclineClient).toHaveBeenCalledWith("rel-noah");
    });

    it("omits the affordance entirely when onAcceptClient/onDeclineClient are omitted", () => {
      const { queryByTestId } = renderWithTheme(
        <ClientsListPresenter
          {...baseProps({
            clients: clientsWithPendingCoachRequest,
          })}
        />,
      );
      expect(queryByTestId("client-row-c-noah-accept")).toBeNull();
    });
  });
});
