import { t } from "@persistence/i18n";
import { decodeJwtPayload, supabaseConfig } from "@/admin/adminAuth";
import { clearAllEmailChoices } from "@/lib/emailChoice";

/**
 * Coach sign-in for the web workspace (PER-124). Same GoTrue magic-link flow
 * as the admin panel (`admin/adminAuth.ts`), plus email and password with a
 * password reset, as on the app (PER-162). Two differences from the admin
 * panel:
 *
 * - the session lives in `localStorage`, because coaches use the workspace
 *   every day and expect to stay signed in (the admin panel is per tab on
 *   purpose; this is not that panel);
 * - `create_user: false`, so only an existing Persistence account gets a link.
 *   Whether that account is a coach is decided by the API (`role`), never here.
 */

export interface CoachSession {
  accessToken: string;
  refreshToken: string | null;
  /** Unix seconds. */
  expiresAt: number;
  email: string | null;
}

export const COACH_SESSION_KEY = "persistence.coach.session";
const REFRESH_SKEW_S = 60;

export function sessionFromTokens(
  accessToken: string,
  refreshToken: string | null,
): CoachSession | null {
  const payload = decodeJwtPayload(accessToken);
  if (!payload) return null;
  return {
    accessToken,
    refreshToken,
    expiresAt: typeof payload.exp === "number" ? payload.exp : 0,
    email: typeof payload.email === "string" ? payload.email : null,
  };
}

/** Parse the implicit-flow callback hash (`#access_token=…`). */
export function parseCallbackHash(hash: string): {
  session: CoachSession | null;
  error: string | null;
  /** True for a password reset link (PER-162): set a new password next. */
  recovery: boolean;
  /**
   * True for a confirm-your-email link. The only sign-up that returns to the
   * coach callback is the coach sign-up, so this says where to go next on
   * any device, with nothing kept in the browser.
   */
  signup: boolean;
} {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const type = params.get("type");
  const kind = { recovery: type === "recovery", signup: type === "signup" };
  const error = params.get("error_description") ?? params.get("error");
  if (error) return { session: null, error, ...kind };
  const access = params.get("access_token");
  if (!access) {
    return {
      session: null,
      error: t("webCoach:auth.linkMissingToken"),
      ...kind,
    };
  }
  const session = sessionFromTokens(access, params.get("refresh_token"));
  return session
    ? { session, error: null, ...kind }
    : { session: null, error: t("webCoach:auth.linkUnreadable"), ...kind };
}

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadSession(): CoachSession | null {
  const raw = storage()?.getItem(COACH_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CoachSession;
    return typeof parsed.accessToken === "string" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: CoachSession | null): void {
  const s = storage();
  if (!s) return;
  if (session) s.setItem(COACH_SESSION_KEY, JSON.stringify(session));
  else s.removeItem(COACH_SESSION_KEY);
}

export function needsRefresh(
  session: CoachSession,
  nowS = Date.now() / 1000,
): boolean {
  return session.expiresAt - nowS < REFRESH_SKEW_S;
}

/** Send the magic link. Resolves on 2xx; throws a readable message otherwise. */
export async function sendMagicLink(
  email: string,
  redirectTo: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg) throw new Error(t("webCoach:auth.notSetUp"));
  const res = await fetchImpl(
    `${cfg.url}/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "POST",
      headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        create_user: false,
        options: { email_redirect_to: redirectTo },
      }),
    },
  );
  if (!res.ok) {
    throw new Error(
      res.status === 422 || res.status === 400
        ? t("webCoach:auth.linkNotSent")
        : t("webCoach:auth.signInFailedStatus", { status: res.status }),
    );
  }
}

// ─── Password sign in and reset (PER-162) ────────────────────────────────────
//
// The same GoTrue endpoints the app's supabase-js calls use
// (`signInWithPassword`, `resetPasswordForEmail`, `updateUser`), sent by hand
// like the magic link above, so the website needs no Supabase client.

/** Which sign-in field a refusal belongs on. */
export type CoachAuthField = "email" | "password";

/**
 * A refusal from GoTrue, with the field it belongs on (null: a banner). The
 * message is GoTrue's own text, which is what the app shows (supabase-js
 * `error.message`), e.g. "Invalid login credentials".
 */
export class CoachAuthError extends Error {
  readonly field: CoachAuthField | null;
  readonly code: string | null;
  constructor(
    message: string,
    field: CoachAuthField | null,
    code: string | null = null,
  ) {
    super(message);
    this.name = "CoachAuthError";
    this.field = field;
    this.code = code;
  }
}

const notSetUp = () => t("webCoach:auth.notSetUp");

/** GoTrue's error code and message, from either reply shape it uses. */
async function goTrueError(
  res: Response,
): Promise<{ code: string | null; message: string | null }> {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await res.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    // Not JSON: no code and no message.
  }
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  return {
    // Newer GoTrue: { error_code, msg }; older: { error, error_description }.
    code: text(body.error_code) ?? text(body.error),
    message:
      text(body.msg) ?? text(body.error_description) ?? text(body.message),
  };
}

/** GoTrue codes meaning the email and password don't match an account. */
const BAD_CREDENTIALS = new Set(["invalid_credentials", "invalid_grant"]);
/** GoTrue codes about a new password itself. */
const BAD_NEW_PASSWORD = new Set(["weak_password", "same_password"]);
/** GoTrue codes about the email address itself. */
const BAD_EMAIL = new Set(["email_address_invalid", "validation_failed"]);

/**
 * Sign in with email and password (the app's `signInWithPassword`). Returns
 * the session; a refusal throws `CoachAuthError` naming its field.
 */
export async function signInWithPassword(
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CoachSession> {
  const cfg = supabaseConfig();
  if (!cfg) throw new CoachAuthError(notSetUp(), null);
  const res = await fetchImpl(`${cfg.url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const { code, message } = await goTrueError(res);
    if (code && BAD_CREDENTIALS.has(code)) {
      throw new CoachAuthError(
        message ?? t("webCoach:auth.invalidCredentials"),
        "password",
        code,
      );
    }
    if (code === "email_not_confirmed" || (code && BAD_EMAIL.has(code))) {
      throw new CoachAuthError(
        message ?? t("webCoach:auth.signInFailed"),
        "email",
        code,
      );
    }
    throw new CoachAuthError(
      message ?? t("webCoach:auth.signInFailedStatus", { status: res.status }),
      null,
      code,
    );
  }
  const body = (await res.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
  };
  const session =
    typeof body.access_token === "string"
      ? sessionFromTokens(
          body.access_token,
          typeof body.refresh_token === "string" ? body.refresh_token : null,
        )
      : null;
  if (!session) throw new CoachAuthError(t("webCoach:auth.signInFailed"), null);
  return session;
}

/**
 * Send the password reset email (the app's `resetPasswordForEmail`). Its link
 * comes back to `redirectTo` with a recovery session in the hash.
 */
export async function sendPasswordReset(
  email: string,
  redirectTo: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg) throw new CoachAuthError(notSetUp(), null);
  const res = await fetchImpl(
    `${cfg.url}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "POST",
      headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    },
  );
  if (!res.ok) {
    const { code, message } = await goTrueError(res);
    throw new CoachAuthError(
      message ?? t("webCoach:auth.resetFailed"),
      code && BAD_EMAIL.has(code) ? "email" : null,
      code,
    );
  }
}

/** GoTrue codes meaning the email already has an account. */
const EMAIL_TAKEN = new Set(["user_already_exists", "email_exists"]);

/**
 * What creating an account came to. `confirm`: GoTrue sent a confirmation
 * email (its link comes back to `redirectTo` signed in). `mayAlreadyExist`
 * is GoTrue's anti-enumeration answer for an address that already has an
 * account, as the app reads it (no identities on the returned user).
 */
export type CoachSignUpResult =
  | { kind: "signedIn"; session: CoachSession }
  | { kind: "confirm"; mayAlreadyExist: boolean };

/**
 * Create an account with email and password (the app's `signUp`), for the
 * web coach sign-up. Sent by hand like the calls above.
 */
export async function signUpWithPassword(
  email: string,
  password: string,
  redirectTo: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CoachSignUpResult> {
  const cfg = supabaseConfig();
  if (!cfg) throw new CoachAuthError(notSetUp(), null);
  const res = await fetchImpl(
    `${cfg.url}/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: "POST",
      headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    },
  );
  if (!res.ok) {
    const { code, message } = await goTrueError(res);
    const field =
      code && BAD_NEW_PASSWORD.has(code)
        ? "password"
        : code && (BAD_EMAIL.has(code) || EMAIL_TAKEN.has(code))
          ? "email"
          : null;
    throw new CoachAuthError(
      message ?? t("webCoach:auth.signUpFailedStatus", { status: res.status }),
      field,
      code,
    );
  }
  const body = (await res.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    identities?: unknown;
    user?: { identities?: unknown };
  };
  if (typeof body.access_token === "string") {
    const session = sessionFromTokens(
      body.access_token,
      typeof body.refresh_token === "string" ? body.refresh_token : null,
    );
    if (session) return { kind: "signedIn", session };
  }
  const identities = body.identities ?? body.user?.identities;
  return {
    kind: "confirm",
    mayAlreadyExist: Array.isArray(identities) && identities.length === 0,
  };
}

/** Set a new password on the signed-in account (the app's `updateUser`). */
export async function updatePassword(
  accessToken: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg) throw new CoachAuthError(notSetUp(), null);
  const res = await fetchImpl(`${cfg.url}/auth/v1/user`, {
    method: "PUT",
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const { code, message } = await goTrueError(res);
    throw new CoachAuthError(
      message ?? t("webCoach:auth.newPasswordFailed"),
      code && BAD_NEW_PASSWORD.has(code) ? "password" : null,
      code,
    );
  }
}

/**
 * What a refresh attempt came to. Only `rejected` (GoTrue refused the refresh
 * token, or there isn't one) means the session is over; `unavailable` (no
 * network, a 5xx, a 429 rate limit, an odd reply) keeps it, so a laptop waking
 * before its Wi-Fi or a Supabase outage never signs the coach out.
 */
export type RefreshResult =
  | { kind: "ok"; session: CoachSession }
  | { kind: "rejected" }
  | { kind: "unavailable" };

export const REFRESH_TIMEOUT_MS = 10_000;

function refreshTimeout(): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" &&
    typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(REFRESH_TIMEOUT_MS)
    : undefined;
}

export async function refreshSession(
  session: CoachSession,
  fetchImpl: typeof fetch = fetch,
): Promise<RefreshResult> {
  const cfg = supabaseConfig();
  if (!session.refreshToken) return { kind: "rejected" };
  if (!cfg) return { kind: "unavailable" };
  try {
    const res = await fetchImpl(
      `${cfg.url}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refreshToken }),
        // Bounded: other calls share this request (see refreshStored), so a
        // stalled socket must not hold the whole tab. A timeout is
        // `unavailable` via the catch below.
        signal: refreshTimeout(),
      },
    );
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { kind: "rejected" };
    }
    if (!res.ok) return { kind: "unavailable" };
    const body = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
    };
    const next = body.access_token
      ? sessionFromTokens(
          body.access_token,
          body.refresh_token ?? session.refreshToken,
        )
      : null;
    return next ? { kind: "ok", session: next } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

/**
 * Save a refreshed session only if the stored one is still the session that
 * was refreshed. A refresh that finishes after Sign out (or after another tab
 * swapped the session) must not write a working token back to storage.
 */
export function saveRefreshed(
  refreshedFrom: CoachSession,
  next: CoachSession,
): boolean {
  if (loadSession()?.refreshToken !== refreshedFrom.refreshToken) return false;
  saveSession(next);
  return true;
}

export type StoredRefresh =
  | { kind: "ok"; session: CoachSession }
  | { kind: "signedOut" }
  | { kind: "unavailable" };

const inflight = new Map<string, Promise<RefreshResult>>();

/**
 * Refresh the stored session `current`, the one way every caller refreshes.
 *
 * - Calls in this tab that refresh the same refresh token share ONE request:
 *   focus refetches start several at once, and GoTrue rotates refresh tokens,
 *   so sending the same one twice can be treated as reuse.
 * - Another call or tab may already have swapped the session. Its stored
 *   session is used, never treated as a sign-out. Only an empty store (the
 *   coach signed out meanwhile) answers `signedOut`.
 * - A rejected refresh ends the session, unless the store already holds a
 *   newer session (another tab refreshed first; its token is used).
 */
export async function refreshStored(
  current: CoachSession,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredRefresh> {
  const tokenKey = current.refreshToken ?? "";
  let pending = inflight.get(tokenKey);
  if (!pending) {
    pending = refreshSession(current, fetchImpl).finally(() => {
      inflight.delete(tokenKey);
    });
    inflight.set(tokenKey, pending);
  }
  const result = await pending;
  if (result.kind === "unavailable") return result;
  if (result.kind === "ok" && saveRefreshed(current, result.session)) {
    return result;
  }
  const stored = loadSession();
  if (stored && stored.refreshToken !== current.refreshToken) {
    return { kind: "ok", session: stored };
  }
  if (result.kind === "ok") {
    // Same refresh token still stored means another call already saved this
    // very result; anything else is an empty store.
    return stored ? { kind: "ok", session: stored } : { kind: "signedOut" };
  }
  endSession();
  return { kind: "signedOut" };
}

// ─── Signed-out signal ───────────────────────────────────────────────────────

const signedOutListeners = new Set<() => void>();

/** Run `listener` whenever the session ends under the coach's feet. */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => {
    signedOutListeners.delete(listener);
  };
}

/** Clear the session and tell the workspace, which returns to sign-in. */
export function endSession(): void {
  saveSession(null);
  clearAllEmailChoices();
  for (const listener of [...signedOutListeners]) listener();
}

/**
 * The token to use now. Refreshes close to expiry and persists the result.
 * The session is only cleared when GoTrue rejects the refresh token. Offline,
 * or when the refresh can't get an answer, the current token is kept: the API
 * call then fails as offline (or as a 401, which signs out), not by wiping
 * storage.
 */
export async function getAccessToken(
  fetchImpl: typeof fetch = fetch,
  online: () => boolean = () => navigator.onLine,
): Promise<string | null> {
  const current = loadSession();
  if (!current) return null;
  if (!needsRefresh(current)) return current.accessToken;
  if (!online()) return current.accessToken;
  const result = await refreshStored(current, fetchImpl);
  if (result.kind === "ok") return result.session.accessToken;
  if (result.kind === "signedOut") return null;
  return current.accessToken;
}

export async function signOut(fetchImpl: typeof fetch = fetch): Promise<void> {
  const cfg = supabaseConfig();
  const current = loadSession();
  saveSession(null);
  clearAllEmailChoices();
  if (!cfg || !current) return;
  try {
    // scope=local ends only this browser's session. GoTrue's default (global)
    // revokes every session, including the coach's phone app.
    await fetchImpl(`${cfg.url}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${current.accessToken}`,
      },
    });
  } catch {
    // Signing out locally is what matters.
  }
}
