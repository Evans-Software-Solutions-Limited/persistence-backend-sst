import { act } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { MealprintLoggedPresenter } from "../MealprintDoneScreens";
import { MealprintEntryCard } from "../MealprintEntryCard";
import { MealprintIdeasPresenter } from "../MealprintIdeasPresenter";
import { MealprintStatePresenter } from "../MealprintStatePresenter";

const idea = {
  name: "Turkey chilli",
  reason: "Fits your day",
  kcal: 1250,
  proteinG: 40,
  carbsG: 60,
  fatG: 12,
};

const ideas = (count: number) => (
  <MealprintIdeasPresenter
    ideas={Array.from({ length: count }, () => idea)}
    left={{ kcal: 1893, proteinG: 146, carbsG: 255, fatG: 32 }}
    leftLabel="x"
    dietaryPatterns={["halal"]}
    serverPartialEnforcementOnly={false}
    onBack={jest.fn()}
    onPreferences={jest.fn()}
    onSelect={jest.fn()}
    onMore={jest.fn()}
    moreDisabled={false}
    notice={null}
  />
);

const logged = (skippedNames: string, skippedCount?: number) => (
  <MealprintLoggedPresenter
    loggedCount={1}
    skippedNames={skippedNames}
    skippedCount={skippedCount}
    rows={[]}
    eatenKcal={2334}
    targetKcal={2501}
    onClose={jest.fn()}
    onViewInLog={jest.fn()}
    onUndo={jest.fn()}
    undoing={false}
    undone={false}
  />
);

describe("Mealprint screens in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it.each([
    [1, "Mealprint · 1 Idee"],
    [2, "Mealprint · 2 Ideen"],
  ])("titles %i idea(s)", (count, title) => {
    setCurrentLanguage("de");
    const r = renderWithTheme(ideas(count));
    expect(r.getByText(title)).toBeTruthy();
    expect(r.getByText("1.893")).toBeTruthy();
    expect(r.getAllByText("40E")).toBeDefined();
  });

  it("changes an open screen, safety text included", () => {
    const r = renderWithTheme(ideas(1));
    expect(r.getByText(/^Mealprint filters known ingredients/)).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(
      r.getByText(/^Mealprint filtert bekannte Zutaten, aber prüfe/),
    ).toBeTruthy();
    expect(r.getByText(/^Eine Halal-Zertifizierung/)).toBeTruthy();
    expect(r.getByText("Etwas anderes zeigen")).toBeTruthy();
  });

  it("agrees the skipped sentence with how many meals were left", () => {
    setCurrentLanguage("de");
    expect(
      renderWithTheme(logged("Frühstück")).getByText(
        /Frühstück hatte schon Einträge und blieb/,
      ),
    ).toBeTruthy();
    expect(
      renderWithTheme(logged("Frühstück und Snack")).getByText(
        /hatten schon Einträge und blieben/,
      ),
    ).toBeTruthy();
    expect(
      renderWithTheme(logged("Mac und Cheese", 1)).getByText(/hatte schon/),
    ).toBeTruthy();
  });

  it("changes the state screens' getter copy while open", () => {
    const r = renderWithTheme(
      <MealprintStatePresenter
        state="offline"
        onBack={jest.fn()}
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
      />,
    );
    act(() => setCurrentLanguage("de"));
    expect(r.getByText("Du bist offline")).toBeTruthy();
    expect(r.getByText("Zum Tagebuch")).toBeTruthy();
  });

  it("writes the budget line with German grouping", () => {
    setCurrentLanguage("de");
    const r = renderWithTheme(
      <MealprintEntryCard
        state="unlocked"
        isToday
        remainingKcal={1160}
        remainingProteinG={84}
        onPress={jest.fn()}
        onUpgrade={jest.fn()}
        onRetry={jest.fn()}
      />,
    );
    expect(r.getByText(/noch 1\.160 kcal und 84 g Eiweiß übrig/)).toBeTruthy();
  });
});
