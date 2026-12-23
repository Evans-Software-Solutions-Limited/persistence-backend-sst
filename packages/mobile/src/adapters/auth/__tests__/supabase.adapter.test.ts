/**
 * Supabase auth adapter tests.
 *
 * These test the SupabaseAuthAdapter against a mocked Supabase client.
 * They verify that each AuthPort method correctly delegates to the
 * Supabase SDK and maps responses into our Result<T, AuthError> types.
 */

// --- Native module mocks (must be before any imports that touch them) ---
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
    multiGet: jest.fn(),
    multiSet: jest.fn(),
    multiRemove: jest.fn(),
    clear: jest.fn(),
  },
}));

// --- Supabase client mock ---
const mockSignInWithPassword = jest.fn();
const mockSignUp = jest.fn();
const mockSignInWithOAuth = jest.fn();
const mockSignOut = jest.fn();
const mockGetSession = jest.fn();
const mockOnAuthStateChange = jest.fn();
const mockResetPasswordForEmail = jest.fn();
const mockRefreshSession = jest.fn();
const mockSetSession = jest.fn();
const mockSignInWithIdToken = jest.fn();
const mockUpdateUser = jest.fn();
const mockStartAutoRefresh = jest.fn();
const mockStopAutoRefresh = jest.fn();

jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signUp: mockSignUp,
      signInWithOAuth: mockSignInWithOAuth,
      signInWithIdToken: mockSignInWithIdToken,
      updateUser: mockUpdateUser,
      signOut: mockSignOut,
      getSession: mockGetSession,
      onAuthStateChange: mockOnAuthStateChange,
      resetPasswordForEmail: mockResetPasswordForEmail,
      refreshSession: mockRefreshSession,
      setSession: mockSetSession,
      startAutoRefresh: mockStartAutoRefresh,
      stopAutoRefresh: mockStopAutoRefresh,
    },
  }),
  processLock: jest.fn(),
}));

jest.mock("expo-apple-authentication", () => ({
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));

jest.mock("expo-constants", () => ({
  expoConfig: {
    extra: {
      supabaseUrl: "https://test.supabase.co",
      supabaseAnonKey: "test-anon-key",
    },
  },
}));

jest.mock("expo-linking", () => ({
  createURL: jest.fn((path: string) => `persistencemobile://${path}`),
}));

jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: jest.fn(),
}));

// eslint-disable-next-line import/first
import * as WebBrowser from "expo-web-browser";
// eslint-disable-next-line import/first
import * as AppleAuthentication from "expo-apple-authentication";
// eslint-disable-next-line import/first
import AsyncStorage from "@react-native-async-storage/async-storage";
// eslint-disable-next-line import/first
import { AppState } from "react-native";
// eslint-disable-next-line import/first
import {
  SupabaseAuthAdapter,
  deriveAuthStorageKey,
  GET_ACCESS_TOKEN_TIMEOUT_MS,
  GET_ACCESS_TOKEN_EXPIRED_TIMEOUT_MS,
} from "../supabase.adapter";

const MOCK_SUPABASE_SESSION = {
  access_token: "access-123",
  refresh_token: "refresh-456",
  user: { id: "user-789", email: "test@example.com" },
  expires_at: 1700000000,
};

const EXPECTED_AUTH_SESSION = {
  accessToken: "access-123",
  refreshToken: "refresh-456",
  userId: "user-789",
  email: "test@example.com",
  expiresAt: 1700000000,
};

describe("SupabaseAuthAdapter", () => {
  let adapter: SupabaseAuthAdapter;

  beforeEach(() => {
    jest.clearAllMocks();
    // Default: onAuthStateChange returns a subscription
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: jest.fn() } },
    });
    adapter = new SupabaseAuthAdapter();
  });

  afterEach(() => {
    adapter.destroy();
  });

  // -- signInWithEmail --

  describe("signInWithEmail", () => {
    it("returns mapped session on success", async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const result = await adapter.signInWithEmail("test@example.com", "pass");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toEqual(EXPECTED_AUTH_SESSION);
      }
      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: "test@example.com",
        password: "pass",
      });
    });

    it("returns invalid_credentials error on failure", async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { session: null },
        error: { message: "Invalid login credentials" },
      });

      const result = await adapter.signInWithEmail("bad@email.com", "wrong");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe("auth");
        expect(result.error.code).toBe("invalid_credentials");
        expect(result.error.message).toBe("Invalid login credentials");
      }
    });
  });

  // -- signUpWithEmail --

  describe("signUpWithEmail", () => {
    it("returns session when auto-confirmed", async () => {
      mockSignUp.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const result = await adapter.signUpWithEmail("new@user.com", "pass123");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.userId).toBe("user-789");
      }
    });

    it("returns email_confirmation_required when no session returned", async () => {
      mockSignUp.mockResolvedValue({
        data: { session: null, user: { id: "pending-user" } },
        error: null,
      });

      const result = await adapter.signUpWithEmail("new@user.com", "pass123");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("email_confirmation_required");
      }
    });

    it("keeps email_confirmation_required when identities is present (real new user)", async () => {
      mockSignUp.mockResolvedValue({
        data: {
          session: null,
          user: { id: "pending-user", identities: [{ id: "i-1" }] },
        },
        error: null,
      });

      const result = await adapter.signUpWithEmail("new@user.com", "pass123");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("email_confirmation_required");
      }
    });

    // Supabase's anti-enumeration response for an address that already has a
    // confirmed user: no session, no email sent, and an EMPTY identities array.
    // Reporting "check your email" here is a dead end — nothing ever arrives.
    it("flags email_may_already_exist when identities is an empty array", async () => {
      mockSignUp.mockResolvedValue({
        data: { session: null, user: { id: "obfuscated", identities: [] } },
        error: null,
      });

      const result = await adapter.signUpWithEmail("taken@user.com", "pass123");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("email_may_already_exist");
        expect(result.error.message).toMatch(/sign in/i);
        expect(result.error.message).toMatch(/30 days/);
      }
    });

    it("returns email_taken when user already registered", async () => {
      mockSignUp.mockResolvedValue({
        data: {},
        error: { message: "User already registered" },
      });

      const result = await adapter.signUpWithEmail("taken@user.com", "pass");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("email_taken");
      }
    });

    it("returns unknown error for other failures", async () => {
      mockSignUp.mockResolvedValue({
        data: {},
        error: { message: "Rate limit exceeded" },
      });

      const result = await adapter.signUpWithEmail("user@test.com", "pass");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("unknown");
      }
    });
  });

  // -- signInWithOAuth --

  describe("signInWithOAuth", () => {
    it("returns session after successful OAuth flow with hash params", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth/v1/authorize?provider=google" },
        error: null,
      });

      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "success",
        url: "persistencemobile://auth/callback#access_token=oauth-access&refresh_token=oauth-refresh",
      });

      mockSetSession.mockResolvedValue({
        data: {
          session: {
            ...MOCK_SUPABASE_SESSION,
            access_token: "oauth-access",
            refresh_token: "oauth-refresh",
          },
        },
        error: null,
      });

      const result = await adapter.signInWithOAuth("google");

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.accessToken).toBe("oauth-access");
      }
      expect(mockSetSession).toHaveBeenCalledWith({
        access_token: "oauth-access",
        refresh_token: "oauth-refresh",
      });
    });

    it("extracts tokens from query params as fallback", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });

      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "success",
        url: "persistencemobile://auth/callback?access_token=query-access&refresh_token=query-refresh",
      });

      mockSetSession.mockResolvedValue({
        data: {
          session: {
            ...MOCK_SUPABASE_SESSION,
            access_token: "query-access",
            refresh_token: "query-refresh",
          },
        },
        error: null,
      });

      const result = await adapter.signInWithOAuth("google");

      expect(result.ok).toBe(true);
      expect(mockSetSession).toHaveBeenCalledWith({
        access_token: "query-access",
        refresh_token: "query-refresh",
      });
    });

    it("returns error when user cancels OAuth", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });

      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "cancel",
      });

      const result = await adapter.signInWithOAuth("google");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toContain("cancelled");
      }
    });

    it("returns error when no tokens in redirect URL", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });

      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "success",
        url: "persistencemobile://auth/callback",
      });

      const result = await adapter.signInWithOAuth("apple");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toContain("No tokens");
      }
    });

    it("returns error when OAuth initiation fails", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: null },
        error: { message: "Provider not enabled" },
      });

      const result = await adapter.signInWithOAuth("facebook");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toBe("Provider not enabled");
      }
    });

    it("forwards prompt=select_account to Google so the account picker shows on every sign-in", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });
      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "cancel",
      });

      await adapter.signInWithOAuth("google");

      expect(mockSignInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "google",
          options: expect.objectContaining({
            queryParams: { prompt: "select_account" },
          }),
        }),
      );
    });

    it("forwards auth_type=reauthenticate to Facebook for the same reason", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });
      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "cancel",
      });

      await adapter.signInWithOAuth("facebook");

      expect(mockSignInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "facebook",
          options: expect.objectContaining({
            queryParams: { auth_type: "reauthenticate" },
          }),
        }),
      );
    });

    it("omits queryParams for Apple (provider has no equivalent hint)", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });
      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "cancel",
      });

      await adapter.signInWithOAuth("apple");

      expect(mockSignInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: "apple",
          options: expect.objectContaining({ queryParams: undefined }),
        }),
      );
    });

    it("opens the auth web view with preferEphemeralSession=true so the system browser's provider cookie can't silently re-auth", async () => {
      mockSignInWithOAuth.mockResolvedValue({
        data: { url: "https://supabase.co/auth" },
        error: null,
      });
      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
        type: "cancel",
      });

      await adapter.signInWithOAuth("google");

      expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
        "https://supabase.co/auth",
        expect.any(String),
        { preferEphemeralSession: true },
      );
    });
  });

  // -- signInWithApple (native) --

  describe("signInWithApple", () => {
    const signInAsync = AppleAuthentication.signInAsync as jest.Mock;

    it("exchanges the Apple identity token for a Supabase session", async () => {
      signInAsync.mockResolvedValue({
        identityToken: "apple-id-token",
        fullName: null,
      });
      mockSignInWithIdToken.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toEqual(EXPECTED_AUTH_SESSION);
      }
      expect(mockSignInWithIdToken).toHaveBeenCalledWith({
        provider: "apple",
        token: "apple-id-token",
      });
      // No name returned → no metadata write.
      expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it("persists the full name to user metadata on first sign-in", async () => {
      signInAsync.mockResolvedValue({
        identityToken: "apple-id-token",
        fullName: {
          givenName: "Ada",
          middleName: null,
          familyName: "Lovelace",
        },
      });
      mockSignInWithIdToken.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });
      mockUpdateUser.mockResolvedValue({ data: {}, error: null });

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(true);
      expect(mockUpdateUser).toHaveBeenCalledWith({
        data: {
          full_name: "Ada Lovelace",
          given_name: "Ada",
          family_name: "Lovelace",
        },
      });
    });

    it("still signs in when the metadata write fails", async () => {
      signInAsync.mockResolvedValue({
        identityToken: "apple-id-token",
        fullName: { givenName: "Ada", middleName: null, familyName: null },
      });
      mockSignInWithIdToken.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });
      mockUpdateUser.mockRejectedValue(new Error("metadata write failed"));

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(true);
    });

    it("returns an error when Apple provides no identity token", async () => {
      signInAsync.mockResolvedValue({ identityToken: null, fullName: null });

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toContain("No identity token");
      }
      expect(mockSignInWithIdToken).not.toHaveBeenCalled();
    });

    it("returns an error when the token exchange fails", async () => {
      signInAsync.mockResolvedValue({
        identityToken: "apple-id-token",
        fullName: null,
      });
      mockSignInWithIdToken.mockResolvedValue({
        data: { session: null },
        error: { message: "Apple provider not enabled" },
      });

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toBe("Apple provider not enabled");
      }
    });

    it("maps a user cancellation to the 'cancelled' code (silent no-op)", async () => {
      signInAsync.mockRejectedValue({ code: "ERR_REQUEST_CANCELED" });

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("cancelled");
      }
    });

    it("returns an unknown error for other native failures", async () => {
      signInAsync.mockRejectedValue(new Error("Apple services unavailable"));

      const result = await adapter.signInWithApple();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("unknown");
        expect(result.error.message).toBe("Apple services unavailable");
      }
    });
  });

  // -- signOut --

  describe("signOut", () => {
    it("returns ok on successful sign-out", async () => {
      mockSignOut.mockResolvedValue({ error: null });

      const result = await adapter.signOut();

      expect(result.ok).toBe(true);
    });

    it("returns error when sign-out fails", async () => {
      mockSignOut.mockResolvedValue({ error: { message: "Network error" } });

      const result = await adapter.signOut();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toBe("Network error");
      }
    });
  });

  // -- getSession --

  describe("getSession", () => {
    it("returns mapped session when one exists", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const result = await adapter.getSession();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toEqual(EXPECTED_AUTH_SESSION);
      }
    });

    it("returns null when no session exists", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });

      const result = await adapter.getSession();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toBeNull();
      }
    });

    it("returns error on failure", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: null },
        error: { message: "Token expired" },
      });

      const result = await adapter.getSession();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("token_expired");
      }
    });
  });

  // -- getPersistedSession (offline-first bootstrap fallback) --

  describe("getPersistedSession", () => {
    const getItem = AsyncStorage.getItem as jest.Mock;

    it("reads the stored session by the derived storage key with no network", async () => {
      getItem.mockResolvedValue(JSON.stringify(MOCK_SUPABASE_SESSION));

      const result = await adapter.getPersistedSession();

      // Never touches getSession() (which would try to refresh over network).
      expect(mockGetSession).not.toHaveBeenCalled();
      expect(getItem).toHaveBeenCalledWith("sb-test-auth-token");
      expect(result).toEqual(EXPECTED_AUTH_SESSION);
    });

    it("returns the stored session even when the access token has expired", async () => {
      getItem.mockResolvedValue(
        JSON.stringify({ ...MOCK_SUPABASE_SESSION, expires_at: 1 }),
      );

      const result = await adapter.getPersistedSession();

      expect(result?.userId).toBe("user-789");
    });

    it("unwraps a { currentSession } wrapper shape", async () => {
      getItem.mockResolvedValue(
        JSON.stringify({ currentSession: MOCK_SUPABASE_SESSION }),
      );

      const result = await adapter.getPersistedSession();

      expect(result).toEqual(EXPECTED_AUTH_SESSION);
    });

    it("returns null when nothing is stored", async () => {
      getItem.mockResolvedValue(null);

      expect(await adapter.getPersistedSession()).toBeNull();
    });

    it("returns null for a stored value missing required fields", async () => {
      getItem.mockResolvedValue(
        JSON.stringify({ access_token: "a", user: { id: "u" } }), // no refresh_token
      );

      expect(await adapter.getPersistedSession()).toBeNull();
    });

    it("returns null (never throws) on malformed JSON", async () => {
      getItem.mockResolvedValue("{not json");
      const logged = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      expect(await adapter.getPersistedSession()).toBeNull();
      expect(logged).toHaveBeenCalledWith(
        "[SupabaseAuthAdapter] getPersistedSession failed:",
        expect.any(SyntaxError),
      );
      logged.mockRestore();
    });

    it("returns null (never throws) when storage read rejects", async () => {
      getItem.mockRejectedValue(new Error("storage unavailable"));
      const logged = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined);

      expect(await adapter.getPersistedSession()).toBeNull();
      expect(logged).toHaveBeenCalledWith(
        "[SupabaseAuthAdapter] getPersistedSession failed:",
        new Error("storage unavailable"),
      );
      logged.mockRestore();
    });
  });

  // -- setSessionFromTokens --

  describe("setSessionFromTokens", () => {
    it("sets the session from tokens and returns the mapped session", async () => {
      mockSetSession.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const result = await adapter.setSessionFromTokens("acc", "ref");

      expect(mockSetSession).toHaveBeenCalledWith({
        access_token: "acc",
        refresh_token: "ref",
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toEqual(EXPECTED_AUTH_SESSION);
      }
    });

    it("returns token_expired when Supabase rejects the tokens", async () => {
      mockSetSession.mockResolvedValue({
        data: { session: null },
        error: { message: "Invalid refresh token" },
      });

      const result = await adapter.setSessionFromTokens("acc", "bad");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("token_expired");
      }
    });

    it("returns token_expired when no session comes back without an error", async () => {
      mockSetSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });

      const result = await adapter.setSessionFromTokens("acc", "ref");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("token_expired");
      }
    });

    it("returns a failure Result instead of throwing when setSession rejects", async () => {
      mockSetSession.mockRejectedValue(new Error("network down"));

      const result = await adapter.setSessionFromTokens("acc", "ref");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("token_expired");
        expect(result.error.message).toBe("network down");
      }
    });
  });

  // -- onAuthStateChange --

  describe("onAuthStateChange", () => {
    it("subscribes and returns unsubscribe function", () => {
      const mockUnsubscribe = jest.fn();
      mockOnAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: mockUnsubscribe } },
      });

      // Need a fresh adapter since constructor already called onAuthStateChange
      const freshAdapter = new SupabaseAuthAdapter();
      const callback = jest.fn();
      const unsub = freshAdapter.onAuthStateChange(callback);

      expect(typeof unsub).toBe("function");
      unsub();
      expect(mockUnsubscribe).toHaveBeenCalled();

      freshAdapter.destroy();
    });

    it("forwards the change event alongside the mapped session", () => {
      let supabaseHandler:
        | ((event: string, session: unknown) => void)
        | undefined;
      mockOnAuthStateChange.mockImplementation((handler) => {
        supabaseHandler = handler;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      });

      const freshAdapter = new SupabaseAuthAdapter();
      const callback = jest.fn();
      freshAdapter.onAuthStateChange(callback);

      supabaseHandler?.("SIGNED_OUT", null);
      expect(callback).toHaveBeenCalledWith(null, "SIGNED_OUT");

      supabaseHandler?.("TOKEN_REFRESHED", MOCK_SUPABASE_SESSION);
      expect(callback).toHaveBeenCalledWith(
        EXPECTED_AUTH_SESSION,
        "TOKEN_REFRESHED",
      );

      freshAdapter.destroy();
    });
  });

  // -- deriveAuthStorageKey --

  describe("deriveAuthStorageKey", () => {
    it("derives Supabase's default sb-<ref>-auth-token key from the URL", () => {
      expect(deriveAuthStorageKey("https://abcdef123.supabase.co")).toBe(
        "sb-abcdef123-auth-token",
      );
    });

    it("handles a URL with a port", () => {
      expect(deriveAuthStorageKey("http://localhost:54321")).toBe(
        "sb-localhost-auth-token",
      );
    });

    it("falls back to the legacy key for an unparseable URL", () => {
      expect(deriveAuthStorageKey("")).toBe("supabase.auth.token");
    });
  });

  // -- resetPassword --

  describe("resetPassword", () => {
    it("returns ok on success", async () => {
      mockResetPasswordForEmail.mockResolvedValue({ error: null });

      const result = await adapter.resetPassword("test@example.com");

      expect(result.ok).toBe(true);
      expect(mockResetPasswordForEmail).toHaveBeenCalledWith(
        "test@example.com",
      );
    });

    it("returns error on failure", async () => {
      mockResetPasswordForEmail.mockResolvedValue({
        error: { message: "Rate limited" },
      });

      const result = await adapter.resetPassword("test@example.com");

      expect(result.ok).toBe(false);
    });
  });

  // -- updatePassword --

  describe("updatePassword", () => {
    it("updates the user's password and returns ok", async () => {
      mockUpdateUser.mockResolvedValue({ data: {}, error: null });

      const result = await adapter.updatePassword("newpass123");

      expect(result.ok).toBe(true);
      expect(mockUpdateUser).toHaveBeenCalledWith({ password: "newpass123" });
    });

    it("returns an error when Supabase rejects the update", async () => {
      mockUpdateUser.mockResolvedValue({
        data: {},
        error: { message: "Password too weak" },
      });

      const result = await adapter.updatePassword("weak");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toBe("Password too weak");
      }
    });

    it("returns a failure Result instead of throwing when updateUser rejects", async () => {
      mockUpdateUser.mockRejectedValue(new Error("network down"));

      const result = await adapter.updatePassword("newpass123");

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.message).toBe("network down");
      }
    });
  });

  // -- refreshSession --

  describe("refreshSession", () => {
    it("returns refreshed session on success", async () => {
      mockRefreshSession.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const result = await adapter.refreshSession();

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.accessToken).toBe("access-123");
      }
    });

    it("returns token_expired when no session", async () => {
      mockRefreshSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });

      const result = await adapter.refreshSession();

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("token_expired");
      }
    });
  });

  // -- getAccessToken --

  describe("getAccessToken", () => {
    it("returns token when session exists", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });

      const token = await adapter.getAccessToken();

      expect(token).toBe("access-123");
    });

    it("returns null when no session", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });

      const token = await adapter.getAccessToken();

      expect(token).toBeNull();
    });

    it("falls back to an expired persisted token only after the full budget", async () => {
      // A captive portal / dead network: supabase's refresh fetch hangs, so
      // getSession() never resolves and never releases the global auth lock.
      // Every API request awaits this token, so an unbounded wait here is what
      // stranded the boot gate on an infinite spinner.
      //
      // MOCK_SUPABASE_SESSION expired in 2023, so it is a last resort, not a
      // fast path: shipping it early would earn a non-retryable 401 across a
      // whole cold start.
      jest.useFakeTimers();
      try {
        mockGetSession.mockReturnValue(new Promise(() => {}));
        (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
          JSON.stringify(MOCK_SUPABASE_SESSION),
        );

        const pending = adapter.getAccessToken();
        await jest.advanceTimersByTimeAsync(GET_ACCESS_TOKEN_TIMEOUT_MS);
        await jest.advanceTimersByTimeAsync(
          GET_ACCESS_TOKEN_EXPIRED_TIMEOUT_MS,
        );

        await expect(pending).resolves.toBe("access-123");
      } finally {
        jest.useRealTimers();
      }
    });

    it("returns a still-valid persisted token as soon as the live read stalls", async () => {
      jest.useFakeTimers();
      try {
        mockGetSession.mockReturnValue(new Promise(() => {}));
        (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
          JSON.stringify({
            ...MOCK_SUPABASE_SESSION,
            access_token: "fresh-token",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
          }),
        );

        const pending = adapter.getAccessToken();
        await jest.advanceTimersByTimeAsync(GET_ACCESS_TOKEN_TIMEOUT_MS);

        // No need to wait out the extended budget — this token works.
        await expect(pending).resolves.toBe("fresh-token");
      } finally {
        jest.useRealTimers();
      }
    });

    it("prefers a slow live refresh over shipping an expired token", async () => {
      // The regression this guards: a 4.5s refresh on 3G used to lose to the
      // 3s bound and fan out 401s that nothing retries.
      jest.useFakeTimers();
      try {
        mockGetSession.mockReturnValue(
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  data: {
                    session: {
                      ...MOCK_SUPABASE_SESSION,
                      access_token: "refreshed-token",
                    },
                  },
                  error: null,
                }),
              4_500,
            ),
          ),
        );
        (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
          JSON.stringify(MOCK_SUPABASE_SESSION),
        );

        const pending = adapter.getAccessToken();
        await jest.advanceTimersByTimeAsync(5_000);

        await expect(pending).resolves.toBe("refreshed-token");
      } finally {
        jest.useRealTimers();
      }
    });

    it("returns null when getSession hangs and nothing is persisted", async () => {
      jest.useFakeTimers();
      try {
        mockGetSession.mockReturnValue(new Promise(() => {}));
        (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

        const pending = adapter.getAccessToken();
        await jest.advanceTimersByTimeAsync(
          GET_ACCESS_TOKEN_EXPIRED_TIMEOUT_MS,
        );

        await expect(pending).resolves.toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it("prefers the live token and does not read storage when the session resolves", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: MOCK_SUPABASE_SESSION },
        error: null,
      });
      const getItem = AsyncStorage.getItem as jest.Mock;
      getItem.mockClear();

      await expect(adapter.getAccessToken()).resolves.toBe("access-123");

      expect(getItem).not.toHaveBeenCalled();
    });

    it("keeps a resolved null as a real signed-out verdict, ignoring storage", async () => {
      mockGetSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify(MOCK_SUPABASE_SESSION),
      );

      // A stale persisted token must not resurrect a signed-out session.
      await expect(adapter.getAccessToken()).resolves.toBeNull();
    });

    it("falls back to the persisted token when getSession rejects", async () => {
      mockGetSession.mockRejectedValue(new Error("Network request failed"));
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify(MOCK_SUPABASE_SESSION),
      );

      await expect(adapter.getAccessToken()).resolves.toBe("access-123");
    });
  });

  // -- destroy --

  describe("destroy", () => {
    it("can be called multiple times safely", () => {
      adapter.destroy();
      adapter.destroy(); // should not throw
    });
  });
});

describe("SupabaseAuthAdapter error and fallback paths", () => {
  let adapter: SupabaseAuthAdapter;
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: jest.fn() } },
    });
    adapter = new SupabaseAuthAdapter();
  });
  afterEach(() => adapter.destroy());

  it("falls back to the legacy storage key when the URL has an empty first label", () => {
    expect(deriveAuthStorageKey("https://.supabase.co")).toBe(
      "supabase.auth.token",
    );
  });

  it("reads every persisted-session shape and rejects non-object payloads", async () => {
    const getItem = AsyncStorage.getItem as jest.Mock;
    getItem.mockResolvedValueOnce("null");
    await expect(adapter.getPersistedSession()).resolves.toBeNull();
    getItem.mockResolvedValueOnce("5");
    await expect(adapter.getPersistedSession()).resolves.toBeNull();
    getItem.mockResolvedValueOnce(
      JSON.stringify({ session: MOCK_SUPABASE_SESSION }),
    );
    await expect(adapter.getPersistedSession()).resolves.toEqual(
      EXPECTED_AUTH_SESSION,
    );
    getItem.mockResolvedValueOnce(JSON.stringify({ currentSession: "nope" }));
    await expect(adapter.getPersistedSession()).resolves.toBeNull();
  });

  it("starts and stops token auto-refresh with the app state", () => {
    const spy = jest.spyOn(AppState, "addEventListener");
    const fresh = new SupabaseAuthAdapter();
    const handler = spy.mock.calls.at(-1)![1] as (state: string) => void;
    handler("active");
    expect(mockStartAutoRefresh).toHaveBeenCalledTimes(1);
    handler("background");
    handler("inactive");
    expect(mockStopAutoRefresh).toHaveBeenCalledTimes(2);
    fresh.destroy();
    spy.mockRestore();
  });

  it("reports OAuth initiation and session failures with default messages, and non-Error throws", async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({
      data: { url: null },
      error: null,
    });
    let result = await adapter.signInWithOAuth("google");
    expect(result).toEqual({
      ok: false,
      error: {
        kind: "auth",
        code: "unknown",
        message: "Failed to start OAuth flow",
      },
    });

    mockSignInWithOAuth.mockResolvedValue({
      data: { url: "https://supabase.co/auth/v1/authorize?provider=google" },
      error: null,
    });
    const open = WebBrowser.openAuthSessionAsync as jest.Mock;
    open.mockResolvedValue({
      type: "success",
      url: "persistencemobile://auth/callback#access_token=a&refresh_token=r",
    });
    mockSetSession.mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });
    result = await adapter.signInWithOAuth("google");
    if (result.ok) throw new Error("expected failure");
    expect(result.error.message).toBe("Failed to set session");
    mockSetSession.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "rejected by Supabase" },
    });
    result = await adapter.signInWithOAuth("google");
    if (result.ok) throw new Error("expected failure");
    expect(result.error.message).toBe("rejected by Supabase");

    // A redirect carrying only the access token has no usable token pair.
    open.mockResolvedValueOnce({
      type: "success",
      url: "persistencemobile://auth/callback#access_token=a",
    });
    result = await adapter.signInWithOAuth("google");
    expect(result.ok).toBe(false);

    open.mockRejectedValueOnce("browser exploded");
    result = await adapter.signInWithOAuth("google");
    if (result.ok) throw new Error("expected failure");
    expect(result.error.message).toBe("OAuth failed");
  });

  it("covers the Apple sign-in fallbacks: missing session, empty or partial names and non-Error throws", async () => {
    const signInAsync = AppleAuthentication.signInAsync as jest.Mock;
    signInAsync.mockResolvedValue({
      identityToken: "apple-id-token",
      fullName: { givenName: null, middleName: null, familyName: null },
    });
    mockSignInWithIdToken.mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });
    let result = await adapter.signInWithApple();
    if (result.ok) throw new Error("expected failure");
    expect(result.error.message).toBe("Failed to sign in with Apple");

    mockSignInWithIdToken.mockResolvedValue({
      data: { session: MOCK_SUPABASE_SESSION },
      error: null,
    });
    result = await adapter.signInWithApple();
    expect(result.ok).toBe(true);
    // All-null name parts never trigger a metadata write.
    expect(mockUpdateUser).not.toHaveBeenCalled();

    signInAsync.mockResolvedValue({
      identityToken: "apple-id-token",
      fullName: { givenName: null, middleName: null, familyName: "Lovelace" },
    });
    mockUpdateUser.mockResolvedValue({ data: {}, error: null });
    result = await adapter.signInWithApple();
    expect(result.ok).toBe(true);
    expect(mockUpdateUser).toHaveBeenCalledWith({
      data: {
        full_name: "Lovelace",
        given_name: undefined,
        family_name: "Lovelace",
      },
    });

    signInAsync.mockRejectedValueOnce("native crash");
    result = await adapter.signInWithApple();
    if (result.ok) throw new Error("expected failure");
    expect(result.error.message).toBe("Sign in with Apple failed");
  });

  it("uses default messages for non-Error rejections in setSessionFromTokens and updatePassword", async () => {
    mockSetSession.mockRejectedValueOnce("offline");
    const session = await adapter.setSessionFromTokens("a", "r");
    if (session.ok) throw new Error("expected failure");
    expect(session.error).toEqual({
      kind: "auth",
      code: "token_expired",
      message: "Failed to set session",
    });
    mockUpdateUser.mockRejectedValueOnce("offline");
    const password = await adapter.updatePassword("new-password-123");
    if (password.ok) throw new Error("expected failure");
    expect(password.error.message).toBe("Failed to set password");
  });

  it("maps a session without email or expiry to empty defaults", async () => {
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: "t",
          refresh_token: "r",
          user: { id: "u" },
        },
      },
      error: null,
    });
    await expect(adapter.getSession()).resolves.toEqual({
      ok: true,
      value: {
        accessToken: "t",
        refreshToken: "r",
        userId: "u",
        email: "",
        expiresAt: 0,
      },
    });
  });

  it("treats a persisted token with unknown expiry as unusable until the full budget", async () => {
    jest.useFakeTimers();
    try {
      mockGetSession.mockReturnValue(new Promise(() => {}));
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify({ ...MOCK_SUPABASE_SESSION, expires_at: 0 }),
      );
      const pending = adapter.getAccessToken();
      await jest.advanceTimersByTimeAsync(GET_ACCESS_TOKEN_TIMEOUT_MS);
      let settled = false;
      void pending.then(() => {
        settled = true;
      });
      await Promise.resolve();
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(GET_ACCESS_TOKEN_EXPIRED_TIMEOUT_MS);
      await expect(pending).resolves.toBe("access-123");
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("SupabaseAuthAdapter configuration guard", () => {
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
  });

  function construct(
    extra: Record<string, string>,
    envVars: Record<string, string>,
  ) {
    process.env = { ...env };
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    Object.assign(process.env, envVars);
    // The adapter resolves its configuration at module load, so each case needs
    // a fresh registry with its own expo-constants mock. This describe is last
    // in the file: resetting the registry cannot affect the suites above.
    jest.resetModules();
    jest.doMock("expo-constants", () => ({ expoConfig: { extra } }));
    /* eslint-disable @typescript-eslint/no-require-imports -- fresh evaluation after resetModules; a static import would reuse the cached module. */
    const { SupabaseAuthAdapter: Isolated } =
      require("../supabase.adapter") as typeof import("../supabase.adapter");
    /* eslint-enable @typescript-eslint/no-require-imports */
    try {
      new Isolated().destroy();
      return undefined;
    } catch (e) {
      return e;
    }
  }

  it("throws a clear error when either Supabase setting is missing, naming the missing one", () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(construct({}, {})).toBeInstanceOf(Error);
      expect(quiet).toHaveBeenLastCalledWith(
        expect.stringContaining("Missing config"),
        "MISSING",
        "Key:",
        "MISSING",
      );
      expect(
        construct({}, { EXPO_PUBLIC_SUPABASE_URL: "https://x.supabase.co" }),
      ).toBeInstanceOf(Error);
      expect(quiet).toHaveBeenLastCalledWith(
        expect.stringContaining("Missing config"),
        "set",
        "Key:",
        "MISSING",
      );
      expect(
        construct({}, { EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon" }),
      ).toBeInstanceOf(Error);
      expect(quiet).toHaveBeenLastCalledWith(
        expect.stringContaining("Missing config"),
        "MISSING",
        "Key:",
        "set",
      );
      // Environment variables are a valid source when expo-constants has nothing.
      expect(
        construct(
          {},
          {
            EXPO_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
            EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon",
          },
        ),
      ).toBeUndefined();
    } finally {
      quiet.mockRestore();
    }
  });
});
