import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";

const sendPasswordReset = vi.fn();
const updatePassword = vi.fn();
vi.mock("../api/coachAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/coachAuth")>()),
  sendPasswordReset: (...args: unknown[]) => sendPasswordReset(...args),
  updatePassword: (...args: unknown[]) => updatePassword(...args),
}));

const { CoachForgotPassword, CoachSetPassword } =
  await import("../shell/CoachPasswordReset");
const { CoachCallback } = await import("../shell/CoachSignIn");
const { CoachAuthError, saveSession, loadSession } =
  await import("../api/coachAuth");

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.test/");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

function at(entry: string | { pathname: string; state: unknown }) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/coach/login" element={<h1>Sign in page</h1>} />
        <Route path="/coach/today" element={<h1>Today</h1>} />
        <Route path="/coach/callback" element={<CoachCallback />} />
        <Route
          path="/coach/forgot-password"
          element={<CoachForgotPassword />}
        />
        <Route path="/coach/reset-password" element={<CoachSetPassword />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Forgot password (PER-162, the app's flow)", () => {
  it("sends the reset link back to the coach callback and says to check email", async () => {
    sendPasswordReset.mockResolvedValueOnce(undefined);
    at({
      pathname: "/coach/forgot-password",
      state: { email: "ellie@example.com" },
    });
    expect(
      screen.getByRole("heading", { name: "Reset password" }),
    ).toBeTruthy();
    // The email typed on sign-in comes along.
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe(
      "ellie@example.com",
    );
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(
      await screen.findByText(
        "We've sent a password reset link to your email address.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Check your email for a reset link")).toBeTruthy();
    expect(sendPasswordReset).toHaveBeenCalledWith(
      "ellie@example.com",
      expect.stringMatching(/\/coach\/callback$/),
    );
    fireEvent.click(screen.getByRole("link", { name: "Back to sign in" }));
    expect(
      await screen.findByRole("heading", { name: "Sign in page" }),
    ).toBeTruthy();
  });

  it("asks for an email before sending", async () => {
    at("/coach/forgot-password");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(
      await screen.findByText("Please enter your email address"),
    ).toBeTruthy();
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });

  it("puts an email refusal on the field, anything else in a banner", async () => {
    sendPasswordReset
      .mockRejectedValueOnce(
        new CoachAuthError("Unable to validate email address", "email"),
      )
      .mockRejectedValueOnce(new CoachAuthError("Rate limited", null))
      .mockRejectedValueOnce("x");
    at("/coach/forgot-password");
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "ellie@example.com" },
    });
    const send = () =>
      fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    send();
    expect(
      await screen.findByText("Unable to validate email address"),
    ).toBeTruthy();
    expect(screen.getByLabelText("Email").getAttribute("aria-invalid")).toBe(
      "true",
    );
    send();
    expect(await screen.findByText("Rate limited")).toBeTruthy();
    send();
    expect(await screen.findByText("Failed to send reset link")).toBeTruthy();
  });
});

describe("Set a new password from the reset link (PER-162)", () => {
  const recoveryHash = () =>
    `/coach/callback#access_token=${jwt({ exp: 9_999_999_999, email: "e@x.co" })}&refresh_token=rt&type=recovery`;

  it("a reset link signs in, then sets the password and opens Today", async () => {
    updatePassword.mockResolvedValueOnce(undefined);
    at(recoveryHash());
    expect(
      await screen.findByRole("heading", { name: "Set a new password" }),
    ).toBeTruthy();
    expect(loadSession()?.refreshToken).toBe("rt");
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "newpass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "newpass1" },
    });
    expect(screen.getByText("Passwords match")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save password" }));
    expect(await screen.findByRole("heading", { name: "Today" })).toBeTruthy();
    expect(updatePassword).toHaveBeenCalledWith(
      loadSession()?.accessToken,
      "newpass1",
    );
  });

  it("checks the app's rules before saving", async () => {
    saveSession({
      accessToken: jwt({ exp: 9_999_999_999 }),
      refreshToken: "rt",
      expiresAt: 9_999_999_999,
      email: null,
    });
    at("/coach/reset-password");
    const save = () =>
      fireEvent.click(screen.getByRole("button", { name: "Save password" }));
    const set = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    set("New password", "abc");
    set("Confirm password", "abc");
    save();
    expect(
      await screen.findByText("Password must be at least 6 characters"),
    ).toBeTruthy();
    set("New password", "abcdef");
    // Typing shows the mismatch straight away, as on the app.
    expect(screen.getByText("Passwords do not match")).toBeTruthy();
    save();
    set("Confirm password", "");
    save();
    expect(await screen.findByText("Please fill in both fields")).toBeTruthy();
    expect(updatePassword).not.toHaveBeenCalled();
  });

  it("puts a refused new password on its field, anything else in a banner", async () => {
    updatePassword
      .mockRejectedValueOnce(
        new CoachAuthError(
          "New password should be different from the old password.",
          "password",
          "same_password",
        ),
      )
      .mockRejectedValueOnce(new CoachAuthError("Session expired", null))
      .mockRejectedValueOnce("x");
    saveSession({
      accessToken: jwt({ exp: 9_999_999_999 }),
      refreshToken: "rt",
      expiresAt: 9_999_999_999,
      email: null,
    });
    at("/coach/reset-password");
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "samepass" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "samepass" },
    });
    const save = () =>
      fireEvent.click(screen.getByRole("button", { name: "Save password" }));
    save();
    expect(
      await screen.findByText(
        "New password should be different from the old password.",
      ),
    ).toBeTruthy();
    save();
    expect(await screen.findByText("Session expired")).toBeTruthy();
    save();
    expect(await screen.findByText("Failed to set new password")).toBeTruthy();
  });

  it("without a reset link's session, asks for a new link", async () => {
    at("/coach/reset-password");
    expect(
      await screen.findByRole("heading", { name: "Reset password" }),
    ).toBeTruthy();
  });

  it("goes back to Forgot password if the session ended meanwhile", async () => {
    saveSession({
      accessToken: jwt({ exp: 1 }),
      refreshToken: null,
      expiresAt: 1,
      email: null,
    });
    at("/coach/reset-password");
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "newpass1" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "newpass1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save password" }));
    expect(
      await screen.findByRole("heading", { name: "Reset password" }),
    ).toBeTruthy();
    expect(updatePassword).not.toHaveBeenCalled();
  });
});
