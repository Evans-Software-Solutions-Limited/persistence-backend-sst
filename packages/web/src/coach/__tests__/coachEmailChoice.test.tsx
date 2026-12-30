import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";

const auth = vi.hoisted(() => ({
  getAccessToken: vi.fn<() => Promise<string | null>>(),
  signUpWithPassword: vi.fn(),
  signOut: vi.fn(async () => {}),
}));
vi.mock("../api/coachAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/coachAuth")>()),
  getAccessToken: () => auth.getAccessToken(),
  signUpWithPassword: (...a: unknown[]) => auth.signUpWithPassword(...a),
  signOut: () => auth.signOut(),
}));
const checkout = vi.hoisted(() => ({ start: vi.fn(), status: vi.fn() }));
vi.mock("../api/coachCheckout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/coachCheckout")>()),
  startCoachCheckout: (...a: unknown[]) => checkout.start(...a),
  coachCheckoutStatus: (...a: unknown[]) => checkout.status(...a),
}));
vi.mock("@/lib/tierPricing", () => ({
  fetchLiveTierPricing: async () => ({}),
}));

const { CoachJoin } = await import("../join/CoachJoin");
const { CoachJoinDone, POLL_MS } = await import("../join/CoachJoinDone");

const LINE =
  "We’ll email you product updates, tips and offers. You can unsubscribe at any time.";
const BOX = "Don’t email me these";
const fetcher = vi.fn();
const sent = () =>
  fetcher.mock.calls.map(([url, init]) => ({
    url,
    ...JSON.parse((init as RequestInit).body as string),
  }));
const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: BOX });
const stored = () =>
  sessionStorage.getItem("persistence.email-choice.coach_sign_up");

beforeEach(() => {
  vi.stubGlobal("location", {
    ...window.location,
    assign: vi.fn(),
    origin: "https://site.test",
  });
  fetcher.mockReset().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("VITE_CORE_API_URL", "https://api.example.test");
  auth.getAccessToken.mockResolvedValue(null);
  auth.signUpWithPassword.mockResolvedValue({
    kind: "signedIn",
    session: {
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: 9e9,
      email: "c@x.co",
    },
  });
  checkout.start.mockResolvedValue("https://checkout.stripe.test/cs_1");
  checkout.status.mockResolvedValue({ status: "open", accessReady: false });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
  act(() => setCurrentLanguage("en"));
});

function open(route = "/coach/join") {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/coach/join" element={<CoachJoin />} />
          <Route path="/coach/join/done" element={<CoachJoinDone />} />
          <Route path="/coach/you/setup" element={<h1>Setup checklist</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function createAccount() {
  for (const [label, value] of [
    ["Email", "c@x.co"],
    ["Password", "secret1"],
    ["Confirm password", "secret1"],
  ] as const) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "How do you coach?" });
}

async function toPlans() {
  await screen.findByRole("heading", { name: "How do you coach?" });
  fireEvent.click(screen.getByLabelText("1–5 clients"));
  fireEvent.click(screen.getByLabelText("Yes"));
  fireEvent.click(screen.getByRole("button", { name: "See my plan" }));
  await screen.findByRole("heading", { name: "Choose your coach plan" });
}

async function pay() {
  fireEvent.click(screen.getByRole("button", { name: /Continue to payment/ }));
  await vi.waitFor(() => expect(checkout.start).toHaveBeenCalled());
}

it("asks on the account form, unticked, and not again before paying", async () => {
  open();
  await screen.findByRole("heading", { name: "Get a coach plan" });
  expect(box().checked).toBe(false);
  expect(
    document.getElementById(box().getAttribute("aria-describedby")!)
      ?.textContent,
  ).toBe(LINE);
  await createAccount();
  await toPlans();
  expect(screen.queryByRole("checkbox", { name: BOX })).toBeNull();
  await pay();
  // Nothing goes until the purchase is confirmed.
  expect(fetcher).not.toHaveBeenCalled();
});

it.each([
  [false, true],
  [true, false],
])(
  "ticked=%s is sent as wants=%s once the plan is there",
  async (ticked, wants) => {
    open();
    await screen.findByRole("heading", { name: "Get a coach plan" });
    if (ticked) fireEvent.click(box());
    await createAccount();
    await toPlans();
    await pay();
    cleanup();

    // Back from Stripe: a fresh page, the answer still in the session.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    auth.getAccessToken.mockResolvedValue("at");
    checkout.status
      .mockResolvedValueOnce({ status: "completed", accessReady: false })
      .mockResolvedValue({ status: "completed", accessReady: true });
    open("/coach/join/done?session_id=cs_1");
    await screen.findByText(/Setting up your coach workspace/);
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    await screen.findByRole("heading", { name: "Setup checklist" });
    await vi.waitFor(() => expect(stored()).toBeNull());
    expect(sent()).toEqual([
      {
        url: "https://api.example.test/me/email-updates",
        wants,
        surface: "coach_sign_up",
        wording: "soft-opt-in-1",
      },
    ]);
  },
);

it("sends nothing for a payment that expired, and a failed send breaks nothing", async () => {
  sessionStorage.setItem(
    "persistence.email-choice.coach_sign_up",
    JSON.stringify({ ticked: false, step: "account" }),
  );
  auth.getAccessToken.mockResolvedValue("at");
  checkout.status.mockResolvedValue({ status: "expired", accessReady: false });
  open("/coach/join/done?session_id=cs_1");
  await screen.findByText(/expired before it was paid/);
  expect(fetcher).not.toHaveBeenCalled();
  cleanup();

  fetcher.mockRejectedValue(new TypeError("offline"));
  checkout.status.mockResolvedValue({
    status: "completed",
    accessReady: true,
  });
  open("/coach/join/done?session_id=cs_1");
  await screen.findByRole("heading", { name: "Setup checklist" });
  expect(stored()).not.toBeNull();
});

it("asks someone already signed in above the pay button, and keeps it over a reload", async () => {
  auth.getAccessToken.mockResolvedValue("at");
  open("/coach/join?cancelled=1");
  await toPlans();
  expect(box().checked).toBe(false);
  const button = screen.getByRole("button", { name: /Continue to payment/ });
  expect(
    box().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.click(box());
  cleanup();

  open();
  await toPlans();
  expect(box().checked).toBe(true);
  await pay();
  expect(fetcher).not.toHaveBeenCalled();
});

it("asks the next person afresh after Not you?", async () => {
  auth.getAccessToken.mockResolvedValue("at");
  localStorage.setItem(
    "persistence.coach.session",
    JSON.stringify({ accessToken: "at", email: "c@x.co", expiresAt: 9e9 }),
  );
  open();
  await toPlans();
  fireEvent.click(box());
  fireEvent.click(screen.getByRole("button", { name: "Not you?" }));
  await screen.findByRole("heading", { name: "Get a coach plan" });
  expect(box().checked).toBe(false);
  await vi.waitFor(() =>
    expect(stored()).toBe(JSON.stringify({ ticked: false, step: "account" })),
  );
});

it("asks in German", async () => {
  await loadLanguage("de");
  open();
  await screen.findByRole("checkbox", { name: BOX });
  act(() => setCurrentLanguage("de"));
  expect(
    screen.getByRole("checkbox", { name: "Schickt mir diese E-Mails nicht" }),
  ).toBeTruthy();
});
