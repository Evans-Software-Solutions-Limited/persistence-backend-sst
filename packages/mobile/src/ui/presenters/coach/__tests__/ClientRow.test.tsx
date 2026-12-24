import { act } from "@testing-library/react-native";
import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import type { TrainerClient } from "@/domain/models/trainerClient";
import { ClientRow, buildClientSubtitle } from "../ClientRow";
import { BAND_DISPLAY } from "../clientBand";
import { FIXED_NOW, makeTrainerClients } from "./trainerClients.fixture";

const ROSTER = makeTrainerClients();
const byId = (id: string): TrainerClient =>
  ROSTER.find((c) => c.id === id) as TrainerClient;

describe("buildClientSubtitle (PER-188, C8c)", () => {
  it("is the programmes line only, with no last-seen time", () => {
    const withProgram: TrainerClient = {
      ...byId("c-priya"),
      programLabel: "Strength · Wk 4 / 12",
    };
    expect(buildClientSubtitle(withProgram)).toBe("Strength · Wk 4 / 12");
  });

  it("says so when no programme is live", () => {
    expect(buildClientSubtitle(byId("c-priya"))).toBe("No programme");
  });
});

describe("ClientRow check-in line (PER-188, C8c)", () => {
  const withCheckIn = (checkIn: TrainerClient["checkIn"]): TrainerClient => ({
    ...byId("c-priya"),
    programLabel: "Lean bulk · Wk 6 / 12",
    checkIn,
  });

  it.each([
    ["toReview", "2026-06-21T09:00:00.000Z", "Sun · to review", "#C4B5FD"],
    ["overdue", "2026-06-19T08:00:00.000Z", "Overdue 3 d", "#F87171"],
    ["reviewed", "2026-06-14T09:00:00.000Z", "14 Jun · reviewed", "#8A8A98"],
  ] as const)(
    "%s shows a coloured line under the programme",
    (state, at, text, colour) => {
      const { getByTestId } = renderWithTheme(
        <ClientRow
          client={withCheckIn({ state, at })}
          onPress={jest.fn()}
          now={FIXED_NOW}
          testID="row"
        />,
      );
      expect(getByTestId("row-programmes").props.children).toBe(
        "Lean bulk · Wk 6 / 12",
      );
      const line = getByTestId("row-checkin");
      expect(line.props.children).toBe(text);
      expect(line.props.style).toEqual(
        expect.objectContaining({ color: colour }),
      );
    },
  );

  it("renders every part without a testID (lines, areas, expand, accept)", () => {
    const { getByText, getByLabelText } = renderWithTheme(
      <>
        <ClientRow
          client={{
            ...withCheckIn({
              state: "toReview",
              at: "2026-06-22T08:00:00.000Z",
            }),
            adherenceByArea: {},
          }}
          onPress={jest.fn()}
          onToggleExpand={jest.fn()}
          expanded
          expandedArea={null}
          now={FIXED_NOW}
        />
        <ClientRow
          client={{
            ...byId("c-noah"),
            relationshipId: "rel-noah",
            initiatedBy: "client",
          }}
          onPress={jest.fn()}
          onAccept={jest.fn()}
          onDecline={jest.fn()}
        />
      </>,
    );
    expect(getByText("Today · to review")).toBeTruthy();
    expect(getByText("Lean bulk · Wk 6 / 12")).toBeTruthy();
    expect(getByLabelText("Hide more for Priya Shah")).toBeTruthy();
    expect(getByText("Accept")).toBeTruthy();
  });

  it("shows no line when the server sends none (or an older cache)", () => {
    const { queryByTestId } = renderWithTheme(
      <ClientRow
        client={withCheckIn(null)}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
      />,
    );
    expect(queryByTestId("row-checkin")).toBeNull();
  });

  it("names are 15px on a flat row with no side padding", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <ClientRow
        client={withCheckIn(null)}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
      />,
    );
    expect(getByText("Priya Shah").props.style).toEqual(
      expect.objectContaining({ fontSize: 15, fontFamily: "Geist_500Medium" }),
    );
    expect(getByTestId("row-programmes").props.style).toEqual(
      expect.objectContaining({ fontSize: 12 }),
    );
  });
});

describe("BAND_DISPLAY", () => {
  it("maps every band to the prototype tone + label", () => {
    expect(BAND_DISPLAY.stellar).toEqual({ tone: "gold", label: "Stellar" });
    expect(BAND_DISPLAY.strong).toEqual({ tone: "success", label: "Strong" });
    expect(BAND_DISPLAY.wobbling).toEqual({ tone: "gold", label: "Wobbling" });
    expect(BAND_DISPLAY.atRisk).toEqual({ tone: "ember", label: "At risk" });
    expect(BAND_DISPLAY.crisis).toEqual({ tone: "error", label: "Crisis" });
  });
});

describe("ClientRow", () => {
  it("renders name, flag pill, subtitle, and the adherence caption", () => {
    const { getByText } = renderWithTheme(
      <ClientRow
        client={byId("c-priya")}
        onPress={jest.fn()}
        now={FIXED_NOW}
      />,
    );
    expect(getByText("Priya Shah")).toBeTruthy();
    expect(getByText("NEW PR")).toBeTruthy();
    expect(getByText("No programme")).toBeTruthy();
    expect(getByText("100% · Stellar")).toBeTruthy();
  });

  it("renders the band label for an at-risk client", () => {
    const { getByText } = renderWithTheme(
      <ClientRow
        client={byId("c-marcus")}
        onPress={jest.fn()}
        now={FIXED_NOW}
      />,
    );
    expect(getByText("64% · At risk")).toBeTruthy();
    expect(getByText("2 MISSED")).toBeTruthy();
  });

  it("omits the adherence bar + caption when adherence is null", () => {
    const { queryByText } = renderWithTheme(
      <ClientRow client={byId("c-noah")} onPress={jest.fn()} now={FIXED_NOW} />,
    );
    expect(queryByText(/%/)).toBeNull();
  });

  it("renders as the last row with default props (no divider, default clock)", () => {
    const { getByText } = renderWithTheme(
      <ClientRow client={byId("c-aisha")} onPress={jest.fn()} isLast />,
    );
    // No `now` / `testID` passed → exercises the default-parameter branches.
    expect(getByText("Aisha Williams")).toBeTruthy();
    expect(getByText("88% · Strong")).toBeTruthy();
  });

  // QA-15 (device-QA batch, BRIEF-7): onboarding may not have set a name/
  // initials yet — the row must fall back rather than render blank.
  it("falls back to 'New client' + '?' initials when name/initials are empty", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <ClientRow
        client={{ ...byId("c-noah"), name: "", initials: "" }}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
      />,
    );
    expect(getByText("New client")).toBeTruthy();
    expect(getByTestId("row").props.accessibilityLabel).toBe("New client");
    expect(getByText("?")).toBeTruthy();
  });

  it("fires onPress with the client id", () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <ClientRow
        client={byId("c-priya")}
        onPress={onPress}
        now={FIXED_NOW}
        testID="row"
      />,
    );
    fireEvent.press(getByTestId("row"));
    expect(onPress).toHaveBeenCalledWith("c-priya");
  });

  describe("Coach Mode Phase 8 (invite/QR) — client-initiated pending accept/decline", () => {
    function pendingClientInitiated(): TrainerClient {
      return {
        ...byId("c-noah"),
        relationshipId: "rel-noah",
        initiatedBy: "client",
      };
    }

    it("shows the Awaiting-your-OK pill + Accept/Decline for a client-initiated pending row", () => {
      const { getByText, getByTestId } = renderWithTheme(
        <ClientRow
          client={pendingClientInitiated()}
          onPress={jest.fn()}
          onAccept={jest.fn()}
          onDecline={jest.fn()}
          testID="row"
        />,
      );
      expect(getByText("Awaiting your OK")).toBeTruthy();
      expect(getByTestId("row-accept")).toBeTruthy();
      expect(getByTestId("row-decline")).toBeTruthy();
    });

    it("omits the affordance for a TRAINER-initiated pending row (email invite / unredeemed code)", () => {
      const { queryByText, queryByTestId } = renderWithTheme(
        <ClientRow
          client={{ ...byId("c-noah"), initiatedBy: "trainer" }}
          onPress={jest.fn()}
          onAccept={jest.fn()}
          onDecline={jest.fn()}
          testID="row"
        />,
      );
      expect(queryByText("Awaiting your OK")).toBeNull();
      expect(queryByTestId("row-accept")).toBeNull();
    });

    it("omits the affordance when onAccept/onDecline aren't wired, even for a client-initiated pending row", () => {
      const { queryByTestId } = renderWithTheme(
        <ClientRow
          client={pendingClientInitiated()}
          onPress={jest.fn()}
          testID="row"
        />,
      );
      expect(queryByTestId("row-accept")).toBeNull();
    });

    it("omits the affordance when relationshipId is missing (backend hasn't attached it yet)", () => {
      const { queryByTestId } = renderWithTheme(
        <ClientRow
          client={{
            ...byId("c-noah"),
            initiatedBy: "client",
            relationshipId: null,
          }}
          onPress={jest.fn()}
          onAccept={jest.fn()}
          onDecline={jest.fn()}
          testID="row"
        />,
      );
      expect(queryByTestId("row-accept")).toBeNull();
    });

    it("fires onAccept/onDecline with the relationshipId, not the client id", () => {
      const onAccept = jest.fn();
      const onDecline = jest.fn();
      const { getByTestId } = renderWithTheme(
        <ClientRow
          client={pendingClientInitiated()}
          onPress={jest.fn()}
          onAccept={onAccept}
          onDecline={onDecline}
          testID="row"
        />,
      );
      fireEvent.press(getByTestId("row-accept"));
      expect(onAccept).toHaveBeenCalledWith("rel-noah");
      fireEvent.press(getByTestId("row-decline"));
      expect(onDecline).toHaveBeenCalledWith("rel-noah");
    });

    it("disables both buttons while busy", () => {
      const { getByTestId } = renderWithTheme(
        <ClientRow
          client={pendingClientInitiated()}
          onPress={jest.fn()}
          onAccept={jest.fn()}
          onDecline={jest.fn()}
          busy
          testID="row"
        />,
      );
      expect(getByTestId("row-accept").props.accessibilityState?.disabled).toBe(
        true,
      );
      expect(
        getByTestId("row-decline").props.accessibilityState?.disabled,
      ).toBe(true);
    });
  });
});

describe("ClientRow pills in the language on screen (PER-246)", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it.each([
    ["NEW PR", "NEUER REKORD"],
    ["2 MISSED", "2 VERPASST"],
    ["1 MISSED", "1 VERPASST"],
    ["4d IDLE", "4 T. INAKTIV"],
    // A pill this version of the app doesn't know is shown as sent.
    ["MISSED YOU", "MISSED YOU"],
  ])(
    "shows %s as sent in English and as %s in German",
    async (sent, german) => {
      await loadLanguage("de");
      const client: TrainerClient = {
        ...byId("c-priya"),
        flags: [{ tone: "ember", label: sent }],
      };
      const row = (testID: string) => (
        <ClientRow
          client={client}
          onPress={jest.fn()}
          now={FIXED_NOW}
          testID={testID}
        />
      );
      const english = renderWithTheme(row("en"));
      expect(english.getByText(sent)).toBeTruthy();
      english.unmount();
      setCurrentLanguage("de");
      expect(renderWithTheme(row("de")).getByText(german)).toBeTruthy();
    },
  );
});
