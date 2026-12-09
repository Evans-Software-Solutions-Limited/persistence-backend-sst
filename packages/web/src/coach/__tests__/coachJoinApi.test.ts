import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoachAuthError, signUpWithPassword } from "../api/coachAuth";
import { CoachApiError } from "../api/coachApi";
import {
  checkoutRefusalCode,
  checkoutRefusalMessage,
} from "../api/coachCheckout";

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;
}
const res = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.test/");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signUpWithPassword", () => {
  const redirect = "https://site.test/coach/callback?next=join";

  it("asks GoTrue to confirm by email, returning to the coach sign-up", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(res(200, { id: "u1", identities: [{ id: "i" }] }));
    await expect(
      signUpWithPassword("e@x.co", "secret", redirect, fetchMock),
    ).resolves.toEqual({ kind: "confirm", mayAlreadyExist: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      `https://auth.test/auth/v1/signup?redirect_to=${encodeURIComponent(redirect)}`,
    );
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      email: "e@x.co",
      password: "secret",
    });
  });

  it("reads GoTrue's anti-enumeration answer as 'may already exist'", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(res(200, { user: { identities: [] } }));
    await expect(
      signUpWithPassword("e@x.co", "secret", redirect, fetchMock),
    ).resolves.toEqual({ kind: "confirm", mayAlreadyExist: true });
  });

  it("returns the session when the project needs no confirmation", async () => {
    const token = jwt({ exp: 99, email: "e@x.co" });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        res(200, { access_token: token, refresh_token: "rt" }),
      );
    await expect(
      signUpWithPassword("e@x.co", "secret", redirect, fetchMock),
    ).resolves.toEqual({
      kind: "signedIn",
      session: {
        accessToken: token,
        refreshToken: "rt",
        expiresAt: 99,
        email: "e@x.co",
      },
    });
  });

  it.each([
    ["weak_password", "password"],
    ["email_address_invalid", "email"],
    ["user_already_exists", "email"],
    ["over_email_send_rate_limit", null],
  ])("puts %s on %s", async (code, field) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(res(422, { error_code: code, msg: "GoTrue says no" }));
    const err = await signUpWithPassword(
      "e@x.co",
      "x",
      redirect,
      fetchMock,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CoachAuthError);
    expect((err as CoachAuthError).field).toBe(field);
    expect((err as CoachAuthError).message).toBe("GoTrue says no");
  });

  it("refuses when sign-in isn't configured", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    await expect(
      signUpWithPassword("e@x.co", "x", redirect, vi.fn()),
    ).rejects.toBeInstanceOf(CoachAuthError);
  });
});

describe("checkout refusals", () => {
  it.each([
    ["store_subscription", /change your plan in the Persistence app/],
    ["already_coach", /already on a coach plan/],
    ["active_subscription", /Contact support/],
    ["plan_unavailable", /can't be bought on the website/],
    ["email_not_verified", /Confirm your email/],
  ])("explains %s", (code, text) => {
    const e = new CoachApiError(409, { ok: false, error: code });
    expect(checkoutRefusalMessage(e)).toMatch(text);
    expect(checkoutRefusalCode(e)).toBe(code);
  });

  it("falls back for anything else, and says when offline", () => {
    expect(checkoutRefusalMessage(new Error("x"))).toMatch(/couldn't start/);
    expect(checkoutRefusalMessage(new CoachApiError(0, null, true))).toMatch(
      /offline/,
    );
    expect(checkoutRefusalCode(new Error("x"))).toBeNull();
  });
});
