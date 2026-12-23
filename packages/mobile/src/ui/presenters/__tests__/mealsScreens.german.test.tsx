import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { mealEyebrow } from "../MealDetailPresenter";
import { MealsTabPresenter } from "../fuel/MealsTabPresenter";
import { YourMealsSheetPresenter } from "../fuel/YourMealsSheetPresenter";

const yours = (name: string, onRename: jest.Mock) => (
  <YourMealsSheetPresenter
    visible
    onClose={jest.fn()}
    meals={[{ id: "b", name, sub: "", removable: false }]}
    editable
    full={false}
    onRename={onRename}
    onReorder={jest.fn()}
    onAdd={jest.fn()}
    onRemove={jest.fn()}
  />
);

describe("meals screens in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("counts foods in the eyebrow", () => {
    setCurrentLanguage("de");
    expect(mealEyebrow(null)).toBe("Eigene Mahlzeit");
    expect(mealEyebrow(1)).toBe("Eigene Mahlzeit · 1 Lebensmittel");
    expect(mealEyebrow(2)).toBe("Eigene Mahlzeit · 2 Lebensmittel");
  });

  it("changes an open list, memo-free rows included", () => {
    const r = renderWithTheme(
      <MealsTabPresenter
        query=""
        onQuery={jest.fn()}
        library="saved"
        onLibrary={jest.fn()}
        rows={[
          {
            key: "m:1",
            name: "Bowl",
            sub: "",
            photoUrl: null,
            kcal: 1200,
            carbsG: 40,
            fatG: 10,
            proteinG: 30,
            canOpen: true,
          },
        ]}
        onOpen={jest.fn()}
        onLog={jest.fn()}
        loggingKey={null}
      />,
    );
    expect(r.getByText("40g C")).toBeTruthy();
    expect(r.getByText("1,200")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(r.getByText("40 g KH")).toBeTruthy();
    expect(r.getByText("1.200")).toBeTruthy();
    expect(r.getByLabelText("Bowl erfassen")).toBeTruthy();
    expect(r.getByText("Eigene Mahlzeiten")).toBeTruthy();
  });

  it("saves nothing when a translated default is left as it opened", async () => {
    setCurrentLanguage("de");
    const onRename = jest.fn();
    const r = renderWithTheme(yours("Frühstück", onRename));
    fireEvent.press(r.getByTestId("your-meal-rename-b"));
    // The language changes while the field is open.
    act(() => setCurrentLanguage("en"));
    r.rerender(yours("Breakfast", onRename));
    await act(async () => {
      fireEvent(r.getByTestId("your-meal-rename-input-b"), "submitEditing");
    });
    expect(onRename).not.toHaveBeenCalled();
    expect(r.queryByTestId("your-meal-rename-input-b")).toBeNull();
  });
});
