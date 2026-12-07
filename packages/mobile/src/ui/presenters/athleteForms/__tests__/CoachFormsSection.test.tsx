import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import type { DoneRow } from "@/domain/services/athleteForms.service";
import {
  CoachFormsDone,
  CoachFormsSection,
  CoachFormsToFill,
  doneTitle,
} from "../CoachFormsSection";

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
            detail: "12 questions · about 5 min · photos",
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
        offlineNote={null}
        onOpen={onOpen}
        onOpenPast={() => {}}
      />,
    );
    expect(utils.getByText("To fill in")).toBeTruthy();
    expect(utils.getByText("2")).toBeTruthy();
    expect(utils.getByText("Late · was due Mon 12:00")).toBeTruthy();
    expect(utils.queryByTestId("coach-forms-done")).toBeNull();
    fireEvent.press(utils.getByTestId("coach-form-fill-b"));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("done: waiting, sent and no longer needed, titled Done (C10p); the offline note", () => {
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
        offlineNote="You’re offline."
        onOpen={() => {}}
        onOpenPast={() => {}}
      />,
    );
    expect(utils.queryByTestId("coach-forms-to-fill")).toBeNull();
    // PER-180: nothing was missed, so the title is C10p's "Done".
    expect(utils.getByText("Done")).toBeTruthy();
    expect(utils.queryByText("Done and missed")).toBeNull();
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
        offlineNote={null}
        onOpen={() => {}}
        onOpenPast={onOpenPast}
      />,
    );
    expect(utils.getByText("Sent Sun 10:14 · Ellie replied")).toBeTruthy();
    // PER-180: a missed form makes it C10r's "Done and missed".
    expect(utils.getByText("Done and missed")).toBeTruthy();
    expect(utils.getByText("Missed. The next one replaced it.")).toBeTruthy();
    expect(utils.getByText("Paused by Ellie")).toBeTruthy();
    fireEvent.press(utils.getByTestId("coach-form-open-r"));
    expect(onOpenPast).toHaveBeenCalledWith("r");
    expect(utils.queryByTestId("coach-form-open-m")).toBeNull();
    expect(utils.queryByTestId("coach-form-open-paused:f1")).toBeNull();
  });

  it("PER-180: the title is Done until a form was missed; paused alone stays Done", () => {
    expect(doneTitle([done({ requestId: "s" })])).toBe("Done");
    expect(doneTitle([done({ requestId: "p", paused: true })])).toBe("Done");
    expect(
      doneTitle([
        done({ requestId: "s" }),
        done({ requestId: "m", missed: true }),
      ]),
    ).toBe("Done and missed");
  });

  it("PER-180: the two parts render on their own, and nothing when empty", () => {
    const onOpen = jest.fn();
    const onOpenPast = jest.fn();
    const empty = renderWithTheme(
      <>
        <CoachFormsToFill toFill={[]} offlineNote={null} onOpen={onOpen} />
        <CoachFormsDone done={[]} onOpenPast={onOpenPast} />
      </>,
    );
    expect(empty.queryByTestId("coach-forms")).toBeNull();
    expect(empty.queryByTestId("coach-forms-done")).toBeNull();

    const offlineOnly = renderWithTheme(
      <CoachFormsToFill
        toFill={[]}
        offlineNote="You’re offline."
        onOpen={onOpen}
      />,
    );
    expect(offlineOnly.getByTestId("coach-forms-offline")).toBeTruthy();
    expect(offlineOnly.queryByTestId("coach-forms-to-fill")).toBeNull();

    const doneOnly = renderWithTheme(
      <CoachFormsDone
        done={[done({ requestId: "r", opens: true })]}
        onOpenPast={onOpenPast}
      />,
    );
    expect(doneOnly.queryByText("To fill in")).toBeNull();
    expect(doneOnly.getByText("Done")).toBeTruthy();
    fireEvent.press(doneOnly.getByTestId("coach-form-open-r"));
    expect(onOpenPast).toHaveBeenCalledWith("r");
  });
});
