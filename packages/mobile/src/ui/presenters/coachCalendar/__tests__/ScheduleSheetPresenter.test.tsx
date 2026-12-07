import { fireEvent } from "@testing-library/react-native";
import { blankValues } from "@/ui/forms/scheduleSessionForms";
import {
  ScheduleSheetPresenter,
  type ScheduleSheetPresenterProps,
  sheetHeight,
} from "@/ui/presenters/coachCalendar/ScheduleSheetPresenter";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

/** PER-195 (canvas C4c): the sheet's fields, rows and their choices. */

const noop = () => {};

function props(
  over: Partial<ScheduleSheetPresenterProps> = {},
): ScheduleSheetPresenterProps {
  return {
    visible: true,
    title: "Schedule with Sam",
    mode: "create",
    values: blankValues({
      clientIds: ["c-sam"],
      start: new Date(2026, 9, 30, 7),
    }),
    errors: {},
    onChange: noop,
    kinds: ["in_person", "video", "check_in_call"],
    clients: null,
    withNames: null,
    getsLabel: "Sam gets",
    workouts: [
      { id: "w-up", name: "Upper B", from: "Lean bulk" },
      { id: "w-lib", name: "Mobility" },
    ],
    scope: null,
    onScope: noop,
    chooser: null,
    onChooser: noop,
    dateOpen: false,
    onDateOpen: noop,
    minDate: "2026-10-28",
    maxDate: "2027-10-28",
    busy: false,
    offline: false,
    error: null,
    onSubmit: noop,
    onClose: noop,
    ...over,
  };
}

describe("ScheduleSheetPresenter (C4c)", () => {
  it("draws Date, Time and Length as fields; Workout, Repeats and Sam gets as rows", () => {
    const v = renderWithTheme(
      <ScheduleSheetPresenter
        {...props({
          values: {
            ...props().values,
            workoutId: "w-up",
            repeatWeeks: 4,
            repeatDays: [1],
          },
        })}
      />,
    );
    expect(v.getByText("Fri 30 Oct")).toBeTruthy();
    expect(v.getByText("07:00")).toBeTruthy();
    expect(v.getByText("1 h")).toBeTruthy();
    expect(v.getByText("Upper B · from Lean bulk")).toBeTruthy();
    expect(v.getByText("Weekly · Mon and Fri")).toBeTruthy();
    expect(v.getByText("Invite + reminder 2 h before")).toBeTruthy();
    expect(v.getByText("Schedule")).toBeTruthy();
  });

  it("asks for a date and time before they're set, and says Saving…", () => {
    const v = renderWithTheme(
      <ScheduleSheetPresenter
        {...props({
          values: {
            ...props().values,
            date: "",
            time: "",
            repeatWeeks: 2,
          },
          busy: true,
          clients: [],
        })}
      />,
    );
    expect(v.getByText("Pick a date")).toBeTruthy();
    expect(v.getByText("Pick a time")).toBeTruthy();
    // A repeat with no date yet has no weekday to name.
    expect(v.getByText("Weekly")).toBeTruthy();
    expect(v.getByText("No active clients yet.")).toBeTruthy();
    expect(v.getByText("Saving…")).toBeTruthy();
  });

  it("opens each list from its field or row, and closes with the pick", () => {
    const onChooser = jest.fn();
    const onChange = jest.fn();
    const v = renderWithTheme(
      <ScheduleSheetPresenter {...props({ onChooser })} />,
    );
    for (const id of ["time", "length", "workout", "repeat", "reminder"]) {
      fireEvent.press(v.getByTestId(`schedule-${id}`));
      expect(onChooser).toHaveBeenLastCalledWith(id);
    }
    const open = renderWithTheme(
      <ScheduleSheetPresenter
        {...props({ chooser: "workout", onChooser, onChange })}
      />,
    );
    fireEvent.press(open.getByTestId("schedule-workout-options-w-lib"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ workoutId: "w-lib" }),
    );
    expect(onChooser).toHaveBeenLastCalledWith(null);
  });

  it("hugs its fields for one client, and grows when there's more to list", () => {
    const base = { clients: null, withNames: null, scope: null };
    expect(sheetHeight(base)).toBe("peek");
    expect(sheetHeight({ ...base, clients: [] })).toBe("tall");
    expect(sheetHeight({ ...base, withNames: "Sam Patel" })).toBe("tall");
    expect(sheetHeight({ ...base, scope: "this" })).toBe("tall");
  });

  it("on Edit says Save and shows no Repeats", () => {
    const v = renderWithTheme(
      <ScheduleSheetPresenter
        {...props({ mode: "edit", title: "Edit session" })}
      />,
    );
    expect(v.getByText("Save")).toBeTruthy();
    expect(v.queryByTestId("schedule-repeat")).toBeNull();
  });
});
