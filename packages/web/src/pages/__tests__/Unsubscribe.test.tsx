import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "@/test-utils";
import App from "@/App";
import { initMetaPixel, trackPageView } from "@/lib/metaPixel";
import { initTradedoubler } from "@/lib/tradedoubler";
import { setConsent } from "@/lib/consent";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import Unsubscribe from "../Unsubscribe";

vi.mock("@/lib/metaPixel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/metaPixel")>()),
  initMetaPixel: vi.fn(),
  trackPageView: vi.fn(),
}));
vi.mock("@/lib/tradedoubler", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tradedoubler")>()),
  initTradedoubler: vi.fn(),
}));

/** PER-266, canvas frames 6a–6c: the link in a marketing email. */
const TOKEN = "ab".repeat(32);
const ROUTE = `/unsubscribe?token=${TOKEN}`;

/** What the page asked the API for: ["unsubscribe" | "resubscribe", token]. */
let asked: [string, unknown][];
let answers: (() => Promise<Response>)[];
const says = (status: number, body: unknown) => () =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
const OFF = says(200, { ok: true, status: "off" });
const ON = says(200, { ok: true, status: "on" });

beforeEach(() => {
  asked = [];
  answers = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: RequestInit) => {
      asked.push([
        String(url).split("/").pop()!,
        JSON.parse(init.body as string).token,
      ]);
      expect(init.method).toBe("POST");
      return (answers.shift() ?? OFF)();
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.clear();
  setCurrentLanguage("en");
  document.head.querySelector('meta[name="robots"]')?.remove();
});

describe("Unsubscribe", () => {
  it("unsubscribes as soon as the link is opened, with no sign-in (6a)", async () => {
    renderPage(<Unsubscribe />, { route: ROUTE });
    const heading = await screen.findByRole("heading", {
      level: 1,
      name: "You’re unsubscribed",
    });
    expect(asked).toEqual([["unsubscribe", TOKEN]]);
    expect(
      screen.getByText(
        "We won’t send you product updates, tips or offers. You’ll still get emails about your account and purchases.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Changed your mind\?/)).toBeTruthy();
    expect(screen.getByText("Evans Software Solutions Limited")).toBeTruthy();
    // A screen reader is told what happened.
    await waitFor(() => expect(document.activeElement).toBe(heading));
    // Kept out of search results: the address carries a token.
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content"),
    ).toMatch(/noindex/);
  });

  it("Resubscribe puts them back (6b), and Unsubscribe takes them off again", async () => {
    answers = [OFF, ON, OFF];
    renderPage(<Unsubscribe />, { route: ROUTE });
    fireEvent.click(await screen.findByRole("button", { name: "Resubscribe" }));
    expect(
      await screen.findByRole("heading", { name: "You’re back on the list" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "We’ll email you product updates, tips and offers. You can unsubscribe at any time.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
    expect(
      await screen.findByRole("heading", { name: "You’re unsubscribed" }),
    ).toBeTruthy();
    expect(asked).toEqual([
      ["unsubscribe", TOKEN],
      ["resubscribe", TOKEN],
      ["unsubscribe", TOKEN],
    ]);
  });

  it.each([
    [
      "the API doesn't know the token",
      says(404, { ok: false, error: "invalid_link" }),
    ],
    ["the API is down", says(503, { ok: false, error: "unavailable" })],
    ["the answer isn't readable", says(200, "<html>")],
    ["the network fails", () => Promise.reject(new Error("offline"))],
  ])("says the link didn't work when %s (6c)", async (_name, answer) => {
    answers = [answer];
    renderPage(<Unsubscribe />, { route: ROUTE });
    expect(
      await screen.findByRole("heading", { name: "That link didn’t work" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "You haven’t been unsubscribed yet. Turn off Email updates in the app under Privacy Settings, or email us and we’ll do it for you.",
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Email us to unsubscribe" })
        .getAttribute("href"),
    ).toBe("mailto:admin@evans-software-solutions.com?subject=Unsubscribe");
    // Never claims an unsubscribe that didn't happen.
    expect(screen.queryByText("You’re unsubscribed")).toBeNull();
  });

  it.each([
    ["no token", "/unsubscribe"],
    ["a token of the wrong shape", "/unsubscribe?token=abc"],
  ])("with %s, says so without asking the API", async (_name, route) => {
    renderPage(<Unsubscribe />, { route });
    expect(
      await screen.findByRole("heading", { name: "That link didn’t work" }),
    ).toBeTruthy();
    expect(asked).toEqual([]);
  });

  it("a failed Resubscribe says to try again, and never says they weren't unsubscribed", async () => {
    answers = [OFF, says(503, { ok: false, error: "unavailable" }), ON];
    renderPage(<Unsubscribe />, { route: ROUTE });
    fireEvent.click(await screen.findByRole("button", { name: "Resubscribe" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /went wrong/i,
    );
    // Still true: they are unsubscribed.
    expect(
      screen.getByRole("heading", { name: "You’re unsubscribed" }),
    ).toBeTruthy();
    expect(screen.queryByText("You’re back on the list")).toBeNull();
    expect(screen.queryByText(/haven’t been unsubscribed/)).toBeNull();
    // Trying again works, and the line goes.
    fireEvent.click(screen.getByRole("button", { name: "Resubscribe" }));
    expect(
      await screen.findByRole("heading", { name: "You’re back on the list" }),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a failed Unsubscribe from the back-on-the-list page says to try again", async () => {
    answers = [OFF, ON, () => Promise.reject(new Error("offline"))];
    renderPage(<Unsubscribe />, { route: ROUTE });
    fireEvent.click(await screen.findByRole("button", { name: "Resubscribe" }));
    fireEvent.click(await screen.findByRole("button", { name: "Unsubscribe" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "You’re back on the list" }),
    ).toBeTruthy();
    expect(screen.queryByText("You’re unsubscribed")).toBeNull();
  });

  it("names the tab for what happened", async () => {
    answers = [OFF, ON];
    renderPage(<Unsubscribe />, { route: ROUTE });
    await screen.findByRole("heading", { name: "You’re unsubscribed" });
    expect(document.title).toBe("You’re unsubscribed");
    fireEvent.click(screen.getByRole("button", { name: "Resubscribe" }));
    await screen.findByRole("heading", { name: "You’re back on the list" });
    await waitFor(() => expect(document.title).toBe("You’re back on the list"));
  });

  it("names the tab for a link that didn't work", async () => {
    renderPage(<Unsubscribe />, { route: "/unsubscribe" });
    await waitFor(() => expect(document.title).toBe("That link didn’t work"));
  });

  it("is in German for a German reader", async () => {
    await loadLanguage("de");
    setCurrentLanguage("de");
    renderPage(<Unsubscribe />, { route: ROUTE });
    expect(
      await screen.findByRole("heading", { name: "Du bist abgemeldet" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Wieder anmelden" }),
    ).toBeTruthy();
  });

  it("is served outside the marketing tree: the address with its token is never reported", async () => {
    window.history.replaceState(null, "", ROUTE);
    setConsent({ advertising: true, affiliate: true });
    renderPage(<App />, { route: ROUTE });
    await screen.findByRole("heading", { name: "You’re unsubscribed" });
    expect(initMetaPixel).not.toHaveBeenCalled();
    expect(trackPageView).not.toHaveBeenCalled();
    expect(initTradedoubler).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Manage cookies" })).toBeNull();
  });
});
