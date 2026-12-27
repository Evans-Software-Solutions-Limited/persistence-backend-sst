import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "@/test-utils";
import Home from "../Home";
import { playStore, trainTogether } from "@/marketing/config";

const PRICES = [
  { tierName: "premium", priceMonthly: 4.99, priceYearly: 39.99 },
  { tierName: "premium_plus", priceMonthly: 24.99, priceYearly: 199.99 },
  { tierName: "individual_trainer", priceMonthly: 18.99, priceYearly: null },
  { tierName: "coach", priceMonthly: 59.99, priceYearly: null },
];
const section = (id: string) => document.querySelector<HTMLElement>(`#${id}`)!;
const href = (name: string | RegExp) =>
  screen.getByRole("link", { name }).getAttribute("href");

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ data: PRICES }) }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("Home", () => {
  it("renders the hero and the sections in order", () => {
    renderPage(<Home />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Train smarter.Fuel better.Track everything.",
    );
    expect(screen.getByText("Get consistent. Use Persistence.")).toBeDefined();
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Train smarter. Know what to lift.",
      "Train together. One workout. Four logs.",
      "Fuel better. Hit your targets with food you like.",
      "Track everything. See the work adding up.",
      "Get consistent. Turn up again tomorrow.",
      "Every client, in one place.",
      "Use Persistence. Start free today.",
    ]);
  });

  it("has every section the header and footer link to", () => {
    renderPage(<Home />);
    const anchors = [...document.querySelectorAll('a[href^="#"]')].map((a) =>
      a.getAttribute("href")!.slice(1),
    );
    for (const id of ["train", "together", "loadout", "mealprint", "coach"])
      expect(anchors).toContain(id);
    for (const id of [...anchors, "download"])
      expect(section(id), id).not.toBeNull();
    expect(document.body.innerHTML).not.toMatch(/href="#x"/);
  });

  it("asks people to build consistency in words, with no habit grid", () => {
    renderPage(<Home />);
    const consistent = section("consistent");
    expect(consistent.querySelectorAll("dt")).toHaveLength(3);
    expect(within(consistent).queryByRole("img")).toBeNull();
    expect(consistent.textContent).not.toMatch(/\bMon\b|\bTue\b/);
  });

  it("has no Pause button, and no Nearby claim while its switch is off", () => {
    expect(trainTogether.nearby).toBe(false);
    renderPage(<Home />);
    expect(screen.queryByRole("button", { name: /pause|play/i })).toBeNull();
    expect(section("together").textContent).not.toMatch(
      /nearby|no internet|without a signal/i,
    );
    expect(section("together").querySelectorAll("dt")).toHaveLength(2);
  });

  it("shows the live prices, with names and client limits from the catalogue", async () => {
    renderPage(<Home />);
    const download = section("download");
    expect(await within(download).findByText("£4.99")).toBeDefined();
    const plans = [...download.querySelectorAll(".hm-price > div")].map(
      (plan) => plan.textContent,
    );
    expect(plans).toEqual([
      "Free£0Food logging, tracking and three saved workouts",
      "Premium£4.99 a monthUnlimited workouts and Train Together",
      "Premium+£24.99 a monthAdds photo logging, Mealprint and Loadout",
      "Coach plansfrom £18.99 a monthFor coaches with up to 30 clients",
    ]);
  });

  it("says a price is unavailable rather than inventing one", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    renderPage(<Home />);
    expect(
      (await screen.findAllByText("Unavailable", {}, { timeout: 3000 })).length,
    ).toBe(3);
  });

  it("links the plans, pricing and coach enquiry", () => {
    renderPage(<Home />);
    expect(href("See plans →")).toBe("/pricing");
    expect(href("Compare plans →")).toBe("/pricing");
    // Pricing picks its tab from `?for=`; a hash leaves it on Individuals.
    expect(href("See coach plans →")).toBe("/pricing?for=coaches");
    expect(href("See Train Together")).toBe("#together");

    const talk = screen.getByRole("button", { name: "Talk to us" });
    const enquiry = document.getElementById("coach-enquiry")!;
    expect(enquiry.hidden).toBe(true);
    fireEvent.click(talk);
    expect(enquiry.hidden).toBe(false);
    expect(talk.getAttribute("aria-expanded")).toBe("true");
    expect(within(enquiry).getByText("Register your interest")).toBeDefined();
  });

  it("does not advertise Loadout as unavailable, or use the old feature names", () => {
    renderPage(<Home />);
    expect(section("loadout").textContent).toContain("Premium+");
    expect(section("train").textContent).not.toMatch(
      /coming soon|not yet|waitlist/i,
    );
    expect(document.body.textContent).not.toMatch(/\banygym\b|\banymeal\b/i);
  });

  it("does not promote the retired founding offer", () => {
    const { container } = renderPage(<Home />);
    expect(
      screen.queryAllByRole("link", { name: /founding offer/i }),
    ).toHaveLength(0);
    expect(container.textContent).not.toMatch(/92%|early access/i);
  });

  it("renders the App Store CTA as a live link now the store is live", () => {
    renderPage(<Home />);
    // Store went live 15 Aug 2026 (appStore.available flipped in config): the
    // hero CTA is now a real <a> to the storefront-agnostic App Store url, not
    // the old non-linking "Coming to the App Store" placeholder.
    expect(screen.queryByText("Coming to the App Store")).toBeNull();
    const cta = screen.getByText("Get it on the App Store").closest("a");
    expect(cta).not.toBeNull();
    expect(cta?.getAttribute("href")).toBe(
      "https://apps.apple.com/app/apple-store/id6755091280",
    );
  });

  it("renders the production Google Play listing as a live link", () => {
    renderPage(<Home />);
    expect(screen.queryByText("Coming to Google Play")).toBeNull();
    const links = screen.getAllByRole("link", {
      name: "Get it on Google Play",
    });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]?.getAttribute("href")).toContain(
      "id=com.bradleyevans96.persistence",
    );
    expect(links[0]?.querySelector("img")).toBeNull();
    expect(links[0]?.querySelector("svg")).not.toBeNull();
  });

  it("describes every picture of the app, and hides its insides", () => {
    renderPage(<Home />);
    const pictures = document.querySelectorAll(".dev[data-screen]");
    expect(pictures.length).toBeGreaterThan(8);
    for (const picture of pictures) {
      expect(picture.getAttribute("role")).toBe("img");
      expect(picture.getAttribute("aria-label")).toMatch(/ .{20,}\.$/);
      expect(picture.getAttribute("aria-label")).not.toMatch(/marketing:/);
      expect(
        picture.querySelector(":scope > [aria-hidden='true']"),
      ).not.toBeNull();
      // Nothing in a picture can be tabbed to.
      expect(picture.querySelector("a, button, input")).toBeNull();
    }
  });

  it("ships the Android notify list only while Play isn't live, and the coach enquiry", () => {
    // Derived from the flag, so Android launch day doesn't read as "Home broke".
    const expectedForms = playStore.available ? 1 : 2;
    const { container } = renderPage(<Home />);
    expect(container.querySelectorAll("form.lead-form")).toHaveLength(
      expectedForms,
    );
    // Every form carries a required marketing-consent checkbox (UK-GDPR).
    expect(
      container.querySelectorAll('.lead-consent input[type="checkbox"]'),
    ).toHaveLength(expectedForms);
  });
});
