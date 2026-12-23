import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RedemptionBoundary } from "@/redemption/RedemptionBoundary";
import { foundingApi } from "../api";
import FoundingAccess from "../FoundingAccess";

/** PER-246: the founding member page is English, whatever the visitor reads. */

beforeAll(() => loadLanguage("de"));
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/founding/access");
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.example.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
});
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** The page in both languages, after `act` on it. */
async function inBoth(step: () => Promise<unknown>) {
  const seen: string[] = [];
  for (const language of ["en", "de"] as const) {
    act(() => setCurrentLanguage(language));
    sessionStorage.clear();
    window.history.replaceState(null, "", "/founding/access");
    render(
      <RedemptionBoundary>
        <FoundingAccess />
      </RedemptionBoundary>,
    );
    await step();
    seen.push(document.title + document.body.innerHTML.replace(/_r_\w+_/g, ""));
    cleanup();
  }
  return seen;
}

it.each([
  ["a wrong password", 400, { code: "invalid_credentials" }],
  ["too many attempts", 429, {}],
  ["a server fault", 503, {}],
])("shows %s in English", async (_, status, body) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: false, status, json: async () => body }),
  );
  const [english, german] = await inBoth(async () => {
    fireEvent.change(await screen.findByLabelText("Account email"), {
      target: { value: "a@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "not-the-password" },
    });
    fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
    await screen.findByRole("alert");
  });
  expect(german).toBe(english);
});

it("offers the app in English to a member who already has access", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        access_token: "a",
        refresh_token: "r",
        expires_in: 3600,
        id: "user-1",
        email: "a@example.test",
        email_confirmed_at: "2026-01-01",
      }),
    }),
  );
  vi.spyOn(foundingApi, "access").mockResolvedValue({
    tierName: "premium_plus",
    paymentStatus: "active",
    expiresAt: null,
  });
  const [english, german] = await inBoth(async () => {
    fireEvent.change(await screen.findByLabelText("Account email"), {
      target: { value: "a@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "the-password" },
    });
    fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
    await screen.findByRole("link", { name: "Go to Persistence" });
  });
  expect(german).toBe(english);
});

it("waits for a clean page in English", () => {
  vi.stubGlobal("window", {
    ...window,
    fbq: vi.fn(),
    location: {
      href: "https://example.com/founding/access",
      replace: vi.fn(),
    },
  });
  setCurrentLanguage("de");
  render(<RedemptionBoundary>{null}</RedemptionBoundary>);
  expect(screen.getByText("Opening secure redemption…")).toBeTruthy();
});
