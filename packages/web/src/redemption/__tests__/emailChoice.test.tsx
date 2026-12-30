import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RedeemPage from "../RedeemPage";
import * as auth from "../auth";
import { tokenFor } from "@/test-utils";
import { voucherApi } from "../api";

vi.mock("../auth", () => ({
  currentAccount: vi.fn(),
  isRetryableAuthError: vi.fn(() => false),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  activeSession: vi.fn(),
  appleOAuthUrl: vi.fn(async () => "https://appleid.example.test"),
}));
vi.mock("../api", () => ({
  voucherApi: { check: vi.fn(), prepare: vi.fn(), redeem: vi.fn() },
}));

const BOX =
  "Email me product updates, tips and offers. You can unsubscribe at any time.";
const account = { id: "user-1", email: "a@example.test" };
const challenge = {
  challengeId: "c",
  verified: true,
  eligibilityEmail: account.email,
  accountEmail: account.email,
  businessName: "Acme",
  tierName: "premium_plus",
  months: 12,
  expiresAt: "2027-09-14T00:00:00Z",
};
const fetcher = vi.fn();
const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: BOX });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/redeem");
  vi.stubEnv("VITE_CORE_API_URL", "https://api.example.test");
  fetcher.mockReset().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  vi.mocked(auth.currentAccount).mockResolvedValue(null);
  vi.mocked(auth.signIn).mockResolvedValue(account);
  vi.mocked(auth.activeSession).mockResolvedValue({
    accessToken: tokenFor(account.id),
    refreshToken: "r",
    expiresAt: 9e9,
  });
  vi.mocked(voucherApi.check).mockResolvedValue({
    valid: true,
    requiresEligibilityEmail: false,
  });
  vi.mocked(voucherApi.prepare).mockResolvedValue(challenge);
  vi.mocked(voucherApi.redeem).mockResolvedValue({
    ...challenge,
    voucherId: "v",
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function press(name: string | RegExp) {
  await waitFor(() =>
    expect(screen.getByRole("button", { name })).toHaveProperty(
      "disabled",
      false,
    ),
  );
  fireEvent.click(screen.getByRole("button", { name }));
}

/** Code, then sign in on the account card, then confirm. */
async function toConfirm(tick: boolean) {
  render(<RedeemPage />);
  fireEvent.change(screen.getByLabelText("Membership code"), {
    target: { value: "CODE" },
  });
  await press("Continue");
  await screen.findByRole("checkbox", { name: BOX });
  expect(box().checked).toBe(false);
  if (tick) fireEvent.click(box());
  fireEvent.change(screen.getByLabelText("Membership account email"), {
    target: { value: account.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password-1" },
  });
  fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
  await press("Continue");
  await screen.findByRole("button", { name: "Activate membership" });
}

it("sends a ticked box as a yes only after the code is redeemed", async () => {
  await toConfirm(true);
  expect(fetcher).not.toHaveBeenCalled();
  await press("Activate membership");
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(fetcher.mock.calls[0]![0]).toBe(
    "https://api.example.test/me/email-updates",
  );
  expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({
    wants: true,
    surface: "voucher_redeem",
    wording: "box-1",
  });
});

it("sends nothing for an unticked box", async () => {
  await toConfirm(false);
  await press("Activate membership");
  await screen.findByText(/Available until/);
  expect(fetcher).not.toHaveBeenCalled();
});

it("sends nothing when redemption fails, and a failed send breaks nothing", async () => {
  vi.mocked(voucherApi.redeem).mockRejectedValueOnce(new Error("Used up"));
  fetcher.mockResolvedValue(new Response("{}", { status: 422 }));
  await toConfirm(true);
  await press("Activate membership");
  await screen.findByText("Used up");
  expect(fetcher).not.toHaveBeenCalled();
  await press("Activate membership");
  await screen.findByText(/Available until/);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("does not ask twice: not again on the confirm step", async () => {
  await toConfirm(false);
  expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
});

async function toAccountForm() {
  render(<RedeemPage />);
  fireEvent.change(screen.getByLabelText("Membership code"), {
    target: { value: "CODE" },
  });
  await press("Continue");
  await screen.findByRole("checkbox", { name: BOX });
}

it("does not leave a tick in the box for the next person", async () => {
  await toAccountForm();
  fireEvent.click(box());
  cleanup();
  await toAccountForm();
  expect(box().checked).toBe(false);
});

it("keeps a tick over the form's own Apple round trip", async () => {
  await toAccountForm();
  fireEvent.click(box());
  await press(/Apple/);
  await waitFor(() => expect(auth.appleOAuthUrl).toHaveBeenCalled());
  cleanup();

  vi.mocked(auth.currentAccount).mockResolvedValue(account);
  render(<RedeemPage />);
  await press("Continue");
  await screen.findByRole("button", { name: "Activate membership" });
  expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
  await press("Activate membership");
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toMatchObject({
    wants: true,
  });
});

it("starts unticked for the next person after an abandoned Apple sign-in", async () => {
  await toAccountForm();
  fireEvent.click(box());
  await press(/Apple/);
  await waitFor(() => expect(auth.appleOAuthUrl).toHaveBeenCalled());
  cleanup();

  // Back, signed out; someone else takes the code to the account form.
  await toAccountForm();
  expect(box().checked).toBe(false);
  fireEvent.change(screen.getByLabelText("Membership account email"), {
    target: { value: account.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password-1" },
  });
  fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
  await press("Continue");
  await press("Activate membership");
  await waitFor(() => expect(voucherApi.redeem).toHaveBeenCalled());
  expect(fetcher).not.toHaveBeenCalled();
});

it("keeps a tick made on the form through a failed password", async () => {
  vi.mocked(auth.signIn).mockRejectedValueOnce(new Error("Wrong password"));
  await toAccountForm();
  fireEvent.click(box());
  fireEvent.change(screen.getByLabelText("Membership account email"), {
    target: { value: account.email },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password-1" },
  });
  fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
  await screen.findByText("Wrong password");
  expect(box().checked).toBe(true);
});

it("asks someone already signed in on the confirm step", async () => {
  vi.mocked(auth.currentAccount).mockResolvedValue(account);
  render(<RedeemPage />);
  fireEvent.change(screen.getByLabelText("Membership code"), {
    target: { value: "CODE" },
  });
  await press("Continue");
  await screen.findByRole("button", { name: "Activate membership" });
  expect(box().checked).toBe(false);
  fireEvent.click(box());
  expect(fetcher).not.toHaveBeenCalled();
  await press("Activate membership");
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toMatchObject({
    wants: true,
    surface: "voucher_redeem",
  });
});

it("asks again after changing account", async () => {
  await toConfirm(true);
  await press("Change account");
  vi.mocked(auth.currentAccount).mockResolvedValue(null);
  await press("Continue");
  await screen.findByRole("checkbox", { name: BOX });
  expect(box().checked).toBe(false);
});

it("asks on the create-account side of the card too", async () => {
  render(<RedeemPage />);
  fireEvent.change(screen.getByLabelText("Membership code"), {
    target: { value: "CODE" },
  });
  await press("Continue");
  await press("Create account");
  expect(box().checked).toBe(false);
  expect(
    screen.getByRole("button", { name: "Create my account" }),
  ).toBeTruthy();
});
