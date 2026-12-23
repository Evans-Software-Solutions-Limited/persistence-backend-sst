import { act, fireEvent } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { fuelDayLabel } from "@/ui/containers/FuelContainer";
import {
  FuelTargetsPresenter,
  type FuelTargetsPresenterProps,
} from "../FuelTargetsPresenter";
import { FuelProfileEditor } from "../FuelProfileEditor";
import { MealLogPresenter } from "../MealLogPresenter";
import { WaterTrackerPresenter } from "../WaterTrackerPresenter";
import { FuelLogHeaderPresenter } from "../fuel/FuelLogHeaderPresenter";
import { FuelLogSummaryPresenter } from "../fuel/FuelLogSummaryPresenter";

afterEach(() => act(() => setCurrentLanguage("en")));

function targets(over: Partial<FuelTargetsPresenterProps> = {}) {
  const props: FuelTargetsPresenterProps = {
    isLoadingInitial: false,
    isSaving: false,
    hasChanges: true,
    errorMessage: null,
    onCancel: jest.fn(),
    onSave: jest.fn(),
    trainerName: null,
    age: 28,
    gender: "female",
    heightCm: 178,
    weightKg: 79.8,
    onEditProfileField: jest.fn(),
    calorieMode: "calculated",
    onCalorieModeChange: jest.fn(),
    manualKcalText: "",
    onManualKcalTextChange: jest.fn(),
    tdee: 2480,
    kcal: 2480,
    goalLabelInfo: { name: "Halten", sub: "Gewicht halten", tone: "success" },
    macroSplit: { proteinPct: 30, carbsPct: 45, fatPct: 25 },
    macroGrams: { proteinG: 186, carbsG: 279, fatG: 69 },
    activityId: "moderate",
    onActivityChange: jest.fn(),
    goal: 0,
    onGoalChange: jest.fn(),
    macroMode: "recommended",
    onMacroModeChange: jest.fn(),
    onProteinPctChange: jest.fn(),
    onCarbsPctChange: jest.fn(),
    onFatPctChange: jest.fn(),
    waterCups: 1,
    onWaterCupsChange: jest.fn(),
    volumeUnit: "cups",
    foodPreferencesSummary: null,
    onOpenFoodPreferences: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<FuelTargetsPresenter {...props} />), props };
}

describe("Fuel diary and targets in German (PER-246)", () => {
  it("writes the date in German order and leaves the English alone", () => {
    expect(fuelDayLabel("2026-10-23")).toBe("Fri 23 Oct");
    setCurrentLanguage("de");
    expect(fuelDayLabel("2026-10-23")).toBe("Fr., 23. Okt.");
  });

  it("shows German labels, commas and plurals, and sends the same values", () => {
    setCurrentLanguage("de");
    const screen = targets();
    screen.getByText("×1,375");
    screen.getByText("79,8");
    screen.getByText("1 Glas");
    screen.getByText("W");
    fireEvent.press(screen.getByText("Wenig KH"));
    expect(screen.props.onMacroModeChange).toHaveBeenCalledWith("low_carb");
    fireEvent.press(screen.getByLabelText("Gewicht bearbeiten"));
    expect(screen.props.onEditProfileField).toHaveBeenCalledWith("weight");
  });

  it("uses the plural for two cups", () => {
    setCurrentLanguage("de");
    targets({ waterCups: 2 }).getByText("2 Gläser");
  });

  it("sends the stored sex when its German label is pressed", () => {
    setCurrentLanguage("de");
    const onChange = jest.fn();
    const screen = renderWithTheme(
      <FuelProfileEditor
        state={{ field: "gender", value: "", inches: "", error: null }}
        heightUnit="cm"
        weightUnit="kg"
        onChange={onChange}
        onSave={jest.fn()}
        onCancel={jest.fn()}
      />,
    );
    fireEvent.press(screen.getByText("Weiblich"));
    expect(onChange).toHaveBeenCalledWith("female");
  });

  it("changes an open log when the language changes", () => {
    const screen = renderWithTheme(
      <>
        <FuelLogHeaderPresenter
          dayLabel="x"
          onSelectDay={jest.fn()}
          week={[
            {
              iso: "2026-10-23",
              dayName: "Fri",
              dayNum: "23",
              state: "empty",
              selected: true,
            },
          ]}
        />
        <FuelLogSummaryPresenter
          eatenKcal={1840}
          targetKcal={2100}
          eatenProteinG={1}
          eatenCarbsG={1}
          eatenFatG={1}
          macros={[
            { label: "Carbs", eatenG: 210, targetG: 240, color: "#22D3EE" },
          ]}
          noTarget={false}
          onOpenTargets={jest.fn()}
        />
        <MealLogPresenter
          slots={[
            {
              key: "m1",
              slot: "lunch",
              label: "Lunch",
              kcal: 1230,
              rows: [{ id: "e1", name: "Skyr", sub: "150 g", kcal: 1230 }],
            },
          ]}
          onAddToMeal={jest.fn()}
        />
        <WaterTrackerPresenter cups={5} goal={8} onSetCups={jest.fn()} />
      </>,
    );
    screen.getByText("Carbs");
    screen.getByLabelText("Skyr, 150 g, 1,230 kcal");

    act(() => setCurrentLanguage("de"));

    screen.getByText("KH");
    expect(screen.getAllByText("Übrig").length).toBeGreaterThan(0);
    screen.getByLabelText("Fri 23, nichts erfasst");
    screen.getByLabelText("Skyr, 150 g, 1.230 kcal");
    screen.getByLabelText("1.840 von 2.100 kcal gegessen. 260 übrig.");
    screen.getByText("1,25");
    screen.getByLabelText("Wasser auf 0,25 Liter setzen");
  });
});
