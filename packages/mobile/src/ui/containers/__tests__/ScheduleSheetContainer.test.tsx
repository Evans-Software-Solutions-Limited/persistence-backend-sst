import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import { fail } from "@/shared/errors/result";
import { act, fireEvent } from "@testing-library/react-native";
import type { ProgramDetail } from "@/domain/models/program";
import { ScheduleSheetContainer } from "@/ui/containers/coachCalendar/ScheduleSheetContainer";
import { harness } from "./coachNotificationsKit";
import { holdCall } from "../../../../__tests__/holdCall";

/**
 * PER-195 (canvas C4c): "Schedule with Sam" from Client Detail — the frame
 * the canvas draws. Rows for Length, Workout ("Upper B · from Lean bulk")
 * and Repeats ("Weekly · Mon and Thu"); choices open over the sheet.
 */

/** Wed 28 Oct 2026, 10:00 local. */
const NOW = new Date(2026, 9, 28, 10);
const now = () => NOW;
const SAM = { id: "c-sam", name: "Sam Patel" };

function setUp(withProgramme = true, gate?: Promise<void>) {
  const h = harness();
  if (gate) {
    const read = h.api.getProgram.bind(h.api);
    h.api.getProgram = async (id: string) => {
      await gate;
      return read(id);
    };
  }
  h.api.workouts = [
    { id: "w-lib", name: "Mobility", createdBy: "test-user" },
  ] as never;
  if (withProgramme) {
    h.api.clientActiveProgrammes["c-sam"] = {
      assignmentId: "a1",
      programId: "p1",
      name: "Lean bulk",
      week: 6,
      totalWeeks: 12,
      endDate: null,
      startDate: "2026-09-21",
      scheduleMode: "sequence",
    };
    h.api.programDetail = {
      id: "p1",
      name: "Lean bulk",
      workouts: [
        { id: "e1", workoutId: "w-lo", position: 0, name: "Lower A" },
        { id: "e2", workoutId: "w-up", position: 1, name: "Upper B" },
      ],
      assignments: [
        {
          id: "a1",
          clientId: "c-sam",
          next: {
            workoutId: "w-up",
            workoutName: "Upper B",
            number: 2,
            of: 48,
          },
        },
      ],
    } as unknown as ProgramDetail;
  }
  const onSaved = jest.fn();
  const onClose = jest.fn();
  const v = h.render(
    <ScheduleSheetContainer
      target={{ mode: "create", client: SAM }}
      onClose={onClose}
      onSaved={onSaved}
      now={now}
    />,
  );
  return { h, v, onSaved, onClose };
}

const settle = () => act(async () => {});

describe("ScheduleSheetContainer from Client Detail (C4c)", () => {
  it("draws the C4c rows and starts on the client's Next", async () => {
    const { h, v, onSaved } = setUp();
    await settle();
    expect(v.getByText("Schedule with Sam")).toBeTruthy();
    // Client Detail books Sam only: no Who, no Your training.
    expect(v.queryByTestId("schedule-who")).toBeNull();
    expect(v.queryByTestId("schedule-kind-own_training")).toBeNull();
    expect(v.getByText("Sam gets")).toBeTruthy();
    expect(v.getByText("Invite + reminder 2 h before")).toBeTruthy();
    expect(v.getByText("1 h")).toBeTruthy();
    expect(v.getByText("Upper B · from Lean bulk")).toBeTruthy();
    expect(v.getByText("Doesn't repeat")).toBeTruthy();
    // No Notes field, no inline choices (C4c draws neither).
    expect(v.queryByTestId("schedule-notes")).toBeNull();
    expect(v.queryByTestId("schedule-length-options")).toBeNull();

    // Time is picked, not typed.
    expect(v.getByTestId("schedule-time").props.accessibilityRole).toBe(
      "button",
    );
    fireEvent.press(v.getByTestId("schedule-time"));
    fireEvent.press(v.getByTestId("schedule-time-options-07:00"));
    fireEvent.press(v.getByTestId("schedule-date"));
    fireEvent.press(v.getByTestId("schedule-date-modal-day-2026-10-29"));
    fireEvent.changeText(v.getByTestId("schedule-where"), "Studio A");

    // Weekly on Monday and the date's Thursday.
    fireEvent.press(v.getByTestId("schedule-repeat"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-mode-weekly"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-day-1"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-weeks-6"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-done"));
    expect(v.getByText("Weekly · Mon and Thu")).toBeTruthy();
    // Back to no repeat and on again keeps only the date's day.
    fireEvent.press(v.getByTestId("schedule-repeat"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-mode-none"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-mode-weekly"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-day-1"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-day-4"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-weeks-6"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-done"));
    expect(v.getByText("Weekly · Mon and Thu")).toBeTruthy();

    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input).toMatchObject({
      kind: "in_person",
      startsAt: new Date(2026, 9, 29, 7).toISOString(),
      durationMin: 60,
      location: "Studio A",
      workoutId: "w-up",
      clientIds: ["c-sam"],
      reminderMinutes: 120,
      repeat: { frequency: "weekly", count: 12, weekdays: [1, 4] },
    });
    expect(onSaved).toHaveBeenCalledWith("12 sessions scheduled", {
      startsAt: new Date(2026, 9, 29, 7).toISOString(),
      open: true,
    });
  });

  it("closes itself once saved, but nothing if it was closed while saving", async () => {
    const a = setUp();
    await settle();
    fireEvent.press(a.v.getByTestId("schedule-submit"));
    await settle();
    expect(a.onClose).toHaveBeenCalledTimes(1);
    expect(a.onSaved).toHaveBeenCalledTimes(1);
    a.v.unmount();

    const b = setUp();
    await settle();
    const held = holdCall(b.h.api, "createCoachSession");
    fireEvent.press(b.v.getByTestId("schedule-submit"));
    await settle();
    expect(held.calls).toHaveLength(1);
    b.v.unmount();
    await held.release();
    expect(b.onClose).not.toHaveBeenCalled();
    // It was still booked, so it still says so, marked as closed (PER-266).
    expect(b.onSaved).toHaveBeenCalledTimes(1);
    expect(b.onSaved.mock.calls[0]![1]).toMatchObject({ open: false });
  });

  it("keeps the coach's own pick when the programme answers later", async () => {
    let open = () => {};
    const gate = new Promise<void>((r) => {
      open = r;
    });
    const { h, v } = setUp(true, gate);
    await settle();
    fireEvent.press(v.getByTestId("schedule-workout"));
    fireEvent.press(v.getByTestId("schedule-workout-options-w-lib"));
    await act(async () => open());
    await settle();
    expect(h.api.getProgramCalls).toEqual(["p1"]);
    expect(v.getByText("Mobility")).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-length"));
    fireEvent.press(v.getByTestId("schedule-length-options-45"));
    fireEvent.press(v.getByTestId("schedule-reminder"));
    fireEvent.press(v.getByTestId("schedule-reminder-options-0"));
    expect(v.getByText("45 min")).toBeTruthy();
    expect(v.getByText("Invite only")).toBeTruthy();
    // Closing a list without a pick changes nothing.
    fireEvent.press(v.getByTestId("schedule-time"));
    fireEvent.press(v.getByTestId("schedule-time-options-backdrop"));
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(h.api.createCoachSessionCalls[0]!.input).toMatchObject({
      workoutId: "w-lib",
      durationMin: 45,
      reminderMinutes: null,
    });
  });

  it("offers the library alone when the client has no programme", async () => {
    const { v } = setUp(false);
    await settle();
    expect(v.getByTestId("schedule-workout").props.accessibilityLabel).toBe(
      "Workout: None",
    );
    fireEvent.press(v.getByTestId("schedule-workout"));
    expect(v.getByTestId("schedule-workout-options-w-lib")).toBeTruthy();
    expect(v.queryByText(/from Lean bulk/)).toBeNull();
  });
});

describe("ScheduleSheetContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the sheet, its choices and a failed save follow the language", async () => {
    const { h, v } = setUp();
    await settle();
    h.api.createCoachSessionResults.push(
      fail({ kind: "api", code: "server", message: "boom", status: 500 }),
    );
    await act(async () => {
      fireEvent.press(v.getByTestId("schedule-submit"));
    });
    expect(v.getByText(/^We couldn't save this session/)).toBeTruthy();
    expect(leftAfterGerman(v)).toEqual([]);
    expect(v.getByText("Einheit mit Sam")).toBeTruthy();
    expect(v.getByText("Upper B · aus Lean bulk")).toBeTruthy();
    expect(v.getByText("Einladung + Erinnerung 2 Std. vorher")).toBeTruthy();
    expect(v.getByText(/^Wir konnten diese Einheit nicht/)).toBeTruthy();
    fireEvent.press(v.getByTestId("schedule-repeat"));
    fireEvent.press(v.getByTestId("schedule-repeat-options-mode-weekly"));
    expect(v.getByLabelText("An diesen Tagen")).toBeTruthy();
    expect(v.getByLabelText("Mittwoch, Tag des Datums")).toBeTruthy();
    expect(v.getByLabelText("Montag")).toBeTruthy();
  });
});
