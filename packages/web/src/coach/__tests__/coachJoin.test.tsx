import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import {
  ADAPTIVE_SUITE_PLAIN,
  SUBSCRIPTION_CATALOG,
} from "@persistence/subscription-catalog";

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
const checkout = vi.hoisted(() => ({
  start: vi.fn(),
  status: vi.fn(),
}));
vi.mock("../api/coachCheckout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/coachCheckout")>()),
  startCoachCheckout: (...a: unknown[]) => checkout.start(...a),
  coachCheckoutStatus: (...a: unknown[]) => checkout.status(...a),
}));
const pricing = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tierPricing", () => ({ fetchLiveTierPricing: () => pricing() }));

const { CoachJoin } = await import("../join/CoachJoin");
const { CoachJoinDone, POLL_MS, SLOW_AFTER_MS } =
  await import("../join/CoachJoinDone");
const { CoachSignIn } = await import("../shell/CoachSignIn");
const { CoachApiError } = await import("../api/coachApi");
const { loadSession, saveSession } = await import("../api/coachAuth");
const { afterCallback, afterSignIn, forgetJoinReturn, rememberJoinReturn } =
  await import("@/lib/coachPlans");

const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal("location", {
    ...window.location,
    assign,
    origin: "https://site.test",
  });
  auth.getAccessToken.mockResolvedValue(null);
  pricing.mockResolvedValue({
    individual_trainer: { monthly: 18.99, annual: 159.99 },
    start_up_coach_plus: { monthly: 34.99, annual: 289.99 },
    coach: { monthly: 59.99, annual: 499.99 },
    coach_pro: { monthly: 99.99, annual: 839.99 },
  });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

function open(route = "/coach/join") {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path="/coach/join" element={<CoachJoin />} />
          <Route path="/coach/join/done" element={<CoachJoinDone />} />
          <Route path="/coach/login" element={<CoachSignIn />} />
          <Route path="/coach/today" element={<h1>Today</h1>} />
          <Route path="/coach/you/setup" element={<h1>Setup checklist</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function answer(band: string, trains: "Yes" | "No") {
  await screen.findByRole("heading", { name: "How do you coach?" });
  fireEvent.click(screen.getByLabelText(band));
  fireEvent.click(screen.getByLabelText(trains));
  fireEvent.click(screen.getByRole("button", { name: "See my plan" }));
  await screen.findByRole("heading", { name: "Choose your coach plan" });
}

describe("account step", () => {
  it("checks the form like the app before asking GoTrue", async () => {
    open();
    await screen.findByRole("heading", { name: "Get a coach plan" });
    type("Email", "not-an-email");
    type("Password", "12345");
    type("Confirm password", "54321");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Enter your email address.")).toBeTruthy();
    expect(
      screen.getByText("Password must be at least 6 characters"),
    ).toBeTruthy();
    expect(auth.signUpWithPassword).not.toHaveBeenCalled();

    type("Email", "coach@example.com");
    type("Password", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Passwords do not match")).toBeTruthy();
    expect(auth.signUpWithPassword).not.toHaveBeenCalled();
  });

  it("creates the account and asks them to confirm their email", async () => {
    auth.signUpWithPassword.mockResolvedValue({
      kind: "confirm",
      mayAlreadyExist: true,
    });
    open();
    await screen.findByRole("heading", { name: "Get a coach plan" });
    type("Email", " coach@example.com ");
    type("Password", "secret1");
    type("Confirm password", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      await screen.findByRole("heading", { name: "Check your email" }),
    ).toBeTruthy();
    expect(auth.signUpWithPassword).toHaveBeenCalledWith(
      "coach@example.com",
      "secret1",
      "https://site.test/coach/callback",
    );
    // No link was sent to an address that already has an account, so a
    // link that coach asked for earlier still opens Today.
    expect(afterCallback("")).toBe("/coach/today");
    expect(
      screen
        .getByRole("link", { name: "Sign in instead" })
        .getAttribute("href"),
    ).toBe("/coach/login?next=join");
  });

  it("remembers the sign-up once a confirmation link is on its way", async () => {
    auth.signUpWithPassword.mockResolvedValue({
      kind: "confirm",
      mayAlreadyExist: false,
    });
    open();
    await screen.findByRole("heading", { name: "Get a coach plan" });
    type("Email", "coach@example.com");
    type("Password", "secret1");
    type("Confirm password", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("heading", { name: "Check your email" });
    expect(afterCallback("")).toBe("/coach/join");
  });

  it("goes straight to the questions when no confirmation is needed", async () => {
    const session = {
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: 9e9,
      email: "c@x.co",
    };
    auth.signUpWithPassword.mockResolvedValue({ kind: "signedIn", session });
    open();
    await screen.findByRole("heading", { name: "Get a coach plan" });
    type("Email", "c@x.co");
    type("Password", "secret1");
    type("Confirm password", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      await screen.findByRole("heading", { name: "How do you coach?" }),
    ).toBeTruthy();
    expect(loadSession()).toEqual(session);
  });

  it("puts GoTrue's refusal on its field", async () => {
    const { CoachAuthError } = await import("../api/coachAuth");
    auth.signUpWithPassword.mockRejectedValue(
      new CoachAuthError(
        "User already registered",
        "email",
        "user_already_exists",
      ),
    );
    open();
    await screen.findByRole("heading", { name: "Get a coach plan" });
    type("Email", "c@x.co");
    type("Password", "secret1");
    type("Confirm password", "secret1");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("User already registered")).toBeTruthy();
    // A refused sign-up sent no link, so nothing is remembered.
    expect(afterCallback("")).toBe("/coach/today");
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe(
      "true",
    );
  });
});

describe("questions and plans", () => {
  beforeEach(() => {
    auth.getAccessToken.mockResolvedValue("at");
    saveSession({
      accessToken: "at",
      refreshToken: "rt",
      expiresAt: 9e9,
      email: "coach@example.com",
    });
  });

  it("needs both answers", async () => {
    open();
    await screen.findByRole("heading", { name: "How do you coach?" });
    fireEvent.click(screen.getByRole("button", { name: "See my plan" }));
    expect(
      await screen.findByText("Choose how many clients you coach."),
    ).toBeTruthy();
    expect(screen.getByText("Choose yes or no.")).toBeTruthy();
  });

  it("says before paying how the plan renews, how to stop it and UK rights", async () => {
    open();
    await answer("6–15 clients", "No");
    expect(screen.getByText(/Renews automatically every year/)).toBeTruthy();
    expect(screen.getByText(/full refund within 14 days/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Terms of Service" })
        .getAttribute("href"),
    ).toBe("/terms");
    fireEvent.click(screen.getByRole("radio", { name: "Monthly" }));
    expect(screen.getByText(/Renews automatically every month/)).toBeTruthy();
    expect(screen.queryByText(/every year at this price/)).toBeNull();
  });

  it.each([
    ["16–30 clients", "Yes", "coach_pro"],
    ["6–15 clients", "No", "coach"],
    ["1–5 clients", "Yes", "start_up_coach_plus"],
    ["1–5 clients", "No", "individual_trainer"],
  ] as const)(
    "%s, trains %s → recommends %s first",
    async (band, trains, tier) => {
      open();
      await answer(band, trains);
      const plans = within(
        screen.getByRole("radiogroup", { name: "Coach plans" }),
      ).getAllByRole("radio");
      expect(plans).toHaveLength(4);
      expect(plans[0]!.getAttribute("data-testid")).toBe(`join-plan-${tier}`);
      expect(plans[0]!.getAttribute("aria-checked")).toBe("true");
      expect(within(plans[0]!).getByText("RECOMMENDED FOR YOU")).toBeTruthy();
    },
  );

  it("lists the recommended plan's benefits in the language on screen", async () => {
    await loadLanguage("de");
    open();
    await answer("6–15 clients", "Yes");
    const plan = screen.getByTestId("join-plan-coach");
    const items = () =>
      within(plan)
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    const english = SUBSCRIPTION_CATALOG.find((x) => x.id === "coach")!;
    expect(items()).toEqual([...english.features]);
    expect(plan.textContent).toContain(` · ${ADAPTIVE_SUITE_PLAIN}`);

    try {
      act(() => setCurrentLanguage("de"));
      expect(plan.textContent).toContain(
        " · KI-Ernährungspläne und Workouts passend zum Studio",
      );
      expect(plan.textContent).not.toContain(ADAPTIVE_SUITE_PLAIN);
      expect(items()).toHaveLength(english.features.length);
      for (const line of items()) expect(english.features).not.toContain(line);
    } finally {
      act(() => setCurrentLanguage("en"));
    }
  });

  it("shows app prices for the chosen cadence and pays for the chosen plan", async () => {
    checkout.start.mockResolvedValue("https://checkout.stripe.test/cs_1");
    open();
    await answer("6–15 clients", "Yes");
    expect(await screen.findByText("£499.99 / year")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Monthly" }));
    expect(screen.getByText("£59.99 / month")).toBeTruthy();
    fireEvent.click(screen.getByTestId("join-plan-coach_pro"));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Continue to payment · £99.99 \/ month/,
      }),
    );
    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://checkout.stripe.test/cs_1"),
    );
    expect(checkout.start).toHaveBeenCalledWith({
      tier: "coach_pro",
      cadence: "monthly",
      attemptId: expect.any(String),
    });
  });

  it("tells a store subscriber to change plan in the app", async () => {
    checkout.start.mockRejectedValue(
      new CoachApiError(409, { ok: false, error: "store_subscription" }),
    );
    open();
    await answer("1–5 clients", "No");
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to payment/ }),
    );
    expect(
      await screen.findByText(/change your plan in the Persistence app/),
    ).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });

  it("offers the workspace to someone already on a coach plan", async () => {
    checkout.start.mockRejectedValue(
      new CoachApiError(409, { ok: false, error: "already_coach" }),
    );
    open();
    await answer("1–5 clients", "No");
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to payment/ }),
    );
    expect(
      (
        await screen.findByRole("link", { name: "Open your workspace" })
      ).getAttribute("href"),
    ).toBe("/coach/today");
  });

  it("says a cancelled payment cost nothing, and can go back and sign out", async () => {
    open("/coach/join?cancelled=1");
    expect(
      await screen.findByText("Payment cancelled. You haven't been charged."),
    ).toBeTruthy();
    expect(screen.getByText("coach@example.com")).toBeTruthy();
    await answer("1–5 clients", "Yes");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(
      await screen.findByRole("heading", { name: "How do you coach?" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Not you?" }));
    expect(
      await screen.findByRole("heading", { name: "Get a coach plan" }),
    ).toBeTruthy();
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("frees the Pay button when Back restores the page from the cache", async () => {
    checkout.start.mockResolvedValue("https://checkout.stripe.test/cs_1");
    open();
    await answer("1–5 clients", "Yes");
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to payment/ }),
    );
    const busy = await screen.findByRole("button", {
      name: "Opening secure payment…",
    });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    // A normal pageshow (not from the cache) changes nothing.
    act(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: false }),
      );
    });
    expect(
      screen.getByRole("button", { name: "Opening secure payment…" }),
    ).toBeTruthy();
    act(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });
    const pay = await screen.findByRole("button", {
      name: /Continue to payment/,
    });
    expect((pay as HTMLButtonElement).disabled).toBe(false);
    // A fresh attempt id, so the next press makes a new Session.
    fireEvent.click(pay);
    await vi.waitFor(() => expect(checkout.start).toHaveBeenCalledTimes(2));
    const ids = checkout.start.mock.calls.map(
      (c) => (c[0] as { attemptId: string }).attemptId,
    );
    expect(ids[0]).not.toBe(ids[1]);
  });

  it("still lets them pay when prices cannot load", async () => {
    pricing.mockRejectedValue(new Error("down"));
    open();
    await answer("1–5 clients", "Yes");
    expect(await screen.findByText(/couldn't load prices/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Continue to payment" }),
    ).toBeTruthy();
  });
});

describe("afterSignIn and the callback", () => {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  const token = `${b64({ alg: "HS256" })}.${b64({ exp: 9e9, email: "c@x.co" })}.s`;
  const land = async (entry: string) => {
    const { CoachCallback } = await import("../shell/CoachSignIn");
    auth.getAccessToken.mockResolvedValue(token);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/coach/callback" element={<CoachCallback />} />
            <Route path="/coach/join" element={<CoachJoin />} />
            <Route path="/coach/today" element={<h1>Today page</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("sends ?next=join back to the sign-up, anything else to Today", () => {
    expect(afterSignIn("?next=join")).toBe("/coach/join");
    expect(afterSignIn("?next=https://evil.test")).toBe("/coach/today");
    expect(afterSignIn("")).toBe("/coach/today");
  });

  it("remembers a sign-up for a day, and only until told to forget", () => {
    const start = 1_800_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    expect(afterCallback("", start)).toBe("/coach/today");
    rememberJoinReturn(start);
    expect(afterCallback("", start)).toBe("/coach/join");
    // Reading it does not use it up.
    expect(afterCallback("", start + day)).toBe("/coach/join");
    expect(afterCallback("", start + day + 1)).toBe("/coach/today");
    // A clock set back, or a value that is not a time, is not a sign-up.
    expect(afterCallback("", start - 1)).toBe("/coach/today");
    localStorage.setItem("persistence.coach.joinReturn", "soon");
    expect(afterCallback("", start)).toBe("/coach/today");
    rememberJoinReturn(start);
    forgetJoinReturn();
    expect(afterCallback("", start)).toBe("/coach/today");
    // A link sent before the change still carries the query.
    expect(afterCallback("?next=join", start)).toBe("/coach/join");
  });

  it("opens Today when the browser will not keep the note", () => {
    const refuse = () => {
      throw new Error("storage is off");
    };
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(refuse);
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(refuse);
    const remove = vi
      .spyOn(Storage.prototype, "removeItem")
      .mockImplementation(refuse);
    try {
      expect(() => rememberJoinReturn()).not.toThrow();
      expect(() => forgetJoinReturn()).not.toThrow();
      expect(afterCallback("")).toBe("/coach/today");
    } finally {
      set.mockRestore();
      get.mockRestore();
      remove.mockRestore();
    }
  });

  it("brings a confirmed new coach back to the sign-up from the plain return address", async () => {
    rememberJoinReturn();
    await land(`/coach/callback#access_token=${token}&refresh_token=rt`);
    expect(
      await screen.findByRole("heading", { name: "How do you coach?" }),
    ).toBeTruthy();
    expect(loadSession()?.accessToken).toBe(token);
  });

  it("still brings back a new coach whose link was sent with ?next=join", async () => {
    await land(
      `/coach/callback?next=join#access_token=${token}&refresh_token=rt`,
    );
    expect(
      await screen.findByRole("heading", { name: "How do you coach?" }),
    ).toBeTruthy();
  });

  it("brings a new coach back from a confirm link opened in another browser", async () => {
    // Nothing remembered here: the link's own `type=signup` is enough.
    await land(
      `/coach/callback#access_token=${token}&refresh_token=rt&type=signup`,
    );
    expect(
      await screen.findByRole("heading", { name: "How do you coach?" }),
    ).toBeTruthy();
  });

  it("opens Today for a link that was not asked for from the sign-up", async () => {
    await land(`/coach/callback#access_token=${token}&refresh_token=rt`);
    expect(
      await screen.findByRole("heading", { name: "Today page" }),
    ).toBeTruthy();
  });
});

describe("sign-in links", () => {
  it("links the coach sign-in to the sign-up", async () => {
    open("/coach/login");
    expect(
      screen
        .getByRole("link", { name: "Get a coach plan" })
        .getAttribute("href"),
    ).toBe("/coach/join");
  });
});

describe("return page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  const ready = {
    status: "completed",
    tier: "coach",
    cadence: "annual",
    accessReady: true,
  };
  const pending = { ...ready, accessReady: false };

  it("waits for the plan, then opens the setup checklist", async () => {
    checkout.status.mockResolvedValueOnce(pending).mockResolvedValueOnce(ready);
    open("/coach/join/done?session_id=cs_1");
    expect(
      await screen.findByText(/Setting up your coach workspace/),
    ).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    expect(
      await screen.findByRole("heading", { name: "Setup checklist" }),
    ).toBeTruthy();
    expect(checkout.status).toHaveBeenCalledWith("cs_1");
  });

  it("keeps polling through blips and says when it is slow", async () => {
    checkout.status
      .mockRejectedValueOnce(new CoachApiError(503, null))
      .mockResolvedValue(pending);
    open("/coach/join/done?session_id=cs_1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SLOW_AFTER_MS + POLL_MS);
    });
    expect(await screen.findByText(/taking longer than usual/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "contact support" })
        .getAttribute("href"),
    ).toMatch(/^mailto:/);
  });

  it.each([
    [{ ...pending, status: "expired" }, /expired before it was paid/],
    [new CoachApiError(401, null), /Sign in to finish/],
    [new CoachApiError(404, null), /couldn't find this payment/],
  ])("handles %o", async (outcome, text) => {
    if (outcome instanceof Error) checkout.status.mockRejectedValue(outcome);
    else checkout.status.mockResolvedValue(outcome);
    open("/coach/join/done?session_id=cs_1");
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("explains a return with no session id", async () => {
    open("/coach/join/done");
    expect(await screen.findByText(/couldn't find this payment/)).toBeTruthy();
    expect(checkout.status).not.toHaveBeenCalled();
  });
});
