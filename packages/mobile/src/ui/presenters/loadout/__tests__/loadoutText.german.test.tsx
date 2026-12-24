import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import type { LoadoutPreviewRow } from "@/domain/models/loadout";
import type { WorkoutVariationSummary } from "@/domain/models/loadout";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { LoadoutAdaptingStep } from "../LoadoutAdaptingStep";
import { LoadoutCollectStep } from "../LoadoutCollectStep";
import { formatTarget } from "../LoadoutReviewStep";
import { LoadoutSavedStep } from "../LoadoutSavedStep";
import { formatMonthlyPrice } from "../LoadoutUpsellSheet";
import { summariseKit } from "../SavedGymsPresenter";
import { SavedSetupsSection } from "../SavedSetupsSection";

const target = (over: Partial<LoadoutPreviewRow>) =>
  formatTarget({
    targetSets: 3,
    targetRepsMin: 8,
    targetRepsMax: 10,
    targetDurationSeconds: null,
    ...over,
  } as LoadoutPreviewRow);

afterEach(() => act(() => setCurrentLanguage("en")));

describe("Loadout pages in German", () => {
  it("moves the workout and the gym to where German has them, still in bold", () => {
    const view = renderWithTheme(
      <LoadoutAdaptingStep
        workoutName="Push Day"
        gymLabel="Hotel"
        error={null}
        onBack={jest.fn()}
        onRetry={jest.fn()}
        onPickManually={jest.fn()}
        onUpgrade={jest.fn()}
      />,
    );
    expect(view.getByText("Re-mapping Push Day to Hotel…")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText("Push Day wird angepasst an: Hotel …")).toBeTruthy();
    // On its own too: it is its own styled piece.
    expect(view.getByText("Push Day")).toBeTruthy();
  });

  it("puts the workout's name inside the first page's sentence", () => {
    const view = renderWithTheme(
      <LoadoutCollectStep
        workoutName="Push Day"
        scanAvailable={false}
        savedGyms={[]}
        isLoadingGyms={false}
        onBack={jest.fn()}
        onScan={jest.fn()}
        onManual={jest.fn()}
        onUseGym={jest.fn()}
      />,
    );
    expect(
      view.getByText(
        "Tell Loadout what's available and it re-maps Push Day to fit — same targets, matched movements.",
      ),
    ).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText(/und Push Day wird passend gemacht/)).toBeTruthy();
  });

  it.each([
    [false, "Push Day · Hotel ist bei deinem Workout gespeichert."],
    [true, "Push Day · Hotel passt jetzt zu den aktuellen Geräten"],
  ])("says what was saved (replaced: %s)", (replaced, text) => {
    const view = renderWithTheme(
      <LoadoutSavedStep
        workoutName="Push Day"
        gymLabel="Hotel"
        replaced={replaced}
        onDone={jest.fn()}
      />,
    );
    act(() => setCurrentLanguage("de"));
    expect(view.getByText(new RegExp(text))).toBeTruthy();
  });

  it("uses the singular for one set", () => {
    setCurrentLanguage("de");
    expect(target({ targetSets: 1 })).toBe("1 Satz × 8–10 Wdh.");
    expect(target({})).toBe("3 Sätze × 8–10 Wdh.");
    expect(target({ targetDurationSeconds: 45 })).toBe("3 × 45 s");
  });

  it("writes the price with a comma", () => {
    expect(formatMonthlyPrice(12.99)).toBe("£12.99");
    expect(formatMonthlyPrice(30)).toBe("£30");
    setCurrentLanguage("de");
    expect(formatMonthlyPrice(12.99)).toBe("12,99 £");
    expect(formatMonthlyPrice(12.5)).toBe("12,50 £");
  });

  it("keeps the capital of every German noun in a gym's equipment", () => {
    const names = new Map([
      ["a", "Bench"],
      ["b", "Dumbbells"],
    ]);
    expect(summariseKit(["a", "b"], names)).toBe("Bench, dumbbells");
    setCurrentLanguage("de");
    expect(
      summariseKit(
        ["a", "b"],
        new Map([
          ["a", "Bank"],
          ["b", "Kurzhanteln"],
        ]),
      ),
    ).toBe("Bank, Kurzhanteln");
  });

  it("counts the swaps in a saved setup", () => {
    const setup = (id: string, swapCount: number) =>
      ({ id, name: id, swapCount }) as unknown as WorkoutVariationSummary;
    const view = renderWithTheme(
      <SavedSetupsSection
        variations={[setup("a", 0), setup("b", 1), setup("c", 4)]}
        onOpenVariation={jest.fn()}
      />,
    );
    act(() => setCurrentLanguage("de"));
    for (const text of [
      /nichts ersetzt/,
      /1 Übung ersetzt/,
      /4 Übungen ersetzt/,
      "VARIANTEN · 3",
    ])
      expect(view.getByText(text)).toBeTruthy();
  });
});
