import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";

import {
  defaultHabitConfig,
  type HabitConfig,
} from "@/domain/models/habit-config";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { goalDateLabel } from "../PlanGoal";
import { PlanHabits, habitTargetLabel } from "../PlanHabits";

afterEach(() => act(() => setCurrentLanguage("en")));

const habit = (
  category: HabitConfig["category"],
  targetValue: number,
  daysPerWeek = 7,
): HabitConfig => ({
  ...defaultHabitConfig(category),
  enabled: true,
  targetValue,
  daysPerWeek,
});

describe("Train › Plan in German", () => {
  it("changes an open habits list, with plurals and a comma", () => {
    const s = renderWithTheme(
      <PlanHabits
        title="Targets"
        habits={[habit("water", 2.5, 1), habit("sleep", 8, 2)]}
        hits={() => 1}
      />,
    );
    expect(s.getByText("1 of 1 day this week")).toBeTruthy();
    expect(s.getByText("2.5 L / day")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(s.getByText("1 von 1 Tag diese Woche")).toBeTruthy();
    expect(s.getByText("1 von 2 Nächten diese Woche")).toBeTruthy();
    expect(s.getByText("2,5 L / Tag")).toBeTruthy();
    expect(habitTargetLabel(habit("gym", 4))).toBe("4× / Woche");
  });

  it("writes a goal date in either order", () => {
    const now = new Date(2026, 0, 1);
    expect(goalDateLabel("2026-09-30", now)).toBe("By 30 September");
    expect(goalDateLabel("2027-03-31", now)).toBe("By 31 March 2027");
    setCurrentLanguage("de");
    expect(goalDateLabel("2026-03-31", now)).toBe("Bis 31. März");
  });
});
