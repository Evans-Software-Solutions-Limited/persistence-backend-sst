import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FoundingAccess from "../FoundingAccess";
import * as auth from "../auth";
import { foundingApi } from "../api";

vi.mock("../auth", () => ({
  isRetryableAuthError: vi.fn(() => false),
  currentAccount: vi.fn(),
  completeCallback: vi.fn(),
  callbackCampaign: vi.fn(() => null),
  callbackPlan: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  oauthUrl: vi.fn(),
  sendSignInLink: vi.fn(),
  accountSession: vi.fn(async () => ({ accessToken: "verified" })),
}));
vi.mock("../api", () => ({
  foundingApi: { access: vi.fn(), request: vi.fn(), verify: vi.fn() },
}));

const BOX = "Don’t email me these";
const account = { id: "user-1", email: "a@example.test" };
const assign = vi.fn();
const fetcher = vi.fn();
const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: BOX });
const stored = () =>
  sessionStorage.getItem("persistence.email-choice.founding_checkout");

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal("location", {
    ...window.location,
    pathname: "/founding/access",
    search: "?tier=premium&months=6",
    assign,
  });
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
  fetcher.mockResolvedValue(
    new Response(JSON.stringify({ ok: true, url: "https://stripe.test/cs" })),
  );
  vi.stubGlobal("fetch", fetcher);
  vi.mocked(auth.currentAccount).mockResolvedValue(null);
  vi.mocked(auth.signIn).mockResolvedValue(account);
  vi.mocked(auth.signUp).mockResolvedValue(account);
  vi.mocked(foundingApi.access).mockResolvedValue({
    tierName: "free",
    paymentStatus: "active",
    expiresAt: null,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function signedOut() {
  render(<FoundingAccess />);
  await screen.findByRole("checkbox", { name: BOX });
}

function credentials() {
  fireEvent.change(screen.getByLabelText("Account email"), {
    target: { value: "a@example.test" },
  });
  fireEvent.change(screen.getByLabelText(/^(Create a password|Password)$/), {
    target: { value: "password-1" },
  });
}

async function payStep() {
  await screen.findByRole("button", { name: "Continue to secure payment" });
}

it("asks in both modes of the account card, and not again on the pay step", async () => {
  await signedOut();
  expect(box().checked).toBe(false);
  fireEvent.click(box());
  fireEvent.click(
    screen.getByRole("button", { name: /Create an email account/ }),
  );
  expect(box().checked).toBe(true);
  const terms = screen.getByRole("checkbox", { name: /I agree to the/ });
  expect(
    terms.compareDocumentPosition(box()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  credentials();
  fireEvent.click(terms);
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await payStep();
  expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
  expect(JSON.parse(stored()!)).toEqual({
    ticked: true,
    step: "account",
    account: "user-1",
  });
});

it("asks an already signed-in buyer on the pay step, and pays without sending", async () => {
  vi.mocked(auth.currentAccount).mockResolvedValue(account);
  render(<FoundingAccess />);
  await payStep();
  expect(box().checked).toBe(false);
  fireEvent.click(
    screen.getByRole("checkbox", { name: /This is the Persistence/ }),
  );
  fireEvent.change(screen.getByLabelText("Receipt email"), {
    target: { value: "r@example.test" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Continue to secure payment" }),
  );
  await waitFor(() =>
    expect(assign).toHaveBeenCalledWith("https://stripe.test/cs"),
  );
  // Only the checkout went out, and it says nothing about email.
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0]![0])).toMatch(/\/founding\/checkout$/);
  expect(fetcher.mock.calls[0]![1].body).not.toContain("wants");
  expect(stored()).not.toBeNull();
});

it("asks the next person afresh after Log out", async () => {
  vi.mocked(auth.currentAccount).mockResolvedValue(account);
  render(<FoundingAccess />);
  await payStep();
  fireEvent.click(box());
  fireEvent.click(screen.getByRole("button", { name: "Log out" }));
  expect(box().checked).toBe(false);
});

it("does not ask someone activating an earlier purchase", async () => {
  vi.stubGlobal("location", { ...window.location, search: "" });
  render(<FoundingAccess />);
  await screen.findByRole("button", { name: "Email me a sign-in link" });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Continue with Apple" }),
    ).toHaveProperty("disabled", false),
  );
  expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
  expect(stored()).toBeNull();
});
