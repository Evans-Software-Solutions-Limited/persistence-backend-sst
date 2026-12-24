import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { isRetryableAuthError, signIn } from "../auth";
import RedeemPage from "../RedeemPage";
import { RedemptionBoundary } from "../RedemptionBoundary";

/** PER-246: what goes wrong while redeeming, in German. */

const refuse = (status: number, body: object) =>
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: false, status, json: async () => body }),
  );

beforeAll(() => loadLanguage("de"));
beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/redeem");
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.example.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("VITE_CORE_API_URL", "https://api.example.test");
  setCurrentLanguage("de");
});
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("explains a refused sign-in by its code", async () => {
  refuse(400, { code: "invalid_credentials" });
  await expect(signIn("a@example.test", "wrong")).rejects.toThrow(
    "E-Mail oder Passwort ist falsch.",
  );
});

it("still knows which sign-in failures can be tried again", async () => {
  sessionStorage.setItem(
    "persistence.redemption.pending-session",
    JSON.stringify({ accessToken: "a", refreshToken: "r", expiresAt: 9e9 }),
  );
  refuse(503, {});
  const { currentAccount } = await import("../auth");
  const error = await currentAccount().catch((e: unknown) => e);
  expect(isRetryableAuthError(error)).toBe(true);
  expect((error as Error).message).toBe(
    "Der Anmeldedienst ist gerade nicht verfügbar. Bitte versuche es noch einmal.",
  );
});

it("shows a failed code check on the page", async () => {
  refuse(500, {});
  render(<RedeemPage />);
  fireEvent.change(await screen.findByLabelText("Mitgliedscode"), {
    target: { value: "CODE" },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Weiter" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Das Einlösen hat nicht geklappt.",
  );
});

it("waits for a clean page in German", () => {
  vi.stubGlobal("window", {
    ...window,
    fbq: vi.fn(),
    location: { href: "https://example.com/redeem", replace: vi.fn() },
  });
  render(<RedemptionBoundary>{null}</RedemptionBoundary>);
  expect(screen.getByText("Sichere Einlösung wird geöffnet …")).toBeTruthy();
});
