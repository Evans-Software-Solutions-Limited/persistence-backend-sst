import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "@/test-utils";
import { appFor } from "@/lib/appFor";
import { appStoreLive, appStoreUrl } from "@/marketing/config";
import PartnerInvite from "../PartnerInvite";

const CODE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ_-2345";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

const on = (userAgent: string) =>
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
const link = (name: string) =>
  screen.getAllByRole("link").find((a) => a.textContent === name);

describe("PartnerInvite", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "maxTouchPoints");
    document.head.querySelector('meta[name="robots"]')?.remove();
  });

  it("on an iPhone, hands the code to the app when tapped", () => {
    on(IPHONE);
    renderPage(<PartnerInvite />, { route: `/partner?code=${CODE}` });
    expect(
      screen.getByText("Become training partners on Persistence"),
    ).toBeDefined();
    expect(link("Open in Persistence")?.getAttribute("href")).toBe(
      `persistencemobile://together/partners?code=${CODE}`,
    );
    expect(link("Get the app")).toBeDefined();
    expect(document.title).toBe("Training partner invitation · Persistence");
    expect(
      document.head
        .querySelector('meta[name="robots"]')
        ?.getAttribute("content"),
    ).toBe("noindex, nofollow");
    // The page it leads to isn't told the address, which has the code in it.
    expect(
      document.head
        .querySelector('meta[name="referrer"]')
        ?.getAttribute("content"),
    ).toBe("no-referrer");
  });

  it("on Android, opens the app by its package and falls back to the store", () => {
    on(ANDROID);
    renderPage(<PartnerInvite />, { route: `/partner?code=${CODE}` });
    const href = link("Open in Persistence")?.getAttribute("href") ?? "";
    expect(href).toMatch(
      new RegExp(
        `^intent://together/partners\\?code=${CODE}#Intent;scheme=persistencemobile;package=com\\.bradleyevans96\\.persistence;S\\.browser_fallback_url=http`,
      ),
    );
    expect(href.endsWith(";end")).toBe(true);
  });

  it("on an iPad, whose browser says it's a Mac, still offers to open the app", () => {
    on(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    );
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      get: () => 5,
    });
    renderPage(<PartnerInvite />, { route: `/partner?code=${CODE}` });
    expect(link("Open in Persistence")?.getAttribute("href")).toBe(
      `persistencemobile://together/partners?code=${CODE}`,
    );
    // And the store, not the site's home page, for one without the app.
    expect(link("Get the app")?.getAttribute("href")).toBe(
      appStoreLive() ? appStoreUrl() : "/",
    );
  });

  it("on a computer, says to open it on the phone and offers no app link", () => {
    renderPage(<PartnerInvite />, { route: `/partner?code=${CODE}` });
    expect(
      screen.getByText("Open this link on the phone you use Persistence on."),
    ).toBeDefined();
    expect(link("Open in Persistence")).toBeUndefined();
  });

  it.each(["", "?code=short", `?code=${CODE}x`, "?other=1"])(
    "says an incomplete link is incomplete (%s)",
    (query) => {
      on(IPHONE);
      renderPage(<PartnerInvite />, { route: `/partner${query}` });
      expect(
        screen.getByText(
          "This link is incomplete. Ask your partner to share it again.",
        ),
      ).toBeDefined();
      expect(link("Open in Persistence")).toBeUndefined();
    },
  );

  it("puts back a robots tag the page already had", () => {
    const meta = document.createElement("meta");
    meta.setAttribute("name", "robots");
    meta.setAttribute("content", "index");
    document.head.appendChild(meta);
    const view = renderPage(<PartnerInvite />, {
      route: `/partner?code=${CODE}`,
    });
    expect(meta.getAttribute("content")).toBe("noindex, nofollow");
    view.unmount();
    expect(meta.getAttribute("content")).toBe("index");
  });

  it("the staging site opens the staging app", () => {
    expect(appFor("staging.persistence.evans-software-solutions.com")).toEqual({
      scheme: "persistencemobile-staging",
      androidPackage: "com.bradleyevans96.persistence.staging",
    });
    expect(appFor("persistence.evans-software-solutions.com").scheme).toBe(
      "persistencemobile",
    );
  });
});
