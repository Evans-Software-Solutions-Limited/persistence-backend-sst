import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";

import { EnergyTile } from "@/ui/components/home/EnergyTile";
import { RecentActivitySection } from "@/ui/components/home/RecentActivitySection";
import { WorkoutsThisMonthTile } from "@/ui/components/home/WorkoutsThisMonthTile";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

describe("Home tiles in German", () => {
  afterEach(() => {
    act(() => setCurrentLanguage("en"));
    jest.useRealTimers();
  });

  it("changes mounted tiles, numbers included", () => {
    const screen = renderWithTheme(
      <>
        <EnergyTile activeEnergy={1240} basalEnergy={800} standTime={9} />
        <WorkoutsThisMonthTile current={5} lastMonth={3} />
      </>,
    );
    expect(screen.getByText("Energy")).toBeTruthy();
    expect(screen.getByText("+2 vs last month")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(screen.getByText("Energie")).toBeTruthy();
    expect(screen.getByText("1.240 kcal")).toBeTruthy();
    expect(screen.getByText("9 Std.")).toBeTruthy();
    expect(screen.getByText("+2 zum Vormonat")).toBeTruthy();
  });

  it("counts hours and names only the default session in German", () => {
    jest.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
    setCurrentLanguage("de");
    const screen = renderWithTheme(
      <RecentActivitySection
        activities={[
          {
            workout_session_id: "a",
            workout_name: "Quick Workout",
            completed_at: "2026-12-23T11:00:00Z",
          },
          {
            workout_session_id: "b",
            workout_name: "Quick Workout A",
            completed_at: "2026-12-23T10:00:00Z",
          },
        ]}
      />,
    );
    expect(screen.getByText("Schnelles Workout")).toBeTruthy();
    expect(screen.getByText("Quick Workout A")).toBeTruthy();
    expect(screen.getByText("vor 1 Stunde")).toBeTruthy();
    expect(screen.getByText("vor 2 Stunden")).toBeTruthy();
  });
});
