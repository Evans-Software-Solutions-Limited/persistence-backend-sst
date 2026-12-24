import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createClient,
  processLock,
  type SupabaseClient,
} from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { AppState } from "react-native";
import type {
  AuthChangeEvent,
  AuthPort,
  AuthSession,
  OAuthProvider,
} from "@/domain/ports/auth.port";
import { ok, fail, type Result, type AuthError } from "@/shared/errors";
import { t } from "@persistence/i18n";

/**
 * How long a token read may block an API request before we consider falling
 * back to the persisted session. Sits comfortably above a healthy refresh
 * round-trip and well below the 10s onboarding-read budget it fits inside.
 */
export const GET_ACCESS_TOKEN_TIMEOUT_MS = 3_000;

/**
 * The total budget when the persisted token is itself unusable.
 *
 * Falling back to an EXPIRED token is not a safe default: it earns a 401,
 * which `defaultQueryRetry` and `useCachedResource` both treat as
 * non-retryable, so a whole cold start's worth of requests would land in
 * terminal error states instead of retrying — and `useMySubscription` going
 * `isError` is what shows a paying user the free plan picker. A slow refresh
 * is worth waiting longer for than that; only a dead one is worth giving up
 * on.
 *
 * Kept deliberately tight. Callers that opt into a `timeoutMs` now arm their
 * AbortController BEFORE awaiting the token, so their budget governs this wait
 * rather than being added to it — but the many callers with no timeout at all
 * have only this bound standing between them and a hung refresh.
 */
export const GET_ACCESS_TOKEN_EXPIRED_TIMEOUT_MS = 6_000;

/**
 * Treat a persisted token expiring within this window as already unusable —
 * it would very likely expire in flight.
 */
const PERSISTED_TOKEN_EXPIRY_MARGIN_MS = 30_000;

/** `expiresAt` is a UNIX time in SECONDS, and 0 means "unknown" (not 1970). */
function isTokenStillUsable(expiresAt: number): boolean {
  if (!expiresAt) return false;
  return expiresAt * 1000 - Date.now() > PERSISTED_TOKEN_EXPIRY_MARGIN_MS;
}

/**
 * Resolve with whatever `promise` gives, or an unanswered result once
 * `deadlineMs` passes. Never rejects, and always clears its timer — the losing
 * side of the race is left to settle on its own.
 */
async function raceWithDeadline(
  promise: Promise<{ answered: boolean; token: string | null }>,
  deadlineMs: number,
): Promise<{ answered: boolean; token: string | null }> {
  let handle: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<{ answered: false; token: null }>((resolve) => {
    handle = setTimeout(
      () => resolve({ answered: false, token: null }),
      deadlineMs,
    );
  });
  try {
    return await Promise.race([promise, timedOut]);
  } finally {
    if (handle !== undefined) clearTimeout(handle);
  }
}

/**
 * Derive Supabase's default auth storage key (`sb-<project-ref>-auth-token`)
 * from the project URL. The project ref is the first hostname label of the
 * Supabase URL. We compute it ourselves and pass it to `createClient` as an
 * explicit `storageKey` — set to the SAME value supabase-js would default to,
 * so no already-signed-in user is stranded — so that `getPersistedSession()`
 * can read the stored session back by a key we know, without depending on
 * supabase-js's internal derivation. Falls back to the pre-namespacing legacy
 * key only if the URL is unparseable (should never happen: the constructor
 * throws on a missing URL before this runs).
 */
export function deriveAuthStorageKey(supabaseUrl: string): string {
  try {
    // Match supabase-js byte-for-byte: it derives the key from
    // `new URL(url).hostname.split(".")[0]` (SupabaseClient.ts). Reusing the
    // same primitive guarantees parity (host lower-casing, userinfo stripping,
    // port handling) so the pinned key can never diverge from the one existing
    // sessions were written under. `new URL` is always available here —
    // createClient relies on it too.
    const ref = new URL(supabaseUrl).hostname.split(".")[0];
    if (ref) return `sb-${ref}-auth-token`;
  } catch {
    // Unparseable URL — fall through to the legacy key.
  }
  return "supabase.auth.token";
}

/** The persisted session shape `mapSession` consumes. */
type StoredSupabaseSession = {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_at?: unknown;
  user?: { id?: unknown; email?: unknown };
};

/**
 * Unwrap the session object from the raw JSON persisted under the auth storage
 * key. supabase-js has stored it both as the bare `Session` and (in older
 * shapes) wrapped under `currentSession`/`session`, so accept either.
 */
function extractStoredSession(parsed: unknown): StoredSupabaseSession | null {
  if (parsed == null || typeof parsed !== "object") return null;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.access_token === "string") {
    return obj as StoredSupabaseSession;
  }
  const wrapped = obj.currentSession ?? obj.session;
  if (wrapped != null && typeof wrapped === "object") {
    return wrapped as StoredSupabaseSession;
  }
  return null;
}

const supabaseUrl =
  Constants.expoConfig?.extra?.supabaseUrl ??
  process.env.EXPO_PUBLIC_SUPABASE_URL ??
  "";

const supabaseAnonKey =
  Constants.expoConfig?.extra?.supabaseAnonKey ??
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  "";

/**
 * Per-provider OAuth query params forwarded to the upstream provider via
 * Supabase's `signInWithOAuth({ options: { queryParams } })`. Forces the
 * provider's account picker on every sign-in so that signing out and
 * back in lets the user choose a different account — without these
 * hints, the system browser's provider-side cookie was silently
 * re-authenticating the previously-signed-in account.
 *
 * - Google: `prompt=select_account` is the canonical hint.
 * - Facebook: `auth_type=reauthenticate` re-asks for credentials.
 * - Apple: no equivalent hint — Sign in with Apple handles account
 *   selection natively, so no params needed.
 */
const QUERY_PARAMS_BY_PROVIDER: Record<
  OAuthProvider,
  Record<string, string> | undefined
> = {
  google: { prompt: "select_account" },
  facebook: { auth_type: "reauthenticate" },
  apple: undefined,
};

/**
 * Supabase auth adapter implementing AuthPort.
 *
 * Used ONLY for authentication (session/token management).
 * All business data flows through the SST API adapter, not Supabase directly.
 */
export class SupabaseAuthAdapter implements AuthPort {
  private client: SupabaseClient;
  /**
   * The AsyncStorage key supabase-js persists the session under. Held so
   * `getPersistedSession()` can read the stored session back with no network.
   */
  private readonly storageKey: string;
  private appStateSubscription: ReturnType<
    typeof AppState.addEventListener
  > | null = null;

  constructor() {
    if (!supabaseUrl || !supabaseAnonKey) {
      console.error(
        "[SupabaseAuthAdapter] Missing config — URL:",
        supabaseUrl ? "set" : "MISSING",
        "Key:",
        supabaseAnonKey ? "set" : "MISSING",
      );
      throw new Error(
        "Missing Supabase configuration: EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY must be set",
      );
    }

    this.storageKey = deriveAuthStorageKey(supabaseUrl);

    this.client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        // Pinned to the value supabase-js would otherwise derive itself, so
        // `getPersistedSession()` can read the session back by a known key.
        // Identical to the historical default — does not strand existing
        // signed-in users on upgrade.
        storageKey: this.storageKey,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        lock: processLock,
      },
    });

    // Keep the session alive when the app is foregrounded
    this.appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void this.client.auth.startAutoRefresh();
      } else {
        void this.client.auth.stopAutoRefresh();
      }
    });
  }

  /**
   * Clean up the AppState listener. Call when the adapter is being discarded
   * (e.g. in a useEffect cleanup or on hot reload).
   */
  destroy(): void {
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
  }

  async signInWithEmail(
    email: string,
    password: string,
  ): Promise<Result<AuthSession, AuthError>> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return fail({
        kind: "auth",
        code: "invalid_credentials",
        message: error.message,
      });
    }
    return ok(this.mapSession(data.session));
  }

  async signUpWithEmail(
    email: string,
    password: string,
  ): Promise<Result<AuthSession, AuthError>> {
    const { data, error } = await this.client.auth.signUp({ email, password });
    if (error) {
      const code = error.message.includes("already registered")
        ? "email_taken"
        : "unknown";
      return fail({ kind: "auth", code, message: error.message });
    }
    if (!data.session) {
      // Supabase returns NO session for two very different outcomes, and used to
      // be collapsed into one message here:
      //
      //   a) a genuinely new sign-up awaiting email confirmation — an email IS
      //      sent; and
      //   b) an email that already has a CONFIRMED user. Supabase sends NOTHING
      //      and returns an obfuscated user with an EMPTY `identities` array, to
      //      avoid confirming to an attacker that the address is registered.
      //
      // Telling (b) to "check your email" is a dead end: no email ever arrives.
      // It bites any returning user who taps Sign up instead of Sign in, and it
      // is especially easy to hit after account deletion — a soft-deleted
      // account keeps its `auth.users` row until the 30-day purge, so it still
      // reads as registered while the app's own row is gone.
      //
      // ⚠ The empty-`identities` signal depends on the project's
      // email-enumeration-protection setting, and has NOT been verified against
      // a live Supabase project. It is therefore treated as a HINT that only
      // changes the copy — `email_may_already_exist` is non-fatal and still
      // reports confirmation-pending upstream, so a false positive shows
      // slightly-wrong wording and a false negative restores today's behaviour.
      // Neither can block a real registration.
      // Only an EXPLICITLY EMPTY array counts. A missing `identities` is not
      // evidence of anything — older/other response shapes simply omit it — and
      // treating absence as "already registered" would misread a genuinely new
      // sign-up. `Array.isArray` keeps the hint conservative in the one direction
      // that matters.
      const looksAlreadyRegistered =
        data.user != null &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0;
      if (looksAlreadyRegistered) {
        return fail({
          kind: "auth",
          code: "email_may_already_exist",
          message: t("account:auth.error.exists"),
        });
      }
      // Email confirmation required — distinct code so callers can show
      // a "check your email" message rather than a generic error banner
      return fail({
        kind: "auth",
        code: "email_confirmation_required",
        message: t("account:auth.error.confirm"),
      });
    }
    return ok(this.mapSession(data.session));
  }

  async signInWithOAuth(
    provider: OAuthProvider,
  ): Promise<Result<AuthSession, AuthError>> {
    try {
      // Linking.createURL handles both Expo Go (exp://) and production (persistencemobile://)
      const redirectUrl = Linking.createURL("auth/callback");

      // `prompt=select_account` (Google) / `auth_type=reauthenticate`
      // (Facebook) tells the provider to show the account picker on
      // every sign-in instead of silently re-using the cached login.
      // Without this, after Supabase sign-out the system browser's
      // provider-side cookie was still valid → the next OAuth start
      // logged the user back into the same account with no picker.
      const queryParams = QUERY_PARAMS_BY_PROVIDER[provider];

      const { data, error } = await this.client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
          queryParams,
        },
      });

      if (error || !data.url) {
        return fail({
          kind: "auth",
          code: "unknown",
          message: error?.message ?? t("account:auth.error.start"),
        });
      }

      // `preferEphemeralSession: true` runs the auth web view in an
      // isolated cookie jar. Belt-and-braces with `prompt=select_account`
      // — even if the provider ignores the prompt hint, an ephemeral
      // session means no cached cookies to silently re-auth against.
      // iOS only; Android `WebBrowser.openAuthSessionAsync` ignores it.
      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectUrl,
        { preferEphemeralSession: true },
      );

      if (result.type !== "success") {
        return fail({
          kind: "auth",
          code: "unknown",
          message: t("account:auth.error.cancelled"),
        });
      }

      // Supabase returns tokens in the URL hash fragment OR as query params
      const url = result.url;
      const params = this.extractOAuthParams(url);

      if (!params.accessToken || !params.refreshToken) {
        return fail({
          kind: "auth",
          code: "unknown",
          message: t("account:auth.error.noTokens"),
        });
      }

      const { data: sessionData, error: sessionError } =
        await this.client.auth.setSession({
          access_token: params.accessToken,
          refresh_token: params.refreshToken,
        });

      if (sessionError || !sessionData.session) {
        return fail({
          kind: "auth",
          code: "unknown",
          message: sessionError?.message ?? t("account:auth.error.session"),
        });
      }

      return ok(this.mapSession(sessionData.session));
    } catch (err) {
      return fail({
        kind: "auth",
        code: "unknown",
        message:
          err instanceof Error ? err.message : t("account:auth.error.failed"),
      });
    }
  }

  async signInWithApple(): Promise<Result<AuthSession, AuthError>> {
    try {
      // Native Apple sheet (Face ID / Hide My Email). FULL_NAME + EMAIL
      // are only returned on the *first* authorization for this app.
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        return fail({
          kind: "auth",
          code: "unknown",
          message: t("account:auth.error.appleToken"),
        });
      }

      // Exchange the Apple identity token for a Supabase session. Requires
      // the Apple provider enabled in Supabase with this app's bundle ID
      // registered under "Client IDs" (see auth-apple Supabase docs).
      const { data, error } = await this.client.auth.signInWithIdToken({
        provider: "apple",
        token: credential.identityToken,
      });

      if (error || !data.session) {
        return fail({
          kind: "auth",
          code: "unknown",
          message: error?.message ?? t("account:auth.error.appleFailed"),
        });
      }

      // Apple only sends the full name on the first sign-in and it is NOT
      // in the identity token's claims, so Supabase can't populate it for
      // us. Persist it to user metadata when present (best-effort — never
      // fail the sign-in if the metadata write fails).
      if (credential.fullName) {
        const { givenName, middleName, familyName } = credential.fullName;
        const fullName = [givenName, middleName, familyName]
          .filter(Boolean)
          .join(" ")
          .trim();
        if (fullName) {
          try {
            await this.client.auth.updateUser({
              data: {
                full_name: fullName,
                given_name: givenName ?? undefined,
                family_name: familyName ?? undefined,
              },
            });
          } catch {
            // Best-effort metadata write; the user is already signed in.
          }
        }
      }

      return ok(this.mapSession(data.session));
    } catch (err) {
      // User dismissed the native sheet — not a real failure. Surface a
      // distinct code so callers can treat it as a silent no-op.
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: string }).code === "ERR_REQUEST_CANCELED"
      ) {
        return fail({
          kind: "auth",
          code: "cancelled",
          message: t("account:auth.error.appleCancelled"),
        });
      }
      return fail({
        kind: "auth",
        code: "unknown",
        message:
          err instanceof Error
            ? err.message
            : t("account:auth.error.appleSignIn"),
      });
    }
  }

  /**
   * Extract access_token and refresh_token from the OAuth redirect URL.
   * Supabase may place them in the hash fragment (#) or query string (?).
   */
  private extractOAuthParams(url: string): {
    accessToken: string | null;
    refreshToken: string | null;
  } {
    // Try hash fragment first (most common with Supabase)
    if (url.includes("#")) {
      const hash = url.split("#")[1];
      const params = new URLSearchParams(hash);
      const accessToken = params.get("access_token");
      const refreshToken = params.get("refresh_token");
      if (accessToken && refreshToken) {
        return { accessToken, refreshToken };
      }
    }

    // Fall back to query params
    const queryStart = url.indexOf("?");
    if (queryStart !== -1) {
      const params = new URLSearchParams(url.substring(queryStart + 1));
      return {
        accessToken: params.get("access_token"),
        refreshToken: params.get("refresh_token"),
      };
    }

    return { accessToken: null, refreshToken: null };
  }

  /**
   * Clear the locally-persisted session WITHOUT a network revoke call.
   *
   * Backend-fingerprint auto-wipe (providers.tsx): when the SQLite cache
   * detects it was populated against a different backend project, we drop
   * the local session so the user re-authenticates against the new backend.
   * `scope: "local"` clears the on-device tokens only — no network revoke
   * (the old session belongs to a *different* project; revoking against the
   * current one would 401 or no-op).
   *
   * NOTE: supabase-js namespaces its auth storage key by project ref
   * (`sb-<ref>-auth-token`). So when the compiled Supabase URL changes, the
   * newly-constructed client already reads a *different* (empty) key and the
   * user is effectively logged out regardless — this call is belt-and-braces
   * (and clears the current key cleanly). A prior project's key is left
   * orphaned in AsyncStorage, but its token is useless, so that's harmless.
   *
   * Wrapped in try/catch: a stale/invalid session may error internally, but
   * the local clear must always happen — this method never throws.
   */
  async clearLocalSession(): Promise<void> {
    try {
      await this.client.auth.signOut({ scope: "local" });
    } catch (err) {
      console.error("[SupabaseAuthAdapter] clearLocalSession failed:", err);
    }
  }

  async signOut(): Promise<Result<void, AuthError>> {
    const { error } = await this.client.auth.signOut();
    if (error) {
      // The global (network) revoke failed — commonly because the device is
      // offline, which is exactly when a user gets stuck and reaches for "Sign
      // out". The revoke may have left the on-device token in place, so fall
      // back to a local-scope clear (no network): it drops the persisted
      // session and fires SIGNED_OUT so `AuthGate` still redirects to sign-in.
      // Best-effort — never let this mask the original error.
      await this.client.auth.signOut({ scope: "local" }).catch(() => {});
      return fail({ kind: "auth", code: "unknown", message: error.message });
    }
    return ok(undefined);
  }

  async setSessionFromTokens(
    accessToken: string,
    refreshToken: string,
  ): Promise<Result<AuthSession, AuthError>> {
    try {
      const { data, error } = await this.client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error || !data.session) {
        // Expired/already-used confirmation link, or a malformed token — the
        // callback screen maps any failure to a bounce back to sign-in.
        return fail({
          kind: "auth",
          code: "token_expired",
          message: error?.message ?? t("account:auth.error.sessionLink"),
        });
      }
      return ok(this.mapSession(data.session));
    } catch (err) {
      // Never throw — the callback screen awaits a Result and would otherwise
      // strand the user on the loader (mirrors signInWithApple/OAuth catches).
      return fail({
        kind: "auth",
        code: "token_expired",
        message:
          err instanceof Error ? err.message : t("account:auth.error.session"),
      });
    }
  }

  async getSession(): Promise<Result<AuthSession | null, AuthError>> {
    const {
      data: { session },
      error,
    } = await this.client.auth.getSession();
    if (error) {
      return fail({
        kind: "auth",
        code: "token_expired",
        message: error.message,
      });
    }
    return ok(session ? this.mapSession(session) : null);
  }

  /**
   * Read the on-device session straight from AsyncStorage — no network, no
   * token refresh. This is the offline-first bootstrap fallback: when
   * `getSession()` can't reach the network to refresh an expired access token,
   * the stored session's refresh token is still good, so we keep the user
   * signed in locally from this. supabase-js leaves the stored session in
   * place on a *retryable* (network) refresh failure and only clears it on a
   * genuine revocation (which also fires `SIGNED_OUT`), so reading it here is
   * safe — a truly signed-out user has no stored session to return.
   *
   * Tolerant of both the bare `Session` shape supabase-js persists and a
   * `{ currentSession }`/`{ session }` wrapper, and returns `null` (never
   * throws) on any missing field or parse error.
   */
  async getPersistedSession(): Promise<AuthSession | null> {
    try {
      const raw = await AsyncStorage.getItem(this.storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      const session = extractStoredSession(parsed);
      if (
        !session ||
        typeof session.access_token !== "string" ||
        typeof session.refresh_token !== "string" ||
        typeof session.user?.id !== "string"
      ) {
        return null;
      }
      return this.mapSession(
        session as {
          access_token: string;
          refresh_token: string;
          user: { id: string; email?: string };
          expires_at?: number;
        },
      );
    } catch (err) {
      console.error("[SupabaseAuthAdapter] getPersistedSession failed:", err);
      return null;
    }
  }

  onAuthStateChange(
    callback: (session: AuthSession | null, event: AuthChangeEvent) => void,
  ): () => void {
    const {
      data: { subscription },
    } = this.client.auth.onAuthStateChange((event, session) => {
      callback(
        session ? this.mapSession(session) : null,
        event as AuthChangeEvent,
      );
    });
    return () => subscription.unsubscribe();
  }

  async resetPassword(email: string): Promise<Result<void, AuthError>> {
    const { error } = await this.client.auth.resetPasswordForEmail(email);
    if (error) {
      return fail({ kind: "auth", code: "unknown", message: error.message });
    }
    return ok(undefined);
  }

  async updatePassword(newPassword: string): Promise<Result<void, AuthError>> {
    try {
      const { error } = await this.client.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        return fail({ kind: "auth", code: "unknown", message: error.message });
      }
      return ok(undefined);
    } catch (err) {
      // Never throw — the set-new-password screen awaits a Result.
      return fail({
        kind: "auth",
        code: "unknown",
        message:
          err instanceof Error ? err.message : t("account:auth.error.password"),
      });
    }
  }

  async refreshSession(): Promise<Result<AuthSession, AuthError>> {
    const { data, error } = await this.client.auth.refreshSession();
    if (error || !data.session) {
      return fail({
        kind: "auth",
        code: "token_expired",
        message: error?.message ?? t("account:auth.error.noSession"),
      });
    }
    return ok(this.mapSession(data.session));
  }

  /**
   * The bearer token every API request awaits, so it must never hang.
   *
   * `getSession()` refreshes over the network whenever the token is inside
   * supabase's 90s expiry margin, is serialized behind the global auth lock,
   * and carries no timeout of its own. On a captive portal or a dead network
   * that refresh `fetch` never settles, so the lock is never released and
   * every request in the app queues behind a promise that will not resolve —
   * which is what stranded the boot gate on an infinite spinner.
   *
   * Bound it, and fall back to the token supabase has already persisted. A
   * slightly stale JWT that earns a 401 is a far better outcome than a
   * request that never returns: a 401 is a `Result` the caller can handle,
   * and offline callers read through the SQLite cache anyway.
   */
  async getAccessToken(): Promise<string | null> {
    // `answered` distinguishes "the session read gave us a verdict" from
    // "it never did". A resolved `null` IS a verdict — the user is signed out —
    // and must not be papered over with a persisted token, so it cannot be
    // collapsed into the same shape as a timeout.
    const live = this.client.auth
      .getSession()
      .then(({ data: { session } }) => ({
        answered: true as const,
        token: session?.access_token ?? null,
      }))
      .catch(() => ({ answered: false as const, token: null }));

    const first = await raceWithDeadline(live, GET_ACCESS_TOKEN_TIMEOUT_MS);
    if (first.answered) return first.token;

    // A still-valid persisted token is a genuinely good answer: it works, and
    // it unblocks every request queued behind the auth lock immediately.
    const persisted = await this.getPersistedSession();
    if (persisted !== null && isTokenStillUsable(persisted.expiresAt)) {
      return persisted.accessToken;
    }

    // Nothing usable on disk, so the only good outcome left is the live
    // refresh actually landing. Keep waiting for it rather than firing off a
    // token we know is dead.
    const second = await raceWithDeadline(
      live,
      GET_ACCESS_TOKEN_EXPIRED_TIMEOUT_MS - GET_ACCESS_TOKEN_TIMEOUT_MS,
    );
    if (second.answered) return second.token;

    // Last resort. An expired token earns a 401, but that is still a `Result`
    // the caller can act on, unlike a request that never returns.
    return persisted?.accessToken ?? null;
  }

  private mapSession(session: {
    access_token: string;
    refresh_token: string;
    user: { id: string; email?: string };
    expires_at?: number;
  }): AuthSession {
    return {
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
      userId: session.user.id,
      email: session.user.email ?? "",
      expiresAt: session.expires_at ?? 0,
    };
  }
}
