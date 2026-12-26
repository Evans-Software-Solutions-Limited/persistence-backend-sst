import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { Platform } from "react-native";
import {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { renderWithTheme } from "../../../../__tests__/test-utils";

import {
  DateCalendarModal,
  DatePickerField,
  nativeDatePickerWidth,
  nativeDateSheetHeightPercent,
} from "../DatePickerField";

describe("DatePickerField", () => {
  const originalPlatform = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: originalPlatform,
    });
    jest.restoreAllMocks();
  });

  it("looks like a form field and confirms the native wheel selection", () => {
    const onChange = jest.fn();
    const screen = renderWithTheme(
      <DatePickerField
        label="Date of birth"
        value="1994-03-12"
        onChange={onChange}
        maximumDate="2026-09-01"
        locale="en-GB"
      />,
    );

    expect(screen.getByText("12 Mar 1994")).toBeTruthy();
    fireEvent.press(screen.getByTestId("date-picker-field"));
    expect(screen.getByTestId("date-picker-field-drawer-wheels")).toBeTruthy();
    fireEvent(screen.getByTestId("date-picker-field-drawer-native"), "change", {
      nativeEvent: { timestamp: new Date(1994, 2, 8, 12).getTime() },
    });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId("date-picker-field-drawer-confirm"));

    expect(onChange).toHaveBeenCalledWith("1994-03-08");
  });

  it("supports clearing an optional date", () => {
    const onChange = jest.fn();
    const screen = renderWithTheme(
      <DatePickerField
        label="Date of birth"
        value="1994-03-12"
        onChange={onChange}
      />,
    );

    fireEvent.press(screen.getByTestId("date-picker-field"));
    fireEvent.press(screen.getByTestId("date-picker-field-drawer-clear"));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("opens Android's native picker with bounds and ignores dismissals", () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    const open = jest
      .spyOn(DateTimePickerAndroid, "open")
      .mockImplementation(() => undefined);
    const onChange = jest.fn();
    const screen = renderWithTheme(
      <DatePickerField
        label="Date of birth"
        value="1994-03-12"
        minimumDate="1900-01-01"
        maximumDate="2026-09-01"
        onChange={onChange}
      />,
    );

    fireEvent.press(screen.getByTestId("date-picker-field"));
    expect(open).toHaveBeenCalledTimes(1);
    const options = open.mock.calls[0]?.[0];
    expect(options?.minimumDate).toEqual(new Date(1900, 0, 1, 12));
    expect(options?.maximumDate).toEqual(new Date(2026, 8, 1, 12));

    options?.onChange?.(
      { type: "dismissed" } as DateTimePickerEvent,
      new Date(1994, 2, 8, 12),
    );
    expect(onChange).not.toHaveBeenCalled();

    options?.onChange?.(
      { type: "set" } as DateTimePickerEvent,
      new Date(1994, 2, 8, 12),
    );
    expect(onChange).toHaveBeenCalledWith("1994-03-08");
  });

  it("never sends Android a maximum without a minimum (the 1970 clamp)", () => {
    // The library clamps Android picks to `minimumDate`, defaulting to the
    // 1970 epoch when it is missing — a 1968 birth date became 1970-01-01.
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    const open = jest
      .spyOn(DateTimePickerAndroid, "open")
      .mockImplementation(() => undefined);
    const screen = renderWithTheme(
      <DatePickerField
        label="Date of birth"
        value=""
        maximumDate="2026-11-03"
        onChange={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId("date-picker-field"));
    const options = open.mock.calls[0]?.[0];
    expect(options?.minimumDate).toEqual(new Date(1900, 0, 1, 12));
    expect(options?.maximumDate).toEqual(new Date(2026, 10, 3, 12));
  });

  it("leaves Android unbounded when the caller sets no bounds", () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    const open = jest
      .spyOn(DateTimePickerAndroid, "open")
      .mockImplementation(() => undefined);
    const screen = renderWithTheme(
      <DatePickerField label="Date" value="" onChange={jest.fn()} />,
    );

    fireEvent.press(screen.getByTestId("date-picker-field"));
    expect(open.mock.calls[0]?.[0]?.minimumDate).toBeUndefined();
  });

  it("clears the date from the button Android shows below the field", () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "android",
    });
    const onChange = jest.fn();
    const screen = renderWithTheme(
      <DatePickerField
        label="Date of birth"
        value="1994-03-12"
        onChange={onChange}
        allowClear
      />,
    );
    fireEvent.press(screen.getByTestId("date-picker-field-clear"));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("chooses from the calendar on the web, then closes it", () => {
    Object.defineProperty(Platform, "OS", {
      configurable: true,
      value: "web",
    });
    const onChange = jest.fn();
    const screen = renderWithTheme(
      <DatePickerField
        label="Date of birth"
        value="1994-03-12"
        onChange={onChange}
        allowClear
      />,
    );
    const calendar = "date-picker-field-calendar";
    fireEvent.press(screen.getByTestId("date-picker-field"));
    fireEvent.press(screen.getByTestId(`${calendar}-day-1994-03-08`));
    expect(onChange).toHaveBeenCalledWith("1994-03-08");
    expect(screen.queryByTestId(`${calendar}-day-1994-03-08`)).toBeNull();

    fireEvent.press(screen.getByTestId("date-picker-field"));
    fireEvent.press(screen.getByTestId(`${calendar}-close`));
    expect(screen.queryByTestId(`${calendar}-day-1994-03-08`)).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("uses a taller native drawer where a small iPhone needs it", () => {
    expect(nativeDateSheetHeightPercent(667)).toBe(69);
    expect(nativeDateSheetHeightPercent(956)).toBe(52);
  });

  it("gives the native spinner the drawer's full padded width", () => {
    expect(nativeDatePickerWidth(440)).toBe(400);
    expect(nativeDatePickerWidth(375)).toBe(335);
  });
});

describe("DateCalendarModal", () => {
  it("offers direct year and month navigation for birth dates", () => {
    const screen = renderWithTheme(
      <DateCalendarModal
        visible
        selectedDate="1994-03-12"
        minimumDate="1900-01-01"
        maximumDate="2026-09-01"
        onSelectDate={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId("date-calendar-modal-year-selector"));
    expect(screen.getByTestId("date-calendar-modal-year-1994")).toBeTruthy();
    fireEvent.press(screen.getByTestId("date-calendar-modal-year-1994"));
    fireEvent.press(screen.getByTestId("date-calendar-modal-month-8"));
    expect(
      screen.getByTestId("date-calendar-modal-day-1994-08-12"),
    ).toBeTruthy();
  });

  it("pages by a month, a year or twelve years, whichever is showing", () => {
    const screen = renderWithTheme(
      <DateCalendarModal
        visible
        selectedDate="1994-03-12"
        onSelectDate={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    const id = "date-calendar-modal";
    const label = () =>
      [screen.getByTestId(`${id}-month-label`).props.children].flat().join("");
    fireEvent.press(screen.getByTestId(`${id}-next-month`));
    expect(screen.getByTestId(`${id}-day-1994-04-12`)).toBeTruthy();
    fireEvent.press(screen.getByTestId(`${id}-month-selector`));
    fireEvent.press(screen.getByTestId(`${id}-next-month`));
    expect(label()).toBe("1995");
    fireEvent.press(screen.getByTestId(`${id}-year-selector`));
    expect(label()).toBe("1992–2003");
    fireEvent.press(screen.getByTestId(`${id}-prev-month`));
    expect(label()).toBe("1980–1991");
  });

  it("enforces minimum and maximum dates accessibly", () => {
    const screen = renderWithTheme(
      <DateCalendarModal
        visible
        selectedDate="2026-08-15"
        minimumDate="2026-08-10"
        maximumDate="2026-08-20"
        onSelectDate={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId("date-calendar-modal-day-2026-08-09").props
        .accessibilityState.disabled,
    ).toBe(true);
    expect(
      screen.getByTestId("date-calendar-modal-day-2026-08-21").props
        .accessibilityState.disabled,
    ).toBe(true);
  });
});

describe("in German (PER-246)", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("names the days, months and buttons in German", () => {
    act(() => setCurrentLanguage("de"));
    const screen = renderWithTheme(
      <DateCalendarModal
        visible
        selectedDate="2026-03-12"
        minimumDate="1900-01-01"
        maximumDate="2026-09-01"
        onSelectDate={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByText(/März/)).toBeTruthy();
    // Montag, Dienstag, Mittwoch, Donnerstag, Freitag, Samstag, Sonntag.
    expect(screen.getAllByText("M")).toHaveLength(2);
    expect(screen.getAllByText("D")).toHaveLength(2);
    expect(screen.getAllByText("S")).toHaveLength(2);
    expect(screen.getByLabelText("Nächster Monat")).toBeTruthy();
  });
});
