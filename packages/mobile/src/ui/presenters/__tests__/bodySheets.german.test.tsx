import { act, fireEvent } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { renderWithTheme } from "../../../../__tests__/test-utils";
import { logMeasurementCommand } from "@/application/commands/log-measurement.command";
import { SleepLogSheetPresenter } from "../SleepLogSheetPresenter";
import { WeighInSheetPresenter } from "../WeighInSheetPresenter";

const weighIn = (onSave = jest.fn()) =>
  renderWithTheme(
    <WeighInSheetPresenter
      visible
      onClose={jest.fn()}
      onSave={onSave}
      history={[72.4]}
      today={new Date(2026, 5, 10, 12)}
    />,
  );

afterEach(() => act(() => setCurrentLanguage("en")));

it("shows a prefilled 72.4 as 72,4 and saves 72.4", () => {
  setCurrentLanguage("de");
  const onSave = jest.fn();
  const view = weighIn(onSave);
  expect(view.getByTestId("weigh-in-input").props.value).toBe("72,4");
  fireEvent.press(view.getByText("72,4 kg · Heute eintragen"));
  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ weightKg: 72.4, unit: "kg" }),
  );
});

it("follows a language change while the weigh-in sheet is open", () => {
  const view = weighIn();
  expect(view.getByText("Log 72.4 kg · Today")).toBeTruthy();
  act(() => setCurrentLanguage("de"));
  expect(view.getByText("Gewicht eintragen")).toBeTruthy();
  expect(view.getByLabelText("Gestern")).toBeTruthy();
});

it("writes a sleep duration as a German clock time", () => {
  const view = renderWithTheme(
    <SleepLogSheetPresenter
      visible
      onClose={jest.fn()}
      onSave={jest.fn()}
      defaultDurationMinutes={425}
    />,
  );
  expect(view.getByText("Log 7h 5m")).toBeTruthy();
  act(() => setCurrentLanguage("de"));
  expect(view.getByText("7:05 h eintragen")).toBeTruthy();
});

it("gives the weight error in the language on screen", () => {
  setCurrentLanguage("de");
  const result = logMeasurementCommand(
    { storage: {} as never, userId: "u1", day: "2026-06-10" },
    { weightKg: 5000 },
  );
  expect(result.ok ? null : result.error.fields.weightKg).toBe(
    "Gib ein realistisches Gewicht ein.",
  );
});
