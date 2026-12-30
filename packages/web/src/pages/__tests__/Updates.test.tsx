import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "@/test-utils";
import App from "@/App";
import Updates from "../Updates";

/** PER-266: the page posts and bios link to. */
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function signUps() {
  const fetchSpy = vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ ok: true }),
  } as Response);
  vi.stubGlobal("fetch", fetchSpy);
  return () =>
    fetchSpy.mock.calls
      .filter(([url]) => String(url).endsWith("/leads/waitlist"))
      .map(([, init]) => JSON.parse(init.body as string));
}
async function signUp() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "me@example.com" },
  });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Email me updates" }));
}

describe("Updates", () => {
  it("shows the heading and form inside the site's own header and footer", () => {
    renderPage(<Updates />, { route: "/updates" });
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Get Persistence updates",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText("New features first, plus training tips."),
    ).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(
      false,
    );
    // The same shell as every other marketing page.
    expect(screen.getAllByRole("navigation").length).toBeGreaterThan(0);
    expect(screen.getByRole("contentinfo")).toBeTruthy();
    expect(
      screen.getAllByRole("link", { name: "Pricing" })[0].getAttribute("href"),
    ).toBe("/pricing");
    expect(document.title).toBe("Get Persistence updates");
  });

  it("saves a sign-up as coming from this page", async () => {
    const sent = signUps();
    renderPage(<Updates />, { route: "/updates" });
    await signUp();
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({
      email: "me@example.com",
      source: "updates",
      wording: "box-1",
    });
    expect("campaign" in sent()[0]).toBe(false);
    expect(
      await screen.findByText(
        "You’re on the list. We’ll email you when there’s something new.",
      ),
    ).toBeTruthy();
  });

  it.each([
    ["a campaign the site knows", "/updates?c=li", "li"],
    ["one it doesn't", "/updates?c=made-up", undefined],
    ["a name every object has", "/updates?c=constructor", undefined],
  ])(
    "with %s, saves the campaign it should",
    async (_name, route, campaign) => {
      const sent = signUps();
      renderPage(<Updates />, { route });
      await signUp();
      await waitFor(() => expect(sent()).toHaveLength(1));
      expect(sent()[0].campaign).toBe(campaign);
    },
  );

  it("is what the site serves at /updates", async () => {
    window.history.replaceState(null, "", "/updates");
    renderPage(<App />, { route: "/updates" });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Get Persistence updates",
      }),
    ).toBeTruthy();
  });
});
