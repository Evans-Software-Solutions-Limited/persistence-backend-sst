import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, expect, it } from "vitest";
import {
  BlueLightCardThanksPresenter,
  type BlcThanksState,
} from "../BlueLightCardThanksPresenter";

/** PER-246: the Blue Light Card thanks page is English, whatever the visitor reads. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  act(() => setCurrentLanguage("en"));
});

function pageIn(language: "en" | "de", state: BlcThanksState) {
  act(() => setCurrentLanguage(language));
  const { container } = render(
    <MemoryRouter>
      <BlueLightCardThanksPresenter
        state={state}
        slow
        planLine="Premium, annual, £111.99/yr"
        emailMasked="a***@example.test"
        openAppHref="https://example.test/open"
      />
    </MemoryRouter>,
  );
  return container.innerHTML;
}

it.each<BlcThanksState>(["pending", "complete", "unfinished", "unreachable"])(
  "shows the %s page in English to a German reader",
  (state) => {
    const english = pageIn("en", state);
    cleanup();
    expect(pageIn("de", state)).toBe(english);
  },
);

it("keeps both store badges in English", () => {
  pageIn("de", "complete");
  expect(screen.getByText("App Store").parentElement?.textContent).toBe(
    "Download on theApp Store",
  );
  expect(
    screen.getByRole("link", { name: "Get it on Google Play" }),
  ).toBeTruthy();
});
