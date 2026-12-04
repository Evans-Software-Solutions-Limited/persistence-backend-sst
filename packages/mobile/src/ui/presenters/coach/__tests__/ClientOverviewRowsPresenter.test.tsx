import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  ActPill,
  NotesRow,
  NutritionRow,
  SoFarSection,
} from "../ClientOverviewRowsPresenter";

/** PER-190: the C3b/C3c/C10n Overview pieces, beyond the page's own suite. */

describe("ActPill", () => {
  it("speaks its label by default", () => {
    const onPress = jest.fn();
    const r = renderWithTheme(
      <ActPill label="2 plans" onPress={onPress} testID="pill" />,
    );
    const pill = r.getByTestId("pill");
    expect(pill.props.accessibilityLabel).toBe("2 plans");
    fireEvent.press(pill);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("NutritionRow", () => {
  it("a day with no target draws no tick; an on-target 0 kcal day no bar", () => {
    const r = renderWithTheme(
      <NutritionRow
        calories={{
          daysOnTarget: 1,
          daysCounted: 2,
          perDay: [
            {
              date: "2026-10-20",
              kcal: 2000,
              targetKcal: null,
              result: "noTarget",
            },
            { date: "2026-10-21", kcal: 0, targetKcal: 0, result: "on" },
          ],
        }}
        clientFirst="Sam"
        onOpenNutrition={jest.fn()}
      />,
    );
    expect(r.queryByTestId("nutrition-bar-2026-10-20-none")).toBeNull();
    expect(r.queryByTestId("nutrition-bar-2026-10-21-on")).toBeNull();
    expect(r.getByTestId("section-nutrition-chart")).toBeTruthy();
  });
});

describe("SoFarSection", () => {
  it("loading, empty and rows", () => {
    const props = {
      clientFirst: "Lena",
      onOpenForm: jest.fn(),
      onOpenWorkout: jest.fn(),
    };
    const r = renderWithTheme(<SoFarSection {...props} items={null} />);
    expect(r.getByTestId("section-so-far-loading")).toBeTruthy();
    r.rerender(<SoFarSection {...props} items={[]} />);
    expect(r.getByText("Nothing from Lena yet.")).toBeTruthy();
    r.rerender(
      <SoFarSection
        {...props}
        items={[
          {
            key: "form-r1",
            kind: "form",
            title: "New client: goals and health",
            sub: "Done Tue",
            at: "2026-10-28T08:00:00Z",
          },
          {
            key: "workout-s1",
            kind: "workout",
            title: "Full body A",
            sub: "Tue · 48 min",
            at: "2026-10-28T18:00:00Z",
          },
        ]}
      />,
    );
    expect(r.getByText("So far")).toBeTruthy();
    fireEvent.press(r.getByTestId("so-far-form-r1"));
    fireEvent.press(r.getByTestId("so-far-workout-s1"));
    expect(props.onOpenForm).toHaveBeenCalledTimes(1);
    expect(props.onOpenWorkout).toHaveBeenCalledTimes(1);
  });
});

describe("NotesRow", () => {
  const note = (id: string, title = "") => ({
    id,
    noteType: "general",
    title,
    content: `Note ${id}`,
    createdAt: "2026-10-01T09:00:00Z",
  });

  it("an untitled latest note shows its text and speaks 'Edit note'", () => {
    const onEdit = jest.fn();
    const r = renderWithTheme(
      <NotesRow
        notes={[note("a"), note("b"), note("c")]}
        onAdd={jest.fn()}
        onEdit={onEdit}
      />,
    );
    const row = r.getByTestId("section-notes-a");
    expect(row.props.accessibilityLabel).toBe("Edit note");
    expect(r.getByText("Note a")).toBeTruthy();
    expect(r.getByText("2 older notes")).toBeTruthy();
    expect(r.queryByTestId("section-notes-b")).toBeNull();
    fireEvent.press(row);
    expect(onEdit).toHaveBeenCalledWith(note("a"));
  });

  it("'N older notes' lists every note, each opening to edit; and folds back", () => {
    const onEdit = jest.fn();
    const r = renderWithTheme(
      <NotesRow
        notes={[note("a"), note("b"), note("c")]}
        onAdd={jest.fn()}
        onEdit={onEdit}
      />,
    );
    const more = r.getByTestId("section-notes-more");
    expect(more.props.accessibilityState).toEqual({ expanded: false });
    fireEvent.press(more);
    expect(
      r.getByTestId("section-notes-more").props.accessibilityState,
    ).toEqual({ expanded: true });
    expect(r.getByText("Show latest only")).toBeTruthy();
    fireEvent.press(r.getByTestId("section-notes-c"));
    expect(onEdit).toHaveBeenLastCalledWith(note("c"));
    fireEvent.press(r.getByTestId("section-notes-b"));
    expect(onEdit).toHaveBeenLastCalledWith(note("b"));
    fireEvent.press(r.getByTestId("section-notes-more"));
    expect(r.queryByTestId("section-notes-c")).toBeNull();
    expect(r.getByText("2 older notes")).toBeTruthy();
  });

  it("a titled note names itself", () => {
    const r = renderWithTheme(
      <NotesRow
        notes={[note("a", "Knee")]}
        onAdd={jest.fn()}
        onEdit={jest.fn()}
      />,
    );
    expect(r.getByTestId("section-notes-a").props.accessibilityLabel).toBe(
      "Edit note, Knee",
    );
    expect(r.getByText("Knee")).toBeTruthy();
    expect(r.queryByTestId("section-notes-more")).toBeNull();
  });
});
