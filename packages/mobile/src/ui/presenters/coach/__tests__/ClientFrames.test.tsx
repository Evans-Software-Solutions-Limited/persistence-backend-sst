import { Text } from "react-native";
import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import type { ActiveProgramme } from "@/domain/models/progress";
import { FrameSlot } from "../FrameSlot";
import {
  ClientTrainingPresenter,
  programmeLine,
} from "../ClientTrainingPresenter";
import { ClientRowArea } from "../ClientRowArea";
import { ClientRow } from "../ClientRow";
import {
  ClientsListPresenter,
  type ClientsListPresenterProps,
} from "../ClientsListPresenter";
import { FIXED_NOW, makeTrainerClients } from "./trainerClients.fixture";

/** PER-151: the C3.1 Training frame and the C8 expandable rows on iPhone. */

const PROGRAMME: ActiveProgramme = {
  assignmentId: "a-1",
  programId: "p-1",
  name: "Lean bulk",
  week: 6,
  totalWeeks: 12,
  endDate: null,
  startDate: "2026-10-01",
};

const ROSTER = makeTrainerClients();

describe("FrameSlot", () => {
  it("shows the title and names its ticket while empty", () => {
    const { getByText, getByTestId, queryByTestId } = renderWithTheme(
      <FrameSlot id="muscles" title="Muscles" ticket="PER-142" />,
    );
    expect(getByTestId("slot-muscles")).toBeTruthy();
    expect(getByText("Muscles")).toBeTruthy();
    expect(
      getByText("In development (PER-142). Not in this build yet."),
    ).toBeTruthy();
    expect(queryByTestId("slot-muscles-link")).toBeNull();
  });

  it("without a ticket, says it's not in this build; its link works", () => {
    const onPress = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <FrameSlot
        id="photos"
        title="Progress photos"
        link={{ label: "Compare", onPress }}
      />,
    );
    expect(getByText("Not in this build yet.")).toBeTruthy();
    fireEvent.press(getByTestId("slot-photos-link"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("filled, it renders only the content", () => {
    const { getByText, queryByTestId } = renderWithTheme(
      <FrameSlot id="x" title="X" content={<Text>filled</Text>} />,
    );
    expect(getByText("filled")).toBeTruthy();
    expect(queryByTestId("slot-x")).toBeNull();
  });
});

describe("ClientTrainingPresenter (C3.1)", () => {
  it("shows the live programme and the slots in the canvas order", () => {
    const { getByText, getByTestId, getAllByText } = renderWithTheme(
      <ClientTrainingPresenter activeProgramme={PROGRAMME} />,
    );
    expect(getByTestId("client-training")).toBeTruthy();
    expect(getByText("Lean bulk · week 6 of 12")).toBeTruthy();
    for (const id of [
      "slot-training-last-7-days",
      "slot-training-muscles",
      "slot-training-records",
      "slot-training-coach-changes",
    ]) {
      expect(getByTestId(id)).toBeTruthy();
    }
    expect(getAllByText("Not in this build yet.")).toHaveLength(3);
    expect(
      getByText("In development (PER-142). Not in this build yet."),
    ).toBeTruthy();
  });

  it("no programme yet", () => {
    const { getByText } = renderWithTheme(
      <ClientTrainingPresenter activeProgramme={null} />,
    );
    expect(getByText("No programme")).toBeTruthy();
  });

  it("filled slots replace their placeholders, Programmes included", () => {
    const { getByText, queryByTestId } = renderWithTheme(
      <ClientTrainingPresenter
        activeProgramme={PROGRAMME}
        slots={{
          programmes: <Text>programmes from PER-140</Text>,
          lastSevenDays: <Text>week</Text>,
          muscles: <Text>map from PER-142</Text>,
          records: <Text>records</Text>,
          coachChanges: <Text>changes</Text>,
        }}
      />,
    );
    expect(getByText("programmes from PER-140")).toBeTruthy();
    expect(getByText("map from PER-142")).toBeTruthy();
    expect(queryByTestId("client-training-programmes")).toBeNull();
    expect(queryByTestId("slot-training-muscles")).toBeNull();
    expect(queryByTestId("slot-training-records")).toBeNull();
  });

  it("programmeLine copes with an open-ended programme", () => {
    expect(programmeLine({ ...PROGRAMME, totalWeeks: null })).toBe(
      "Lean bulk · week 6",
    );
  });
});

describe("ClientRowArea (C8c)", () => {
  it("shows the AI summary and muscles slots, then Open", () => {
    const onOpen = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <ClientRowArea clientId="c-1" name="Sam Patel" onOpen={onOpen} />,
    );
    expect(getByText("AI weekly summary")).toBeTruthy();
    expect(getByText("Muscles hit · last 7 days")).toBeTruthy();
    expect(
      getByText("In development (PER-128). Not in this build yet."),
    ).toBeTruthy();
    fireEvent.press(getByTestId("client-row-open-c-1"));
    expect(onOpen).toHaveBeenCalledWith("c-1");
    expect(getByText("Open Sam")).toBeTruthy();
  });

  it("Message opens the client's thread; without a handler there's no button", () => {
    const onMessage = jest.fn();
    const { getByTestId, getByText, rerender, queryByTestId } = renderWithTheme(
      <ClientRowArea
        clientId="c-1"
        name="Sam Patel"
        onOpen={jest.fn()}
        onMessage={onMessage}
      />,
    );
    expect(getByText("Message")).toBeTruthy();
    fireEvent.press(getByTestId("client-row-message-c-1"));
    expect(onMessage).toHaveBeenCalledWith("c-1");
    rerender(
      <ClientRowArea clientId="c-1" name="Sam Patel" onOpen={jest.fn()} />,
    );
    expect(queryByTestId("client-row-message-c-1")).toBeNull();
  });

  it("filled slots, and a client with no name yet", () => {
    const { getByText, queryByTestId } = renderWithTheme(
      <ClientRowArea
        clientId="c-2"
        name="  "
        onOpen={jest.fn()}
        slots={{
          aiSummary: <Text>summary</Text>,
          muscles: <Text>map</Text>,
        }}
      />,
    );
    expect(getByText("summary")).toBeTruthy();
    expect(getByText("map")).toBeTruthy();
    expect(queryByTestId("slot-row-ai-summary-c-2")).toBeNull();
    expect(getByText("Open client")).toBeTruthy();
  });
});

describe("ClientRow expand control (C8c)", () => {
  const client = ROSTER.find((c) => c.id === "c-priya")!;

  it("tapping the row still opens the client; the control toggles", () => {
    const onPress = jest.fn();
    const onToggleExpand = jest.fn();
    const { getByTestId, getByLabelText } = renderWithTheme(
      <ClientRow
        client={client}
        onPress={onPress}
        now={FIXED_NOW}
        testID="row"
        onToggleExpand={onToggleExpand}
      />,
    );
    fireEvent.press(getByLabelText("Show more for Priya Shah"));
    expect(onToggleExpand).toHaveBeenCalledWith("c-priya");
    expect(onPress).not.toHaveBeenCalled();
    fireEvent.press(getByTestId("row"));
    expect(onPress).toHaveBeenCalledWith("c-priya");
  });

  it("expanded, it shows its area under the row", () => {
    const { getByText, getByTestId, getByLabelText } = renderWithTheme(
      <ClientRow
        client={client}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
        isLast
        onToggleExpand={jest.fn()}
        expanded
        expandedArea={<Text>area</Text>}
      />,
    );
    expect(getByLabelText("Hide more for Priya Shah")).toBeTruthy();
    expect(getByTestId("row-area")).toBeTruthy();
    expect(getByText("area")).toBeTruthy();
  });

  it("without the control, the row keeps its chevron and never expands", () => {
    const { queryByTestId, queryByText } = renderWithTheme(
      <ClientRow
        client={client}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
        expanded
        expandedArea={<Text>area</Text>}
      />,
    );
    expect(queryByTestId("row-expand")).toBeNull();
    expect(queryByText("area")).toBeNull();
  });
});

describe("ClientsListPresenter expandable rows (C8c)", () => {
  function props(
    over: Partial<ClientsListPresenterProps> = {},
  ): ClientsListPresenterProps {
    return {
      clients: ROSTER,
      activeCount: 5,
      searchQuery: "",
      onSearchChange: jest.fn(),
      segment: "All",
      onSegmentChange: jest.fn(),
      isLoading: false,
      isRefreshing: false,
      error: null,
      onRefresh: jest.fn(),
      onInvite: jest.fn(),
      onOpenClient: jest.fn(),
      onSwitchToAthlete: jest.fn(),
      onMessageClient: jest.fn(),
      now: FIXED_NOW,
      ...over,
    };
  }

  it("opens one row at a time, and Open goes to the client", () => {
    const p = props();
    const { getByTestId, queryByTestId } = renderWithTheme(
      <ClientsListPresenter {...p} />,
    );
    fireEvent.press(getByTestId("client-row-c-priya-expand"));
    expect(getByTestId("client-row-area-c-priya")).toBeTruthy();
    fireEvent.press(getByTestId("client-row-c-tom-expand"));
    expect(queryByTestId("client-row-area-c-priya")).toBeNull();
    expect(getByTestId("client-row-area-c-tom")).toBeTruthy();
    fireEvent.press(getByTestId("client-row-open-c-tom"));
    expect(p.onOpenClient).toHaveBeenCalledWith("c-tom");
    fireEvent.press(getByTestId("client-row-message-c-tom"));
    expect(p.onMessageClient).toHaveBeenCalledWith("c-tom");
    fireEvent.press(getByTestId("client-row-c-tom-expand"));
    expect(queryByTestId("client-row-area-c-tom")).toBeNull();
  });

  it("passes each client's slots in; pending rows have no expand control", () => {
    const rowSlots = jest.fn((id: string) => ({
      aiSummary: <Text>{`summary ${id}`}</Text>,
    }));
    const { getByTestId, getByText, queryByTestId } = renderWithTheme(
      <ClientsListPresenter {...props({ rowSlots })} />,
    );
    expect(queryByTestId("client-row-c-noah-expand")).toBeNull();
    fireEvent.press(getByTestId("client-row-c-marcus-expand"));
    expect(rowSlots).toHaveBeenCalledWith("c-marcus");
    expect(getByText("summary c-marcus")).toBeTruthy();
  });
});
