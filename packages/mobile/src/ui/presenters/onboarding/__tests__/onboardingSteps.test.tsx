import { setCurrentLanguage } from "@persistence/i18n";
import { ScrollView, Text } from "react-native";
import type { ReactElement } from "react";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { OnboardingHealthPresenter } from "../OnboardingHealthPresenter";
import {
  OnboardingLanguagePresenter,
  type OnboardingLanguagePresenterProps,
} from "../OnboardingLanguagePresenter";

const language = (over: Partial<OnboardingLanguagePresenterProps> = {}) => (
  <OnboardingLanguagePresenter
    languages={["en", "de"]}
    language="en"
    onLanguageChange={jest.fn()}
    countries={["en-GB", "de-DE"]}
    country="en-GB"
    onCountryChange={jest.fn()}
    waiting={null}
    onContinue={jest.fn()}
    onSkip={jest.fn()}
    {...over}
  />
);
const health = (
  <OnboardingHealthPresenter
    step="Step 2 of 6"
    provider="Health Connect"
    onBack={jest.fn()}
    onConnect={jest.fn()}
    onNotNow={jest.fn()}
  />
);
afterEach(() => setCurrentLanguage("en"));

it("asks both questions when there is a choice of each", () => {
  const view = renderWithTheme(language());
  expect(view.getByText("Language and country")).toBeTruthy();
  expect(view.getByText("Language")).toBeTruthy();
  expect(view.getByText("Where do you live?")).toBeTruthy();
  // The barcode scanner isn't limited by country, and must not seem to be.
  expect(view.getByText(/scan barcodes from any country/)).toBeTruthy();
});

it("asks only for a language when there is one country", () => {
  const view = renderWithTheme(language({ countries: ["en-GB"] }));
  expect(view.getAllByText("Language")).toHaveLength(1);
  expect(view.queryByText("Where do you live?")).toBeNull();
  expect(view.queryByText("United Kingdom")).toBeNull();
});

it("asks only for a country when there is one language", () => {
  const view = renderWithTheme(
    language({ languages: ["en"], waiting: "notSaved" }),
  );
  expect(view.getAllByText("Where do you live?")).toHaveLength(1);
  expect(view.queryByText("English")).toBeNull();
  expect(view.getByText(/couldn't save this yet/)).toBeTruthy();
});

it("speaks German", () => {
  setCurrentLanguage("de");
  const first = renderWithTheme(language());
  expect(first.getByText("Sprache und Land")).toBeTruthy();
  expect(first.getByText("Wo wohnst du?")).toBeTruthy();
  first.unmount();
  const view = renderWithTheme(health);
  expect(view.getByText("Gesundheitsdaten verbinden")).toBeTruthy();
  expect(view.getByText("Verbinden")).toBeTruthy();
  expect(view.getByText("Nicht jetzt")).toBeTruthy();
});

/** At the largest text sizes the text wraps and scrolls instead of being cut. */
it.each([
  ["language", language()],
  ["health", health],
] as [string, ReactElement][])(
  "never cuts or caps the text on the %s page",
  (_, page) => {
    const view = renderWithTheme(page);
    const inScroll = view.UNSAFE_getByType(ScrollView).findAllByType(Text);
    expect(inScroll.length).toBeGreaterThan(2);
    for (const text of inScroll) {
      expect(text.props.numberOfLines).toBeUndefined();
      expect(text.props.allowFontScaling).not.toBe(false);
      expect(text.props.maxFontSizeMultiplier).toBeUndefined();
    }
  },
);
