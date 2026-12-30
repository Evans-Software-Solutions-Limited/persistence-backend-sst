import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CoachAuthError,
  parseCallbackHash,
  sendPasswordReset,
  signInWithPassword,
  updatePassword,
} from "../api/coachAuth";

/** PER-162: the GoTrue calls behind password sign in and reset. */

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;
}

function res(status: number, body?: unknown) {
  return new Response(body === undefined ? "not json" : JSON.stringify(body), {
    status,
  });
}

async function refusal(p: Promise<unknown>): Promise<CoachAuthError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof CoachAuthError) return e;
    throw e;
  }
  throw new Error("expected a refusal");
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.test/");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signInWithPassword", () => {
  it("uses GoTrue's password grant and returns the session", async () => {
    const token = jwt({ exp: 123, email: "e@x.co" });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        res(200, { access_token: token, refresh_token: "rt" }),
      );
    const session = await signInWithPassword("e@x.co", "pw", fetchMock);
    expect(session).toEqual({
      accessToken: token,
      refreshToken: "rt",
      expiresAt: 123,
      email: "e@x.co",
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://auth.test/auth/v1/token?grant_type=password");
    expect(init.method).toBe("POST");
    expect(init.headers.apikey).toBe("anon");
    expect(JSON.parse(init.body)).toEqual({ email: "e@x.co", password: "pw" });
  });

  it("puts a wrong password on the password field, in either reply shape", async () => {
    const current = await refusal(
      signInWithPassword(
        "e",
        "bad",
        vi.fn().mockResolvedValue(
          res(400, {
            code: 400,
            error_code: "invalid_credentials",
            msg: "Invalid login credentials",
          }),
        ),
      ),
    );
    expect(current).toMatchObject({
      message: "Invalid login credentials",
      field: "password",
      code: "invalid_credentials",
    });
    const older = await refusal(
      signInWithPassword(
        "e",
        "bad",
        vi.fn().mockResolvedValue(res(400, { error: "invalid_grant" })),
      ),
    );
    expect(older).toMatchObject({
      message: "Invalid login credentials",
      field: "password",
    });
  });

  it("puts an unconfirmed or invalid email on the email field", async () => {
    const unconfirmed = await refusal(
      signInWithPassword(
        "e",
        "pw",
        vi.fn().mockResolvedValue(
          res(400, {
            error_code: "email_not_confirmed",
            msg: "Email not confirmed",
          }),
        ),
      ),
    );
    expect(unconfirmed).toMatchObject({
      message: "Email not confirmed",
      field: "email",
    });
    const invalid = await refusal(
      signInWithPassword(
        "e",
        "pw",
        vi
          .fn()
          .mockResolvedValue(res(400, { error_code: "validation_failed" })),
      ),
    );
    expect(invalid).toMatchObject({
      message: "Sign in failed",
      field: "email",
    });
  });

  it("anything else is a banner with GoTrue's words, or the status", async () => {
    const limited = await refusal(
      signInWithPassword(
        "e",
        "pw",
        vi.fn().mockResolvedValue(
          res(429, {
            error_code: "over_request_rate_limit",
            msg: "Request rate limit reached",
          }),
        ),
      ),
    );
    expect(limited).toMatchObject({
      message: "Request rate limit reached",
      field: null,
    });
    const broken = await refusal(
      signInWithPassword("e", "pw", vi.fn().mockResolvedValue(res(502))),
    );
    expect(broken).toMatchObject({
      message: "Sign-in failed (502)",
      field: null,
      code: null,
    });
    const odd = await refusal(
      signInWithPassword(
        "e",
        "pw",
        vi.fn().mockResolvedValue(res(200, { access_token: "not-a-jwt" })),
      ),
    );
    expect(odd).toMatchObject({ message: "Sign in failed", field: null });
    const empty = await refusal(
      signInWithPassword("e", "pw", vi.fn().mockResolvedValue(res(200, {}))),
    );
    expect(empty.message).toBe("Sign in failed");
  });

  it("keeps no refresh token it wasn't given", async () => {
    const token = jwt({ exp: 1 });
    const session = await signInWithPassword(
      "e",
      "pw",
      vi.fn().mockResolvedValue(res(200, { access_token: token })),
    );
    expect(session.refreshToken).toBeNull();
  });
});

describe("sendPasswordReset", () => {
  it("asks GoTrue for a recovery email that returns to the callback", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(200, {}));
    await sendPasswordReset("e@x.co", "https://site/coach/callback", fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "https://auth.test/auth/v1/recover?redirect_to=https%3A%2F%2Fsite%2Fcoach%2Fcallback",
    );
    expect(JSON.parse(init.body)).toEqual({ email: "e@x.co" });
  });

  it("maps refusals onto the email field or a banner", async () => {
    expect(
      await refusal(
        sendPasswordReset(
          "e",
          "r",
          vi.fn().mockResolvedValue(
            res(400, {
              error_code: "email_address_invalid",
              msg: "Email address is invalid",
            }),
          ),
        ),
      ),
    ).toMatchObject({ field: "email", message: "Email address is invalid" });
    expect(
      await refusal(
        sendPasswordReset("e", "r", vi.fn().mockResolvedValue(res(500))),
      ),
    ).toMatchObject({ field: null, message: "Failed to send reset link" });
  });
});

describe("updatePassword", () => {
  it("sets the password on the signed-in account", async () => {
    const fetchMock = vi.fn().mockResolvedValue(res(200, {}));
    await updatePassword("at", "newpass1", fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://auth.test/auth/v1/user");
    expect(init.method).toBe("PUT");
    expect(init.headers.Authorization).toBe("Bearer at");
    expect(JSON.parse(init.body)).toEqual({ password: "newpass1" });
  });

  it("puts a weak or reused password on its field", async () => {
    for (const code of ["weak_password", "same_password"]) {
      expect(
        await refusal(
          updatePassword(
            "at",
            "pw",
            vi
              .fn()
              .mockResolvedValue(
                res(422, { error_code: code, msg: `GoTrue says ${code}` }),
              ),
          ),
        ),
      ).toMatchObject({ field: "password", message: `GoTrue says ${code}` });
    }
    expect(
      await refusal(
        updatePassword("at", "pw", vi.fn().mockResolvedValue(res(401))),
      ),
    ).toMatchObject({ field: null, message: "Failed to set new password" });
  });
});

it("every call refuses when sign-in isn't set up", async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "");
  const fetchMock = vi.fn();
  for (const call of [
    signInWithPassword("e", "p", fetchMock),
    sendPasswordReset("e", "r", fetchMock),
    updatePassword("t", "p", fetchMock),
  ]) {
    expect((await refusal(call)).message).toMatch(/isn't set up/);
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

it("tells a password reset link from a magic link", () => {
  const token = jwt({ exp: 9 });
  expect(
    parseCallbackHash(`#access_token=${token}&type=recovery`).recovery,
  ).toBe(true);
  expect(
    parseCallbackHash(`#access_token=${token}&type=magiclink`).recovery,
  ).toBe(false);
  expect(parseCallbackHash("#error_description=Expired&type=recovery")).toEqual(
    { session: null, error: "Expired", recovery: true, signup: false },
  );
});
