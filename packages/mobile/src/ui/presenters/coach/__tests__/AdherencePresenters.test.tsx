import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import type { Last7Days } from "@/domain/models/adherence";
import {
  AdherenceFigures,
  CalorieDaysPresenter,
  ThisWeekBandPresenter,
} from "../AdherencePresenters";
import { ClientRow } from "../ClientRow";
import { FIXED_NOW, makeTrainerClients } from "./trainerClients.fixture";

/** PER-127: per-area adherence on iPhone (C8c, C10m, C3.2b). */

const WEEK: Last7Days = {
  training: {
    from: "2026-11-24",
    to: "2026-11-30",
    target: 4,
    done: 3,
    label: "3 of 4 in the last 7 days",
    state: "behind",
  },
  calories: {
    from: "2026-11-23",
    to: "2026-11-29",
    daysOnTarget: 5,
    daysCounted: 6,
    daysNotLogged: 1,
    perDay: [],
  },
};

describe("AdherenceFigures (C8c)", () => {
  it("one line per tracked area, with the canvas label", () => {
    const { getByLabelText, getByText } = renderWithTheme(
      <AdherenceFigures
        byArea={{
          training: WEEK.training!,
          calories: { daysOnTarget: 6, daysCounted: 7, daysNotLogged: 0 },
        }}
      />,
    );
    expect(
      getByLabelText("Adherence: Training 3/4, Calories 6/7"),
    ).toBeTruthy();
    expect(getByText("3/4")).toBeTruthy();
    expect(getByText("6/7")).toBeTruthy();
  });

  it("Not tracked, and nothing without data", () => {
    const { getByText, rerender, queryByText } = renderWithTheme(
      <AdherenceFigures byArea={{}} />,
    );
    expect(getByText("Not tracked")).toBeTruthy();
    rerender(<AdherenceFigures byArea={null} testID="none" />);
    expect(queryByText("Not tracked")).toBeNull();
  });
});

describe("ClientRow with per-area adherence", () => {
  const priya = makeTrainerClients().find((c) => c.id === "c-priya")!;

  it("shows the areas in place of the flags and the blended % bar", () => {
    const { getByTestId, getByText, queryByText } = renderWithTheme(
      <ClientRow
        client={{
          ...priya,
          adherenceByArea: {
            training: WEEK.training!,
          },
        }}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
      />,
    );
    expect(getByTestId("row-adherence")).toBeTruthy();
    expect(getByText("3/4")).toBeTruthy();
    expect(queryByText("NEW PR")).toBeNull();
    expect(queryByText("100% · Stellar")).toBeNull();
  });

  it("a pending client (null) shows no figures and keeps its flag pills", () => {
    const { queryByTestId, getByText } = renderWithTheme(
      <ClientRow
        client={{ ...priya, status: "pending", adherenceByArea: null }}
        onPress={jest.fn()}
        now={FIXED_NOW}
        testID="row"
      />,
    );
    expect(queryByTestId("row-adherence")).toBeNull();
    // #595 review: the server still sends flags for a pending client.
    expect(getByText("NEW PR")).toBeTruthy();
  });
});

describe("ThisWeekBandPresenter (C10m)", () => {
  it("tracked areas with figures and words", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <ThisWeekBandPresenter last7Days={WEEK} offlineLine={null} />,
    );
    expect(getByText("This week")).toBeTruthy();
    expect(getByTestId("this-week-training")).toBeTruthy();
    expect(getByText("3 of 4 in the last 7 days")).toBeTruthy();
    expect(getByText("Behind")).toBeTruthy();
    expect(getByText("5/6")).toBeTruthy();
    expect(getByText("Days within target · 1 not logged")).toBeTruthy();
  });

  it("met, no target, and only calories", () => {
    const { getByText, rerender, queryByTestId } = renderWithTheme(
      <ThisWeekBandPresenter
        last7Days={{
          training: { ...WEEK.training!, done: 4, state: "met" },
          calories: null,
        }}
        offlineLine={null}
      />,
    );
    expect(getByText("On track")).toBeTruthy();
    expect(queryByTestId("this-week-calories")).toBeNull();
    rerender(
      <ThisWeekBandPresenter
        last7Days={{
          training: {
            ...WEEK.training!,
            target: null,
            done: 2,
            label: "2 in the last 7 days",
            state: "noTarget",
          },
          calories: null,
        }}
        offlineLine={null}
      />,
    );
    expect(getByText("No target")).toBeTruthy();
    rerender(
      <ThisWeekBandPresenter
        last7Days={{ training: null, calories: WEEK.calories }}
        offlineLine={null}
      />,
    );
    expect(queryByTestId("this-week-training")).toBeNull();
    expect(queryByTestId("this-week-calories")).toBeTruthy();
  });

  it("nothing tracked links to Settings", () => {
    const onOpenSettings = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <ThisWeekBandPresenter
        last7Days={{ training: null, calories: null }}
        offlineLine={null}
        onOpenSettings={onOpenSettings}
      />,
    );
    expect(
      getByText("Not tracked. Choose what to track in Settings."),
    ).toBeTruthy();
    fireEvent.press(getByTestId("this-week-settings"));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it("offline as-of, and an older server without the field", () => {
    const { getByText, rerender } = renderWithTheme(
      <ThisWeekBandPresenter
        last7Days={WEEK}
        offlineLine="Offline · as of 09:14"
      />,
    );
    expect(getByText("Offline · as of 09:14")).toBeTruthy();
    rerender(
      <ThisWeekBandPresenter last7Days={undefined} offlineLine={null} />,
    );
    expect(getByText("Nothing to show yet.")).toBeTruthy();
  });
});

describe("CalorieDaysPresenter (C3.2b)", () => {
  it("the heading and one row per day", () => {
    const { getByText, getByTestId } = renderWithTheme(
      <CalorieDaysPresenter
        calories={{
          daysOnTarget: 1,
          daysCounted: 2,
          perDay: [
            { date: "2026-11-23", kcal: 2480, targetKcal: 2500, result: "on" },
            {
              date: "2026-11-24",
              kcal: null,
              targetKcal: 2500,
              result: "notLogged",
            },
          ],
        }}
      />,
    );
    expect(getByText("7 days · 1 on target")).toBeTruthy();
    expect(getByTestId("client-nutrition-day-2026-11-23")).toBeTruthy();
    expect(getByText("2,480")).toBeTruthy();
    expect(getByText("-20")).toBeTruthy();
    expect(getByText("Not logged")).toBeTruthy();
  });

  it("no days in the payload", () => {
    const { getByText } = renderWithTheme(
      <CalorieDaysPresenter calories={{ daysOnTarget: 0, daysCounted: 0 }} />,
    );
    expect(getByText("7 days")).toBeTruthy();
  });
});
