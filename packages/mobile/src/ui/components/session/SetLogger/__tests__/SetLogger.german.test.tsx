import { act, fireEvent } from "@testing-library/react-native";
import React from "react";
import { setCurrentLanguage } from "@persistence/i18n";
import { SetLogger } from "../SetLogger";
import { renderWithTheme } from "../../../../../../__tests__/test-utils";
import type { ExerciseSet } from "@/domain/models/session";

const buildSet = (overrides: Partial<ExerciseSet> = {}): ExerciseSet => ({
  id: "set-1",
  sessionExerciseId: "se-1",
  setNumber: 1,
  weightKg: null,
  reps: null,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: false,
  completedAt: null,
  ...overrides,
});

const element = (set: ExerciseSet, onChange = jest.fn()) => (
  <SetLogger
    set={set}
    setNumber={1}
    previous={{ weightKg: 62.5, reps: 8 }}
    onChange={onChange}
    onRemove={jest.fn()}
    onFillPrevious={jest.fn()}
  />
);

describe("SetLogger in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("shows 62,5 and saves it as 62.5", () => {
    setCurrentLanguage("de");
    const onChange = jest.fn();
    const r = renderWithTheme(
      element(buildSet({ weightKg: 62.5, reps: 8 }), onChange),
    );
    const weight = r.getByTestId("set-logger-weight");
    expect(weight.props.value).toBe("62,5");
    expect(r.getByText("8 Wdh. • 62,5 kg")).toBeTruthy();
    fireEvent.changeText(weight, "");
    fireEvent.changeText(weight, "62,5");
    expect(onChange).toHaveBeenLastCalledWith({ weightKg: 62.5 });
  });

  it("leaves 1.125 and an empty weight untouched", () => {
    setCurrentLanguage("de");
    const onChange = jest.fn();
    const r = renderWithTheme(element(buildSet({ weightKg: 1.125 }), onChange));
    const weight = r.getByTestId("set-logger-weight");
    expect(weight.props.value).toBe("1,125");
    fireEvent(weight, "blur");
    expect(onChange).not.toHaveBeenCalled();
    r.rerender(element(buildSet({ weightKg: null }), onChange));
    expect(r.getByTestId("set-logger-weight").props.value).toBe("");
  });

  it("rewrites an open field when the language changes", () => {
    const r = renderWithTheme(element(buildSet({ weightKg: 1.125 })));
    expect(r.getByTestId("set-logger-weight").props.value).toBe("1.125");
    expect(r.getByText("8 reps • 62.5 kg")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(r.getByTestId("set-logger-weight").props.value).toBe("1,125");
    expect(r.getByText("8 Wdh. • 62,5 kg")).toBeTruthy();
    expect(r.getByLabelText("Satz entfernen")).toBeTruthy();
  });

  it.each([
    ["en", "de", "1.125", "1,125"],
    ["de", "en", "1,125", "1.125"],
  ] as const)(
    "keeps what was typed when %s changes to %s",
    (from, to, before, after) => {
      setCurrentLanguage(from);
      const r = renderWithTheme(element(buildSet()));
      const weight = () => r.getByTestId("set-logger-weight");
      fireEvent.changeText(weight(), before);
      act(() => setCurrentLanguage(to));
      expect(weight().props.value).toBe(after);
      // The save comes back from the phone's database: the text stays.
      r.rerender(element(buildSet({ weightKg: 1.125, reps: 5 })));
      expect(weight().props.value).toBe(after);
    },
  );

  it.each([
    ["en", "de", "1.25", "1,25"],
    ["de", "en", "1,25", "1.25"],
  ] as const)(
    "rewrites a focused distance when %s changes to %s",
    (from, to, before, after) => {
      setCurrentLanguage(from);
      const r = renderWithTheme(
        <SetLogger
          set={buildSet()}
          setNumber={1}
          trackingMode="cardio"
          previous={null}
          onChange={jest.fn()}
          onRemove={jest.fn()}
          onFillPrevious={jest.fn()}
        />,
      );
      const distance = () => r.getByTestId("set-logger-distance");
      fireEvent(distance(), "focus");
      fireEvent.changeText(distance(), before);
      act(() => setCurrentLanguage(to));
      expect(distance().props.value).toBe(after);
    },
  );
});
