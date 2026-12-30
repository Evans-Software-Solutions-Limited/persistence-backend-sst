import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BlueLightCard from "@/pages/BlueLightCard";
import {
  readEmailChoice,
  saveEmailChoice,
  sendEmailChoice,
} from "@/lib/emailChoice";
import { ThemeProvider } from "@/components/theme-provider";
import { tokenFor } from "@/test-utils";
import FoundingAccess from "../FoundingAccess";
import { activeSession, signIn, signOut } from "../auth";
import { foundingApi } from "../api";

/** Two people, one tab: founding and Blue Light Card share one session. */

vi.mock("../api", () => ({
  foundingApi: { access: vi.fn(), request: vi.fn(), verify: vi.fn() },
}));

const BOX = "Don’t email me these";
const fetcher = vi.fn();
const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: BOX });
const sends = () =>
  fetcher.mock.calls.filter(([url]) => String(url).endsWith("email-updates"));
let who = "user-a";

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/founding/access");
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.example.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("VITE_CORE_API_URL", "https://api.example.test");
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
  fetcher.mockReset().mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          ok: true,
          access_token: tokenFor(who),
          refresh_token: "r",
          expires_in: 3600,
          id: who,
          email: `${who}@example.test`,
          email_confirmed_at: "2026-01-01",
        }),
      ),
  );
  vi.stubGlobal("fetch", fetcher);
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
  window.history.replaceState(null, "", "/");
});

const founding = () => {
  window.history.replaceState(
    null,
    "",
    "/founding/access?tier=premium&months=6",
  );
  render(<FoundingAccess />);
};

function blueLightCard() {
  render(
    <MemoryRouter initialEntries={["/blue-light-card"]}>
      <ThemeProvider>
        <BlueLightCard />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

async function signInOnFounding() {
  fireEvent.change(screen.getByLabelText("Account email"), {
    target: { value: `${who}@example.test` },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password-1" },
  });
  fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
  await screen.findByRole("button", { name: "Continue to secure payment" });
}

async function aTicksOnFounding() {
  who = "user-a";
  founding();
  fireEvent.click(await screen.findByRole("checkbox", { name: BOX }));
  await signInOnFounding();
  await waitFor(() =>
    expect(readEmailChoice("founding_checkout")).toEqual({
      ticked: true,
      step: "account",
      account: "user-a",
    }),
  );
  cleanup();
}

/** B signs in elsewhere in the tab, so the pay step is where B is asked. */
async function bReachesThePayStep() {
  who = "user-b";
  await signIn("user-b@example.test", "password-1");
  founding();
  await screen.findByRole("button", { name: "Continue to secure payment" });
  const asked = await screen.findByRole<HTMLInputElement>("checkbox", {
    name: BOX,
  });
  await waitFor(() => expect(asked.checked).toBe(false));
  await sendEmailChoice(
    "founding_checkout",
    async () => (await activeSession()).accessToken,
  );
  expect(sends().map(([, init]) => JSON.parse(init.body))).toEqual([
    expect.objectContaining({ wants: true }),
  ]);
}

it("forgets every answer when A logs out on the Blue Light Card page", async () => {
  await aTicksOnFounding();
  saveEmailChoice("voucher_redeem", { ticked: true, step: "account" });

  // A is still signed in: the Blue Light Card page shows "Log out".
  window.history.replaceState(null, "", "/blue-light-card?tduid=1");
  sessionStorage.setItem("persistence.blc.code", "CODE");
  sessionStorage.setItem("persistence.blc.plan", "premium:annual");
  blueLightCard();
  fireEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(readEmailChoice("founding_checkout")).toBeNull();
  expect(readEmailChoice("voucher_redeem")).toBeNull();
  cleanup();

  await bReachesThePayStep();
});

it("does not use A's answer even if nothing cleared it", async () => {
  await aTicksOnFounding();
  const kept = sessionStorage.getItem(
    "persistence.email-choice.founding_checkout",
  )!;
  signOut();
  sessionStorage.setItem("persistence.email-choice.founding_checkout", kept);

  who = "user-b";
  founding();
  // Signed out: A's tick is not shown to whoever this is.
  await waitFor(() => expect(box().checked).toBe(false));
  cleanup();
  sessionStorage.setItem("persistence.email-choice.founding_checkout", kept);
  await bReachesThePayStep();
});

const STAMPED = JSON.stringify({
  ticked: true,
  step: "account",
  account: "user-a",
});
const CHOICE = (surface: string) => `persistence.email-choice.${surface}`;

/** A is signed in, then the next sign-in check fails in a retryable way. */
async function aSignedInWithABlipAhead(surface: string) {
  who = "user-a";
  await signIn("user-a@example.test", "password-1");
  sessionStorage.setItem(CHOICE(surface), STAMPED);
  const answer = fetcher.getMockImplementation()!;
  let blips = 1;
  fetcher.mockImplementation(async (url, init) =>
    String(url).endsWith("/auth/v1/user") && blips-- > 0
      ? new Response("{}", { status: 503 })
      : answer(url, init),
  );
}

async function retryThenPaid(
  surface: "founding_checkout" | "blc_checkout",
  pay: RegExp,
) {
  const retry = await screen.findByRole("button", { name: "Retry sign-in" });
  expect(sessionStorage.getItem(CHOICE(surface))).toBe(STAMPED);
  await waitFor(() => expect(retry).toHaveProperty("disabled", false));
  fireEvent.click(retry);
  await screen.findByRole("button", { name: pay });
  expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
  expect(sessionStorage.getItem(CHOICE(surface))).toBe(STAMPED);
  await sendEmailChoice(
    surface,
    async () => (await activeSession()).accessToken,
  );
  expect(sends().map(([, init]) => JSON.parse(init.body))).toEqual([
    expect.objectContaining({ wants: false }),
  ]);
}

it("keeps the payer's opt-out through a founding sign-in blip", async () => {
  await aSignedInWithABlipAhead("founding_checkout");
  founding();
  await retryThenPaid("founding_checkout", /Continue to secure payment/);
});

it("keeps the payer's opt-out through a Blue Light Card sign-in blip", async () => {
  await aSignedInWithABlipAhead("blc_checkout");
  window.history.replaceState(null, "", "/blue-light-card?tduid=1");
  sessionStorage.setItem("persistence.blc.code", "CODE");
  sessionStorage.setItem("persistence.blc.plan", "premium:annual");
  blueLightCard();
  await retryThenPaid("blc_checkout", /Continue to secure payment/);
});

it("keeps a tick over the founding form's own Google round trip", async () => {
  who = "user-a";
  founding();
  fireEvent.click(await screen.findByRole("checkbox", { name: BOX }));
  const google = screen.getByRole("button", { name: "Continue with Google" });
  await waitFor(() => expect(google).toHaveProperty("disabled", false));
  fireEvent.click(google);
  await waitFor(() =>
    expect(readEmailChoice("founding_checkout")?.submitted).toBe(true),
  );
  const flow = sessionStorage.getItem("persistence.founding.auth-flow")!;
  cleanup();

  window.history.replaceState(
    null,
    "",
    `/founding/access/callback?flow=${flow}&code=c`,
  );
  render(<FoundingAccess />);
  await screen.findByRole("button", { name: "Continue to secure payment" });
  await waitFor(() =>
    expect(readEmailChoice("founding_checkout")).toEqual({
      ticked: true,
      step: "account",
      account: "user-a",
    }),
  );
});

/** A started a sign-in from the form; the check after it is waiting to retry. */
async function aPendingRetry(surface: string) {
  who = "user-a";
  await signIn("user-a@example.test", "password-1");
  sessionStorage.setItem(
    CHOICE(surface),
    JSON.stringify({ ticked: true, step: "account", submitted: true }),
  );
  const answer = fetcher.getMockImplementation()!;
  let blips = 1;
  fetcher.mockImplementation(async (url, init) =>
    String(url).endsWith("/auth/v1/user") && blips-- > 0
      ? new Response("{}", { status: 503 })
      : answer(url, init),
  );
}

const PAGES = [
  {
    surface: "founding_checkout" as const,
    show: () => founding(),
    submit: () => {
      fireEvent.change(screen.getByLabelText("Account email"), {
        target: { value: "user-b@example.test" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "password-1" },
      });
      fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
    },
  },
  {
    surface: "blc_checkout" as const,
    show: () => {
      window.history.replaceState(null, "", "/blue-light-card?tduid=1");
      sessionStorage.setItem("persistence.blc.code", "CODE");
      sessionStorage.setItem("persistence.blc.plan", "premium:annual");
      blueLightCard();
    },
    submit: () => {
      fireEvent.click(screen.getByRole("button", { name: /password/i }));
      fireEvent.change(screen.getByLabelText("Email"), {
        target: { value: "user-b@example.test" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "password-1" },
      });
      fireEvent.submit(screen.getByLabelText("Password").closest("form")!);
    },
  },
];

it.each(PAGES)(
  "asks B, who signs in from the form over A's pending retry ($surface)",
  async ({ surface, show, submit }) => {
    await aPendingRetry(surface);
    show();
    const retry = await screen.findByRole("button", { name: "Retry sign-in" });
    await waitFor(() => expect(retry).toHaveProperty("disabled", false));
    who = "user-b";
    submit();
    await screen.findByRole("button", { name: "Continue to secure payment" });
    const asked = await screen.findByRole<HTMLInputElement>("checkbox", {
      name: BOX,
    });
    expect(asked.checked).toBe(false);
    await waitFor(() =>
      expect(readEmailChoice(surface)).toEqual({
        ticked: false,
        step: "pay",
        account: "user-b",
      }),
    );
  },
);

it.each(PAGES)(
  "keeps A's answer through Retry sign-in ($surface)",
  async ({ surface, show }) => {
    await aPendingRetry(surface);
    show();
    const retry = await screen.findByRole("button", { name: "Retry sign-in" });
    await waitFor(() => expect(retry).toHaveProperty("disabled", false));
    fireEvent.click(retry);
    await screen.findByRole("button", { name: "Continue to secure payment" });
    expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
    await waitFor(() =>
      expect(readEmailChoice(surface)).toEqual({
        ticked: true,
        step: "account",
        account: "user-a",
      }),
    );
  },
);
