import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent, renderHook } from "@testing-library/react-native";
import { useState } from "react";
import type { ExerciseSet } from "@/domain/models/session";
import { sameTypedNumber } from "@/shared/utils/typed-number";
import { Stepper } from "@/ui/components/foundation/Stepper";
import { ActiveSupersetExerciseRow } from "@/ui/components/session/ActiveSupersetRow/ActiveSupersetExerciseRow";
import { SetLogger } from "@/ui/components/session/SetLogger";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { useNumberText } from "../useNumberText";
import { useRewriteNumbers } from "../useRewriteNumbers";

afterEach(() => act(() => setCurrentLanguage("en")));

const WAYS = [
  ["en", "de", "1.125", "1,125"],
  ["de", "en", "1,125", "1.125"],
] as const;

const field = (initial: string) =>
  renderHook(() => {
    const [text, setText] = useState(initial);
    useRewriteNumbers(setText);
    return { text, setText };
  });

describe("useRewriteNumbers", () => {
  it.each(WAYS)("from %s to %s: %s becomes %s", (from, to, before, after) => {
    setCurrentLanguage(from);
    const { result } = field(before);
    act(() => setCurrentLanguage(to));
    expect(result.current.text).toBe(after);
    act(() => setCurrentLanguage(from));
    expect(result.current.text).toBe(before);
  });

  it("a thousand typed in English stays a thousand", () => {
    const { result } = field("1,000");
    act(() => setCurrentLanguage("de"));
    expect(result.current.text).toBe("1000");
  });

  it.each(["", "-", "82.", "82,", "1.2.", "abc"])(
    "leaves %p, not a complete number, as typed",
    (text) => {
      const { result } = field(text);
      act(() => setCurrentLanguage("de"));
      expect(result.current.text).toBe(text);
    },
  );
});

it("numbers are compared by value, in the language on screen", () => {
  expect(sameTypedNumber("82.40", "82.4")).toBe(true);
  expect(sameTypedNumber("82,4", "82.4")).toBe(true);
  expect(sameTypedNumber("1,125", "1.125")).toBe(false);
  expect(sameTypedNumber("", "0")).toBe(false);
  expect(sameTypedNumber("", "")).toBe(true);
  expect(sameTypedNumber("abc", "abd")).toBe(false);
});

it.each(WAYS)(
  "useNumberText, %s to %s: typed text %s becomes %s and keeps its value",
  (from, to, before, after) => {
    setCurrentLanguage(from);
    const onChange = jest.fn();
    const { result } = renderHook(() => {
      const [value, setValue] = useState<number | null>(null);
      return {
        value,
        ...useNumberText(value, (v) => {
          onChange(v);
          setValue(v);
        }),
      };
    });
    act(() => result.current.onChangeText(before));
    act(() => setCurrentLanguage(to));
    expect(result.current).toMatchObject({ text: after, value: 1.125 });
    expect(onChange).toHaveBeenCalledTimes(1);
  },
);

it.each(WAYS)(
  "Stepper, %s to %s: %s is handed over as %s",
  (from, to, before, after) => {
    setCurrentLanguage(from);
    const onBlur = jest.fn();
    const r = renderWithTheme(
      <Stepper
        label="Weight"
        value={1.125}
        onDec={jest.fn()}
        onInc={jest.fn()}
        onType={jest.fn()}
        onBlur={onBlur}
        testID="s"
      />,
    );
    expect(r.getByTestId("s").props.value).toBe(before);
    act(() => setCurrentLanguage(to));
    r.unmount();
    expect(onBlur).toHaveBeenCalledWith(after);
  },
);

const set = (over: Partial<ExerciseSet>): ExerciseSet => ({
  id: "set-1",
  sessionExerciseId: "se-1",
  setNumber: 1,
  weightKg: 1.125,
  reps: 8,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: false,
  completedAt: null,
  ...over,
});

it.each(WAYS)(
  "a set, %s to %s: the weight %s becomes %s, and new reps leave it alone",
  (from, to, before, after) => {
    setCurrentLanguage(from);
    const onChange = jest.fn();
    const r = renderWithTheme(
      <SetLogger
        set={set({})}
        setNumber={1}
        previous={null}
        onChange={onChange}
        onRemove={jest.fn()}
        onFillPrevious={jest.fn()}
      />,
    );
    expect(r.getByTestId("set-logger-weight").props.value).toBe(before);
    act(() => setCurrentLanguage(to));
    expect(r.getByTestId("set-logger-weight").props.value).toBe(after);
    fireEvent.changeText(r.getByTestId("set-logger-reps"), "9");
    fireEvent(r.getByTestId("set-logger-weight"), "blur");
    expect(onChange.mock.calls).toEqual([[{ reps: 9 }]]);
    // Typing on from the rewritten text means the same number.
    fireEvent.changeText(r.getByTestId("set-logger-weight"), after);
    expect(onChange).toHaveBeenLastCalledWith({ weightKg: 1.125 });
  },
);

it.each(WAYS)(
  "a superset row, %s to %s: the weight %s becomes %s",
  (from, to, before, after) => {
    setCurrentLanguage(from);
    const onUpdateSet = jest.fn();
    const props = {
      sessionExerciseId: "se-1",
      exerciseName: "Row",
      setNumber: 1,
      currentSet: set({}),
      previousSet: null,
      weightUnit: "kg",
      onUpdateSet,
      onFillPrevious: jest.fn(),
    } as unknown as React.ComponentProps<typeof ActiveSupersetExerciseRow>;
    const r = renderWithTheme(<ActiveSupersetExerciseRow {...props} />);
    const weight = () => r.getByTestId("superset-row-se-1-1-weight");
    expect(weight().props.value).toBe(before);
    act(() => setCurrentLanguage(to));
    expect(weight().props.value).toBe(after);
    fireEvent.changeText(r.getByTestId("superset-row-se-1-1-reps"), "9");
    expect(onUpdateSet.mock.calls).toEqual([[{ reps: 9 }]]);
    fireEvent.changeText(weight(), after);
    expect(onUpdateSet).toHaveBeenLastCalledWith({ weightKg: 1.125 });
  },
);
