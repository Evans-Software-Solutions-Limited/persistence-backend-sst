import { fireEvent } from "@testing-library/react-native";
import React from "react";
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

describe("SetLogger", () => {
  it("renders the set number, previous hint, and reps + weight inputs", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={{ weightKg: 80, reps: 8 }}
        onChange={jest.fn()}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    expect(getByText("1")).toBeTruthy();
    expect(getByText("8 reps • 80 kg")).toBeTruthy();
    expect(getByTestId("set-logger-reps")).toBeTruthy();
    expect(getByTestId("set-logger-weight")).toBeTruthy();
  });

  it("converts the previous-set chip to lb when weightUnit is lb (device-QA #8b)", () => {
    const { getByText } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={{ weightKg: 80, reps: 8 }}
        weightUnit="lb"
        onChange={jest.fn()}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    // 80 kg -> 176.4 lb (weightInUnit, 1dp).
    expect(getByText("8 reps • 176.4 lb")).toBeTruthy();
  });

  it("renders an em dash when no previous set is supplied", () => {
    const { getByText } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={jest.fn()}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    expect(getByText("—")).toBeTruthy();
  });

  it("dispatches onChange with the parsed weight on text change", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-weight"), "82.5");
    expect(onChange).toHaveBeenCalledWith({ weightKg: 82.5 });
  });

  it.each([
    ["82,5", 82.5],
    ["82.5", 82.5],
    ["1,000", 1000],
  ])("reads a typed weight of %s as %s kg (PER-246)", (typed, weightKg) => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-weight"), typed);
    expect(onChange).toHaveBeenLastCalledWith({ weightKg });
  });

  it("reads 1,000 reps as a thousand and 2,5 km as 2,500 m (PER-246)", () => {
    const onChange = jest.fn();
    const strength = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(strength.getByTestId("set-logger-reps"), "1,000");
    expect(onChange).toHaveBeenLastCalledWith({ reps: 1000 });
    strength.unmount();
    const cardio = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        trackingMode="cardio"
        preferredUnits="metric"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(cardio.getByTestId("set-logger-distance"), "2,5");
    expect(onChange).toHaveBeenLastCalledWith({ distanceMeters: 2500 });
  });

  it("shows the stored weight in lb and stores a typed lb weight as kg (PER-98)", () => {
    // The column header reads LB for an lb athlete; the field used to show and
    // write the raw kg number underneath it.
    const onChange = jest.fn();
    const { getByTestId, rerender } = renderWithTheme(
      <SetLogger
        set={buildSet({ weightKg: 100 })}
        setNumber={1}
        previous={null}
        weightUnit="lb"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    expect(getByTestId("set-logger-weight").props.value).toBe("220.5");
    fireEvent.changeText(getByTestId("set-logger-weight"), "225");
    expect(onChange).toHaveBeenCalledWith({ weightKg: 102.058 });
    // The command echoes the stored kg back: the typed text stays as typed.
    rerender(
      <SetLogger
        set={buildSet({ weightKg: 102.058 })}
        setNumber={1}
        previous={null}
        weightUnit="lb"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    expect(getByTestId("set-logger-weight").props.value).toBe("225");
  });

  // Sentry PERSISTENCE-MOBILE-2: 35532 kg could not be stored and stranded
  // the workout in the sync queue. The field refuses the keystroke instead.
  it("refuses a keystroke that takes the weight past 9999.99 kg", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    const input = getByTestId("set-logger-weight");
    fireEvent.changeText(input, "3553");
    fireEvent.changeText(input, "35532");
    expect(onChange).toHaveBeenLastCalledWith({ weightKg: 3553 });
    expect(onChange).not.toHaveBeenCalledWith({ weightKg: 35532 });
    expect(getByTestId("set-logger-weight").props.value).toBe("3553");
    fireEvent.changeText(input, "9999.99");
    expect(onChange).toHaveBeenLastCalledWith({ weightKg: 9999.99 });
  });

  it("applies the cap to the kg value when the athlete types lb", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        weightUnit="lb"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    // 22,045 lb is 9,999.4 kg (allowed); 22,050 lb is 10,001.7 kg (refused).
    fireEvent.changeText(getByTestId("set-logger-weight"), "22045");
    fireEvent.changeText(getByTestId("set-logger-weight"), "22050");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("ignores invalid weight input (no onChange when text doesn't parse)", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-weight"), "abc");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("ignores invalid reps input", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-reps"), "abc");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clears reps → null when the input is emptied", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet({ reps: 8 })}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-reps"), "");
    expect(onChange).toHaveBeenCalledWith({ reps: null });
  });

  it("dispatches { weightKg: null } when the weight input is cleared", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet({ weightKg: 80 })}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-weight"), "");
    expect(onChange).toHaveBeenCalledWith({ weightKg: null });
  });

  it("dispatches onChange with parsed reps", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-reps"), "8");
    expect(onChange).toHaveBeenCalledWith({ reps: 8 });
  });

  it("logs cardio duration and converts metric distance to metres", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        trackingMode="cardio"
        preferredUnits="metric"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-duration"), "25:30");
    fireEvent.changeText(getByTestId("set-logger-distance"), "5");
    expect(onChange).toHaveBeenCalledWith({ durationSeconds: 1530 });
    expect(onChange).toHaveBeenCalledWith({ distanceMeters: 5000 });
  });

  it("preserves focused cardio text while command echoes update the set", () => {
    const onChange = jest.fn();
    const baseProps = {
      setNumber: 1,
      previous: null,
      trackingMode: "cardio" as const,
      preferredUnits: "metric" as const,
      onChange,
      onRemove: jest.fn(),
      onFillPrevious: jest.fn(),
    };
    const { getByTestId, rerender } = renderWithTheme(
      <SetLogger {...baseProps} set={buildSet()} />,
    );
    const durationInput = getByTestId("set-logger-duration");
    fireEvent(durationInput, "focus");
    fireEvent.changeText(durationInput, "2");
    rerender(
      <SetLogger {...baseProps} set={buildSet({ durationSeconds: 120 })} />,
    );
    expect(getByTestId("set-logger-duration").props.value).toBe("2");

    fireEvent.changeText(getByTestId("set-logger-duration"), "25:3");
    rerender(<SetLogger {...baseProps} set={buildSet()} />);
    expect(getByTestId("set-logger-duration").props.value).toBe("25:3");
    fireEvent(getByTestId("set-logger-duration"), "blur");
    expect(getByTestId("set-logger-duration").props.value).toBe("");

    const distanceInput = getByTestId("set-logger-distance");
    fireEvent(distanceInput, "focus");
    fireEvent.changeText(distanceInput, "1.");
    rerender(
      <SetLogger {...baseProps} set={buildSet({ distanceMeters: 1_000 })} />,
    );
    expect(getByTestId("set-logger-distance").props.value).toBe("1.");
    fireEvent(getByTestId("set-logger-distance"), "blur");
    expect(getByTestId("set-logger-distance").props.value).toBe("1");
  });

  it("converts an imperial plyometric jump distance to metres", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        trackingMode="plyometric"
        preferredUnits="imperial"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-distance"), "24");
    expect(onChange).toHaveBeenCalledWith({
      distanceMeters: expect.closeTo(0.6096, 8),
    });
    fireEvent(getByTestId("set-logger-distance"), "focus");
    fireEvent(getByTestId("set-logger-distance"), "blur");
    expect(getByTestId("set-logger-distance").props.value).toBe("");
  });

  it("rejects a numeric distance that overflows JavaScript's finite range", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        trackingMode="cardio"
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-distance"), "9".repeat(400));
    expect(onChange).toHaveBeenCalledWith({ distanceMeters: null });
  });

  it("hydrates metric values and clears invalid activity input", () => {
    const onChange = jest.fn();
    const baseProps = {
      set: buildSet(),
      setNumber: 1,
      previous: null,
      onChange,
      onRemove: jest.fn(),
      onFillPrevious: jest.fn(),
    };
    const { getByTestId, rerender } = renderWithTheme(
      <SetLogger
        {...baseProps}
        set={{ ...baseProps.set, durationSeconds: 90, distanceMeters: 5_000 }}
        trackingMode="cardio"
        onChange={onChange}
      />,
    );
    expect(getByTestId("set-logger-duration").props.value).toBe("1:30");
    expect(getByTestId("set-logger-distance").props.value).toBe("5");

    fireEvent.changeText(getByTestId("set-logger-duration"), "");
    expect(onChange).toHaveBeenCalledWith({ durationSeconds: null });
    fireEvent.changeText(getByTestId("set-logger-distance"), "");
    expect(onChange).toHaveBeenCalledWith({ distanceMeters: null });
    onChange.mockClear();
    fireEvent.changeText(getByTestId("set-logger-duration"), "1:99");
    fireEvent.changeText(getByTestId("set-logger-distance"), "1.2.3");
    expect(onChange).toHaveBeenNthCalledWith(1, { durationSeconds: null });
    expect(onChange).toHaveBeenNthCalledWith(2, { distanceMeters: null });

    rerender(
      <SetLogger
        {...baseProps}
        set={{ ...baseProps.set, distanceMeters: 0.6 }}
        trackingMode="plyometric"
        preferredUnits="metric"
        onChange={onChange}
      />,
    );
    expect(getByTestId("set-logger-distance").props.value).toBe("60");
  });

  it("trash icon always fires onRemove (no completion gating)", () => {
    const onRemove = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={jest.fn()}
        onRemove={onRemove}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.press(getByTestId("set-logger-remove"));
    expect(onRemove).toHaveBeenCalled();
  });

  it("trash icon also fires onRemove on a completed set", () => {
    const onRemove = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet({ isCompleted: true, weightKg: 80, reps: 8 })}
        setNumber={1}
        previous={null}
        onChange={jest.fn()}
        onRemove={onRemove}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.press(getByTestId("set-logger-remove"));
    expect(onRemove).toHaveBeenCalled();
  });

  it("Next on reps focuses this set's weight; Next on weight moves on to the next input with the keyboard up", () => {
    const { KeyboardController } = jest.requireMock(
      "react-native-keyboard-controller",
    );
    KeyboardController.setFocusTo.mockClear();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={jest.fn()}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    const reps = getByTestId("set-logger-reps");
    const weight = getByTestId("set-logger-weight");
    expect(reps.props.returnKeyType).toBe("next");
    expect(weight.props.returnKeyType).toBe("next");
    expect(weight.props.blurOnSubmit).toBe(false);

    fireEvent(reps, "submitEditing");
    expect(KeyboardController.setFocusTo).not.toHaveBeenCalled();
    fireEvent(weight, "submitEditing");
    expect(KeyboardController.setFocusTo).toHaveBeenCalledWith("next");
  });

  it("shows the set's target reps as a placeholder, never as a value", () => {
    const onChange = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        targetReps="8–10"
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    const reps = getByTestId("set-logger-reps");
    expect(reps.props.placeholder).toBe("8–10");
    expect(reps.props.value).toBe("");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the mm:ss placeholder for a cardio set even with a target", () => {
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        targetReps="10"
        trackingMode="cardio"
        previous={null}
        onChange={jest.fn()}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    expect(getByTestId("set-logger-duration").props.placeholder).toBe("mm:ss");
  });

  it("commits on blur, so tapping off keeps what was typed", () => {
    const onChange = jest.fn();
    const onCommit = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onCommit={onCommit}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    fireEvent.changeText(getByTestId("set-logger-reps"), "8");
    fireEvent(getByTestId("set-logger-reps"), "blur");
    expect(onChange).toHaveBeenCalledWith({ reps: 8 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    fireEvent.changeText(getByTestId("set-logger-weight"), "60");
    fireEvent(getByTestId("set-logger-weight"), "blur");
    expect(onChange).toHaveBeenCalledWith({ weightKg: 60 });
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it("tap on previous-hint fires onFillPrevious", () => {
    const onFillPrevious = jest.fn();
    const { getByTestId } = renderWithTheme(
      <SetLogger
        set={buildSet()}
        setNumber={1}
        previous={{ weightKg: 80, reps: 8 }}
        onChange={jest.fn()}
        onRemove={jest.fn()}
        onFillPrevious={onFillPrevious}
      />,
    );
    fireEvent.press(getByTestId("set-logger-fill-previous"));
    expect(onFillPrevious).toHaveBeenCalled();
  });
});

it.each(["strength", "cardio", "plyometric"] as const)(
  "read-only %s rows cannot emit edits, PREV fills or removals",
  (trackingMode) => {
    const onChange = jest.fn(),
      onRemove = jest.fn(),
      onFillPrevious = jest.fn();
    const r = renderWithTheme(
      <SetLogger
        set={buildSet({
          reps: 8,
          weightKg: 60,
          durationSeconds: 30,
          distanceMeters: 2,
        })}
        setNumber={1}
        previous={{ reps: 7, weightKg: 55 }}
        trackingMode={trackingMode}
        readOnly
        onChange={onChange}
        onRemove={onRemove}
        onFillPrevious={onFillPrevious}
      />,
    );
    const first = r.getByTestId(
        trackingMode === "cardio" ? "set-logger-duration" : "set-logger-reps",
      ),
      second = r.getByTestId(
        trackingMode === "strength"
          ? "set-logger-weight"
          : "set-logger-distance",
      );
    expect(first.props.editable).toBe(false);
    expect(second.props.editable).toBe(false);
    fireEvent.changeText(first, "99");
    fireEvent.changeText(second, "999");
    fireEvent.press(r.getByTestId("set-logger-fill-previous"));
    expect(onChange).not.toHaveBeenCalled();
    expect(onFillPrevious).not.toHaveBeenCalled();
    expect(r.queryByTestId("set-logger-remove")).toBeNull();
    expect(onRemove).not.toHaveBeenCalled();
  },
);
it("can hide remove while retaining deliberate writable inputs", () => {
  const onChange = jest.fn();
  const r = renderWithTheme(
    <SetLogger
      set={buildSet()}
      setNumber={1}
      previous={null}
      hideRemove
      onChange={onChange}
      onRemove={jest.fn()}
      onFillPrevious={jest.fn()}
    />,
  );
  expect(r.queryByTestId("set-logger-remove")).toBeNull();
  fireEvent.changeText(r.getByTestId("set-logger-reps"), "6");
  expect(onChange).toHaveBeenCalledWith({ reps: 6 });
});
