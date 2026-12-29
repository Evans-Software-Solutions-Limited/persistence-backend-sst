import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { SUBSCRIPTION_CATALOG } from "@persistence/subscription-catalog";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MemoryRouter } from "react-router";
import { WaitlistForm } from "@/marketing/LeadForms";
import { Phone } from "@/marketing/phone/Phone";
import { renderPage } from "@/test-utils";
import Home from "../Home";
import Pricing from "../Pricing";
import Terms from "../Terms";

/** PER-246: the public site in German. */

const PRICES = [
  { tierName: "free", priceMonthly: 0, priceYearly: null },
  { tierName: "premium", priceMonthly: 16.99, priceYearly: 139.99 },
  { tierName: "coach", priceMonthly: 59.99, priceYearly: 499.99 },
];

beforeAll(() => loadLanguage("de"));
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ data: PRICES }) }),
  );
});
afterEach(() => {
  act(() => setCurrentLanguage("en"));
  vi.unstubAllGlobals();
});

const priceOf = (tier: string) =>
  screen
    .getByTestId(`pricing-tier-${tier}`)
    .querySelector(".catalog-price:not(.compact)")?.textContent;

describe("the site in German", () => {
  it("charges the same amounts, written the German way", async () => {
    renderPage(<Pricing />);
    const premium = screen.getByTestId("pricing-tier-premium");
    await within(premium).findByText("139.99");
    expect(priceOf("premium")).toBe("£139.99/yr");

    act(() => setCurrentLanguage("de"));
    expect(priceOf("premium")).toBe("139,99\u00a0£/Jahr");
    expect(priceOf("free")).toBe("0\u00a0£");
    expect(within(premium).getByText(/31 % sparen/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Monatlich" }));
    expect(priceOf("premium")).toBe("16,99\u00a0£/Monat");
  });

  it("keeps every plan's name and client limit", () => {
    setCurrentLanguage("de");
    renderPage(<Pricing />);
    for (const [tab, audience] of [
      ["Für dich", "consumer"],
      ["Coaches", "coach"],
      ["Organisationen", "org"],
    ] as const) {
      fireEvent.click(screen.getByRole("tab", { name: tab }));
      const tiers = SUBSCRIPTION_CATALOG.filter((t) => t.audience === audience);
      expect(tiers.length).toBeGreaterThan(0);
      for (const tier of tiers) {
        const card = within(screen.getByTestId(`pricing-tier-${tier.id}`));
        expect(card.getByText(tier.name)).toBeTruthy();
        if (typeof tier.clients === "number")
          expect(card.getByText(`Bis zu ${tier.clients}`)).toBeTruthy();
      }
    }
  });

  it("changes the page title and keeps the address search engines are given", () => {
    renderPage(<Home />);
    const canonical = () =>
      document.head
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href");
    const english = document.title;
    const address = canonical();
    expect(english).toContain("Workout & Nutrition Tracking App (UK)");
    act(() => setCurrentLanguage("de"));
    expect(document.title).not.toBe(english);
    expect(document.title).toContain("Training & Ernährung");
    expect(canonical()).toBe(address);
  });

  it("writes the home page in German, prices included", async () => {
    setCurrentLanguage("de");
    renderPage(<Home />);
    expect(
      screen.getByRole("heading", {
        name: "Trainier smarter. Wisse, was du auflegen musst.",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        name: "Bleib dran. Sei morgen wieder dabei.",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sprich mit uns" })).toBeTruthy();
    expect(await screen.findByText("16,99 £", { selector: "b" })).toBeTruthy();
    expect(screen.getByText("380.000+")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(
      /marketing:|Train smarter\.|Get consistent\.|a month|Talk to us|Coach plans/,
    );
  });

  it("changes the phone pictures and what a screen reader hears", async () => {
    setCurrentLanguage("de");
    const { container } = render(
      <>
        <Phone screen="home" />
        <Phone screen="fuel" />
      </>,
    );
    await screen.findByText(/Guten Morgen,/);
    expect(container.textContent).toContain("Griechischer Joghurt");
    // Numbers are written the German way.
    expect(container.textContent).toContain("6.210");
    expect(container.textContent).not.toMatch(/Morning|Breakfast|6,210/);
    expect(
      screen.getByRole("img", { name: /Das Ernährungstagebuch/ }),
    ).toBeTruthy();
  });

  it("explains a refused form", async () => {
    setCurrentLanguage("de");
    const { container } = render(
      <MemoryRouter>
        <WaitlistForm source="home" />
      </MemoryRouter>,
    );
    fireEvent.submit(container.querySelector("form")!);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Gib eine gültige E-Mail-Adresse ein.",
    );
    // The box and the button are in German too.
    expect(container.textContent).toContain(
      "Schickt mir Produktneuigkeiten, Tipps und Angebote per E-Mail.",
    );
    expect(screen.getByRole("button").textContent).toBe("Updates per E-Mail");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("leaves the legal pages in English", () => {
    setCurrentLanguage("de");
    renderPage(<Terms />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(
      /Terms/,
    );
  });
});
