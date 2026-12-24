import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import type { DoneRow } from "@/domain/services/athleteForms.service";
import { CoachFormsSection } from "../CoachFormsSection";

const done = (r: Partial<DoneRow> & Pick<DoneRow, "requestId">): DoneRow => ({
  title: "Weekly check-in · last Sunday",
  subtitle: "Sent Sun 10:14",
  waiting: false,
  closed: false,
  missed: false,
  paused: false,
  opens: false,
  ...r,
});

describe("CoachFormsSection (C10p / C10r)", () => {
  it("to fill in: due, none and late cards with Fill in", () => {
    const onOpen = jest.fn();
    const utils = renderWithTheme(
      <CoachFormsSection
        toFill={[
          {
            requestId: "a",
            title: "Weekly check-in",
            due: { text: "Due tomorrow 12:00", tone: "due" },
            detail: "12 questions",
            started: false,
          },
          {
            requestId: "b",
            title: "Weekly check-in",
            due: { text: "Late · was due Mon 12:00", tone: "late" },
            detail: "You can still send it until Sunday",
            started: true,
          },
        ]}
        done={[]}
        hasPast={false}
        onOpenPastList={() => {}}
        offlineNote={null}
        onOpen={onOpen}
        onOpenPast={() => {}}
      />,
    );
    expect(utils.getByText(/^Check-ins/)).toBeTruthy();
    expect(utils.getByText("2 to fill in")).toBeTruthy();
    expect(utils.getByText("Due tomorrow 12:00 · 12 questions")).toBeTruthy();
    expect(
      utils.getByText(
        "Late · was due Mon 12:00 · You can still send it until Sunday",
      ),
    ).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-form-fill-b"));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("done: waiting, sent and no longer needed, with nothing to fill in; the offline note", () => {
    const utils = renderWithTheme(
      <CoachFormsSection
        toFill={[]}
        done={[
          done({
            requestId: "w",
            title: "Daily check-in · today",
            subtitle: "Waiting to send · saved 08:12",
            waiting: true,
          }),
          done({
            requestId: "s",
            title: "Daily check-in · yesterday",
            subtitle: "Sent 07:58",
          }),
          done({
            requestId: "c",
            title: "Weekly check-in · 12 Oct",
            subtitle: "This check-in is no longer needed",
            closed: true,
          }),
        ]}
        hasPast={false}
        onOpenPastList={() => {}}
        offlineNote="You’re offline."
        onOpen={() => {}}
        onOpenPast={() => {}}
      />,
    );
    expect(utils.getByText("Check-ins")).toBeTruthy();
    expect(utils.queryByText(/to fill in/)).toBeNull();
    expect(utils.getAllByText("Waiting")).toHaveLength(1);
    expect(utils.getByText("Sent 07:58")).toBeTruthy();
    expect(utils.getByText("This check-in is no longer needed")).toBeTruthy();
    expect(utils.getByTestId("coach-forms-offline")).toBeTruthy();
    // Nothing here opens a past response.
    expect(utils.queryByTestId("coach-form-open-s")).toBeNull();
  });

  it("PER-154: a replied response opens from its chevron; missed and paused rows don't", () => {
    const onOpenPast = jest.fn();
    const utils = renderWithTheme(
      <CoachFormsSection
        toFill={[]}
        done={[
          done({
            requestId: "r",
            subtitle: "Sent Sun 10:14 · Ellie replied",
            opens: true,
          }),
          done({
            requestId: "m",
            title: "Weekly check-in · 12 Oct",
            subtitle: "Missed. The next one replaced it.",
            missed: true,
          }),
          done({
            requestId: "paused:f1",
            title: "Daily check-in",
            subtitle: "Paused by Ellie",
            paused: true,
          }),
        ]}
        hasPast={false}
        onOpenPastList={() => {}}
        offlineNote={null}
        onOpen={() => {}}
        onOpenPast={onOpenPast}
      />,
    );
    expect(utils.getByText("Sent Sun 10:14 · Ellie replied")).toBeTruthy();
    expect(utils.getByText("Missed. The next one replaced it.")).toBeTruthy();
    expect(utils.getByText("Paused by Ellie")).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-form-open-r"));
    expect(onOpenPast).toHaveBeenCalledWith("r");
    expect(utils.queryByTestId("coach-form-open-m")).toBeNull();
    expect(utils.queryByTestId("coach-form-open-paused:f1")).toBeNull();
  });

  it("nothing when empty; offline alone shows just its note", () => {
    const show = (offlineNote: string | null) =>
      renderWithTheme(
        <CoachFormsSection
          toFill={[]}
          done={[]}
          hasPast={false}
          onOpenPastList={() => {}}
          offlineNote={offlineNote}
          onOpen={() => {}}
          onOpenPast={() => {}}
        />,
      );
    expect(show(null).queryByTestId("coach-forms")).toBeNull();
    const offline = show("You’re offline.");
    expect(offline.getByText("You’re offline.")).toBeTruthy();
    expect(offline.queryByText(/^Check-ins/)).toBeNull();
  });

  it("Past check-ins is the last row, there on its own too (PER-247)", () => {
    const onOpenPastList = jest.fn();
    const section = (hasPast: boolean) => (
      <CoachFormsSection
        toFill={[]}
        done={[]}
        hasPast={hasPast}
        offlineNote={null}
        onOpen={() => {}}
        onOpenPast={() => {}}
        onOpenPastList={onOpenPastList}
      />
    );
    const utils = renderWithTheme(section(true));
    fireEvent.press(utils.getByText("Past check-ins"));
    expect(onOpenPastList).toHaveBeenCalledTimes(1);
    utils.rerender(section(false));
    expect(utils.queryByTestId("coach-forms")).toBeNull();
  });
});
