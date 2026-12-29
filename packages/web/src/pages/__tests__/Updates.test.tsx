import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "@/test-utils";
import App from "@/App";
import Updates from "../Updates";

/** PER-266, canvas frame 8d: the page posts and bios link to. */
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
  it("shows the canvas's page: wordmark, heading, form and a way to the app", () => {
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
    expect(
      screen.getByRole("link", { name: "Get the app" }).getAttribute("href"),
    ).toBe("/#download");
    expect(
      screen.getByRole("link", { name: "Persistence" }).getAttribute("href"),
    ).toBe("/");
    // One job: no site navigation competes with the form.
    expect(screen.queryByRole("navigation")).toBeNull();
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
