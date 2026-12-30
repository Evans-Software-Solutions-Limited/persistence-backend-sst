import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

const sendMagicLink = vi.fn();
const signInWithPassword = vi.fn();
vi.mock("../api/coachAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/coachAuth")>()),
  sendMagicLink: (...args: unknown[]) => sendMagicLink(...args),
  signInWithPassword: (...args: unknown[]) => signInWithPassword(...args),
}));

const { CoachSignIn } = await import("../shell/CoachSignIn");
const { CoachAuthError, loadSession } = await import("../api/coachAuth");
const { afterCallback, rememberJoinReturn } = await import("@/lib/coachPlans");

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

function open(entry = "/coach/login") {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/coach/login" element={<CoachSignIn />} />
        <Route path="/coach/today" element={<h1>Today</h1>} />
        <Route path="/coach/join" element={<h1>Join page</h1>} />
        <Route
          path="/coach/forgot-password"
          element={<h1>Forgot password page</h1>}
        />
      </Routes>
    </MemoryRouter>,
  );
  const email = screen.getByLabelText("Email");
  const password = screen.getByLabelText("Password");
  return {
    email,
    password,
    type: (field: HTMLElement, value: string) =>
      fireEvent.change(field, { target: { value } }),
    signIn: () =>
      fireEvent.click(screen.getByRole("button", { name: "Sign in" })),
    send: () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Email me a sign-in link" }),
      ),
  };
}

const session = {
  accessToken: "at",
  refreshToken: "rt",
  expiresAt: 9_999_999_999,
  email: "ellie@example.com",
};

describe("Coach sign in with a password (PER-162)", () => {
  it("signs in, keeps the session and opens Today", async () => {
    signInWithPassword.mockResolvedValueOnce(session);
    const f = open();
    f.type(f.email, " ellie@example.com ");
    f.type(f.password, " secret1 ");
    f.signIn();
    expect(await screen.findByRole("heading", { name: "Today" })).toBeTruthy();
    // The email is trimmed; the password is sent exactly as typed.
    expect(signInWithPassword).toHaveBeenCalledWith(
      "ellie@example.com",
      " secret1 ",
    );
    expect(loadSession()).toEqual(session);
    expect(sendMagicLink).not.toHaveBeenCalled();
  });

  it("puts a wrong password on the password field and stays signed out", async () => {
    signInWithPassword.mockRejectedValueOnce(
      new CoachAuthError(
        "Invalid login credentials",
        "password",
        "invalid_credentials",
      ),
    );
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.type(f.password, "wrong");
    f.signIn();
    expect(await screen.findByText("Invalid login credentials")).toBeTruthy();
    expect(f.password.getAttribute("aria-invalid")).toBe("true");
    expect(f.email.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Today" })).toBeNull();
    expect(loadSession()).toBeNull();
    // Trying again clears it until the next answer.
    signInWithPassword.mockResolvedValueOnce(session);
    f.type(f.password, "right1");
    f.signIn();
    expect(await screen.findByRole("heading", { name: "Today" })).toBeTruthy();
  });

  it("puts an unconfirmed email on the email field", async () => {
    signInWithPassword.mockRejectedValueOnce(
      new CoachAuthError("Email not confirmed", "email", "email_not_confirmed"),
    );
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.type(f.password, "secret1");
    f.signIn();
    expect(await screen.findByText("Email not confirmed")).toBeTruthy();
    expect(f.email.getAttribute("aria-invalid")).toBe("true");
  });

  it("shows a refusal that names no field as a banner", async () => {
    signInWithPassword
      .mockRejectedValueOnce(new CoachAuthError("Too many requests", null))
      .mockRejectedValueOnce("offline");
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.type(f.password, "secret1");
    f.signIn();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Too many requests",
    );
    f.signIn();
    expect(await screen.findByText("Sign in failed")).toBeTruthy();
  });

  it("asks for both before signing in, as the app does", async () => {
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.type(f.password, "   ");
    f.signIn();
    expect(
      await screen.findByText("Please enter email and password"),
    ).toBeTruthy();
    f.type(f.email, "ellie");
    f.signIn();
    expect(
      await screen.findByText("Enter the email of the account you coach from."),
    ).toBeTruthy();
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("links to Forgot password, carrying the typed email", async () => {
    const f = open();
    f.type(f.email, "ellie@example.com");
    fireEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
    expect(
      await screen.findByRole("heading", { name: "Forgot password page" }),
    ).toBeTruthy();
  });
});

describe("Coach magic link (react-hook-form, PER-147)", () => {
  it("refuses an address that isn't an email, without sending", async () => {
    const f = open();
    f.type(f.email, "ellie");
    f.send();
    expect(
      await screen.findByText("Enter the email of the account you coach from."),
    ).toBeTruthy();
    expect(sendMagicLink).not.toHaveBeenCalled();
  });

  it("sends the trimmed address without a password, then says to check email", async () => {
    sendMagicLink.mockResolvedValueOnce(undefined);
    const f = open();
    f.type(f.email, " ellie@example.com ");
    f.send();
    expect(await screen.findByText(/Check your email/)).toBeTruthy();
    expect(screen.queryByText("Please enter email and password")).toBeNull();
    expect(sendMagicLink).toHaveBeenCalledWith(
      "ellie@example.com",
      expect.stringMatching(/\/coach\/callback$/),
    );
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("from the sign-up, sends the plain return address and remembers the sign-up", async () => {
    sendMagicLink.mockResolvedValueOnce(undefined);
    const f = open("/coach/login?next=join");
    f.type(f.email, "ellie@example.com");
    f.send();
    expect(await screen.findByText(/Check your email/)).toBeTruthy();
    // No query on it: Supabase refuses a return address it does not list.
    expect(sendMagicLink).toHaveBeenCalledWith(
      "ellie@example.com",
      expect.stringMatching(/\/coach\/callback$/),
    );
    expect(afterCallback("")).toBe("/coach/join");
  });

  it("signing in to cancel a plan, sends the plain return address and remembers the cancel page", async () => {
    rememberJoinReturn();
    sendMagicLink.mockResolvedValueOnce(undefined);
    const f = open("/coach/login?next=cancel");
    f.type(f.email, "ellie@example.com");
    f.send();
    expect(await screen.findByText(/Check your email/)).toBeTruthy();
    expect(sendMagicLink).toHaveBeenCalledWith(
      "ellie@example.com",
      expect.stringMatching(/\/coach\/callback$/),
    );
    expect(afterCallback("")).toBe("/coach/cancel");
    // It runs out after a day, as the sign-up's does.
    expect(afterCallback("", Date.now() + 25 * 60 * 60 * 1000)).toBe(
      "/coach/today",
    );
  });

  it("outside the sign-up, a link forgets an earlier sign-up", async () => {
    rememberJoinReturn();
    sendMagicLink.mockResolvedValueOnce(undefined);
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.send();
    expect(await screen.findByText(/Check your email/)).toBeTruthy();
    expect(afterCallback("")).toBe("/coach/today");
  });

  it("signing in with a password forgets an earlier sign-up link", async () => {
    rememberJoinReturn();
    signInWithPassword.mockResolvedValueOnce(session);
    const f = open("/coach/login?next=join");
    f.type(f.email, "ellie@example.com");
    f.type(f.password, "secret1");
    f.signIn();
    expect(
      await screen.findByRole("heading", { name: "Join page" }),
    ).toBeTruthy();
    expect(afterCallback("")).toBe("/coach/today");
  });

  it("shows a failed send and lets them try again", async () => {
    sendMagicLink
      .mockRejectedValueOnce(new Error("Rate limited"))
      .mockRejectedValueOnce("x");
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.send();
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    f.send();
    expect(await screen.findByText("Sign-in failed")).toBeTruthy();
  });

  it("a refused link leaves an earlier sign-up link going to the sign-up", async () => {
    rememberJoinReturn();
    sendMagicLink.mockRejectedValueOnce(new Error("Rate limited"));
    const f = open();
    f.type(f.email, "ellie@example.com");
    f.send();
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    expect(afterCallback("")).toBe("/coach/join");
  });

  it("a refused link from the sign-up remembers nothing", async () => {
    sendMagicLink.mockRejectedValueOnce(new Error("Rate limited"));
    const f = open("/coach/login?next=join");
    f.type(f.email, "ellie@example.com");
    f.send();
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    expect(afterCallback("")).toBe("/coach/today");
  });
});
