import { screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderPage } from "@/test-utils";
import App from "@/App";
import { initMetaPixel, trackPageView } from "@/lib/metaPixel";
import { initTradedoubler } from "@/lib/tradedoubler";
import { setConsent } from "@/lib/consent";

vi.mock("@/lib/metaPixel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/metaPixel")>()),
  initMetaPixel: vi.fn(),
  trackPageView: vi.fn(),
}));
vi.mock("@/lib/tradedoubler", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tradedoubler")>()),
  initTradedoubler: vi.fn(),
}));

const CODE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ_-2345";

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  document.head.querySelector('meta[name="robots"]')?.remove();
});

it("a partner's link, with its code in the address, is never reported to a pixel or affiliate tag", async () => {
  const route = `/partner?code=${CODE}`;
  window.history.replaceState(null, "", route);
  setConsent({ advertising: true, affiliate: true });
  renderPage(<App />, { route });
  await screen.findByRole("heading", {
    name: "Become training partners on Persistence",
  });
  expect(initMetaPixel).not.toHaveBeenCalled();
  expect(trackPageView).not.toHaveBeenCalled();
  expect(initTradedoubler).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Manage cookies" })).toBeNull();
});
