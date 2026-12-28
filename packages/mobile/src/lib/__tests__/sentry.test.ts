// Local mock of the native SDK so this suite can assert init options and
// control the module's `enabled` state. Overrides the global setup.ts mock.
const mocks = {
  init: jest.fn(),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  wrap: jest.fn((c: unknown) => c),
};
jest.mock("@sentry/react-native", () => ({
  __esModule: true,
  init: mocks.init,
  captureException: mocks.captureException,
  captureMessage: mocks.captureMessage,
  wrap: mocks.wrap,
}));

// Control the runtime variant read by resolveEnvironment().
let mockAppVariant: unknown = "staging";
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: { appVariant: mockAppVariant } };
    },
  },
}));

// The native app record: EAS writes the build number there, not into expoConfig.
let mockNativeBuild: string | null = "29";
jest.mock("expo-application", () => ({
  __esModule: true,
  nativeApplicationVersion: "1.2.0",
  get nativeBuildVersion() {
    return mockNativeBuild;
  },
}));

type SentryModule = typeof import("../sentry");

// jest-expo runs under Babel/CJS — dynamic `import()` isn't supported, so use
// `require` + `jest.resetModules()` to get a fresh module (resets `enabled`).
function load(): SentryModule {
  // require (not import) so `jest.resetModules()` yields a fresh module with a
  // reset `enabled` flag — jest-expo's Babel/CJS runtime has no dynamic import.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../sentry") as SentryModule;
}

function loadInitialised(dsn?: string): SentryModule {
  jest.resetModules();
  if (dsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  else process.env.EXPO_PUBLIC_SENTRY_DSN = dsn;
  const mod = load();
  mod.initSentry();
  return mod;
}

const ORIGINAL_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

beforeEach(() => {
  jest.clearAllMocks();
  mockAppVariant = "staging";
});

afterEach(() => {
  if (ORIGINAL_DSN === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  else process.env.EXPO_PUBLIC_SENTRY_DSN = ORIGINAL_DSN;
});

describe("redactString", () => {
  it("redacts emails, JWTs, and bearer/basic auth values", () => {
    const { redactString } = load();
    expect(redactString("email jane@example.com")).toBe(
      "email [redacted]-email",
    );
    expect(redactString("t=eyJa.eyJb.sigZ")).toBe("t=[redacted]-token");
    expect(redactString("Bearer abc.def-123")).toBe("Bearer [redacted]");
    expect(redactString("Basic dXNlcg==")).toBe("Basic [redacted]");
  });

  it("leaves PII-free text unchanged", () => {
    const { redactString } = load();
    expect(redactString("network request failed")).toBe(
      "network request failed",
    );
  });
});

describe("scrubEvent", () => {
  it("drops request body/cookies, redacts headers + query + message + exception", () => {
    const { scrubEvent } = load();
    const event = scrubEvent({
      message: "sent to a@b.com",
      user: { id: "u1", email: "a@b.com", username: "al" },
      request: {
        data: { weightKg: 80 },
        cookies: { s: "x" },
        query_string: "token=eyJa.eyJb.sigZ",
        headers: {
          Authorization: "Bearer z",
          Cookie: "sb=1",
          "X-Contact": "c@d.com",
          "content-type": "application/json",
        },
      },
      exception: { values: [{ value: "bad email a@b.com" }, {}] },
      breadcrumbs: [{ message: "GET /x?email=e@f.com" }],
    } as never) as unknown as {
      message: string;
      user: Record<string, unknown>;
      request: {
        data?: unknown;
        cookies?: unknown;
        query_string: string;
        headers: Record<string, string>;
      };
      exception: { values: { value?: string }[] };
      breadcrumbs: { message: string }[];
    };
    expect(event.message).toBe("sent to [redacted]-email");
    expect(event.user).toEqual({ id: "u1" });
    expect(event.request.data).toBeUndefined();
    expect(event.request.cookies).toBeUndefined();
    expect(event.request.query_string).toBe("token=[redacted]-token");
    expect(event.request.headers.Authorization).toBe("[redacted]");
    expect(event.request.headers.Cookie).toBe("[redacted]");
    expect(event.request.headers["X-Contact"]).toBe("[redacted]-email");
    expect(event.request.headers["content-type"]).toBe("application/json");
    expect(event.exception.values[0].value).toBe("bad email [redacted]-email");
    expect(event.exception.values[1].value).toBeUndefined();
    expect(event.breadcrumbs[0].message).toBe("GET /x?email=[redacted]-email");
  });

  it("empties a user with no id and ignores a non-string query string", () => {
    const { scrubEvent } = load();
    const event = scrubEvent({
      user: { email: "a@b.com" },
      request: { query_string: [["a", "b"]] },
    } as never) as unknown as {
      user: Record<string, unknown>;
      request: { query_string: unknown };
    };
    expect(event.user).toEqual({});
    expect(event.request.query_string).toEqual([["a", "b"]]);
  });

  it("deep-redacts extra + contexts, and redacts request.url + structured message", () => {
    const { scrubEvent } = load();
    const event = scrubEvent({
      logentry: { message: "hi a@b.com", formatted: "fmt a@b.com" },
      request: { url: "https://api/x?email=a@b.com" },
      extra: {
        note: "reach me at a@b.com",
        nested: { token: "eyJa.eyJb.sigZ" },
      },
      contexts: {
        device: { name: "Sarah's iPhone a@b.com", family: "iPhone" },
      },
    } as never) as unknown as {
      logentry: { message: string; formatted: string };
      request: { url: string };
      extra: { note: string; nested: { token: string } };
      contexts: { device: { name: string; family: string } };
    };
    expect(event.logentry.message).toBe("hi [redacted]-email");
    expect(event.logentry.formatted).toBe("fmt [redacted]-email");
    expect(event.request.url).toBe("https://api/x?email=[redacted]-email");
    expect(event.extra.note).toBe("reach me at [redacted]-email");
    expect(event.extra.nested.token).toBe("[redacted]-token");
    // device.name can't be pattern-matched (arbitrary name) → dropped wholesale.
    expect(event.contexts.device.name).toBe("[redacted]");
    expect(event.contexts.device.family).toBe("iPhone");
  });

  it("handles a minimal event", () => {
    const { scrubEvent } = load();
    expect(() => scrubEvent({} as never)).not.toThrow();
  });
});

describe("scrubTransaction", () => {
  it("scrubs span descriptions and span data, plus shared fields", () => {
    const { scrubTransaction } = load();
    const event = scrubTransaction({
      message: "trace a@b.com",
      spans: [
        {
          description: "GET https://x?email=a@b.com",
          data: { "http.url": "https://x?token=eyJa.eyJb.sigZ", n: 1 },
        },
        { op: "ui" },
      ],
    } as never) as unknown as {
      message: string;
      spans: { description?: string; data?: Record<string, unknown> }[];
    };
    expect(event.message).toBe("trace [redacted]-email");
    expect(event.spans[0].description).toBe(
      "GET https://x?email=[redacted]-email",
    );
    expect(event.spans[0].data!["http.url"]).toBe(
      "https://x?token=[redacted]-token",
    );
    expect(event.spans[0].data!.n).toBe(1);
    expect(event.spans[1].description).toBeUndefined();
  });

  it("handles a transaction event with no spans", () => {
    const { scrubTransaction } = load();
    expect(() =>
      scrubTransaction({ type: "transaction" } as never),
    ).not.toThrow();
  });
});

describe("scrubBreadcrumb", () => {
  it("redacts the message and string data, leaving non-strings intact", () => {
    const { scrubBreadcrumb } = load();
    const crumb = scrubBreadcrumb({
      message: "login a@b.com",
      data: {
        url: "https://x?email=c@d.com",
        code: 200,
        args: ["called with e@f.com", { jwt: "eyJa.eyJb.sigZ" }],
      },
    } as never) as unknown as {
      message: string;
      data: {
        url: string;
        code: number;
        args: [string, { jwt: string }];
      };
    };
    expect(crumb.message).toBe("login [redacted]-email");
    expect(crumb.data.url).toBe("https://x?email=[redacted]-email");
    expect(crumb.data.code).toBe(200);
    // Nested array/object values are redacted too (recursion).
    expect(crumb.data.args[0]).toBe("called with [redacted]-email");
    expect(crumb.data.args[1].jwt).toBe("[redacted]-token");
  });

  it("handles a breadcrumb with no message or data", () => {
    const { scrubBreadcrumb } = load();
    expect(() => scrubBreadcrumb({ category: "nav" } as never)).not.toThrow();
  });
});

describe("initSentry / isSentryEnabled", () => {
  it("no-ops when the DSN is unset", () => {
    const mod = loadInitialised(undefined);
    expect(mocks.init).not.toHaveBeenCalled();
    expect(mod.isSentryEnabled()).toBe(false);
  });

  it("no-ops when the DSN is blank/whitespace", () => {
    const mod = loadInitialised("   ");
    expect(mocks.init).not.toHaveBeenCalled();
    expect(mod.isSentryEnabled()).toBe(false);
  });

  it("initialises with the scrub hooks + environment from the variant", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    expect(mod.isSentryEnabled()).toBe(true);
    const opts = mocks.init.mock.calls[0][0];
    expect(opts.dsn).toBe("https://k@o.ingest.sentry.io/1");
    expect(opts.environment).toBe("staging");
    expect(opts.tracesSampleRate).toBe(0.1);
    expect(opts.sendDefaultPii).toBe(false);
    expect(opts.beforeSend).toBe(mod.safeScrubEvent);
    expect(opts.beforeSendTransaction).toBe(mod.scrubTransaction);
    expect(opts.beforeBreadcrumb).toBe(mod.scrubBreadcrumb);
  });

  it("falls back to 'development' when the variant is absent", () => {
    mockAppVariant = undefined;
    loadInitialised("https://k@o.ingest.sentry.io/1");
    expect(mocks.init.mock.calls[0][0].environment).toBe("development");
  });
});

describe("captureBoundaryError", () => {
  it("is a no-op when Sentry is disabled", () => {
    const mod = loadInitialised(undefined);
    mod.captureBoundaryError(new Error("x"));
    expect(mocks.captureException).not.toHaveBeenCalled();
  });

  it("captures with and without extra context when enabled", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    const err = new Error("x");
    mod.captureBoundaryError(err, { screen: "Home" });
    expect(mocks.captureException).toHaveBeenCalledWith(err, {
      extra: { screen: "Home" },
    });
    mod.captureBoundaryError(err);
    expect(mocks.captureException).toHaveBeenLastCalledWith(err, undefined);
  });
});

describe("captureTogetherFinishFailure", () => {
  it("is a no-op when Sentry is disabled", () => {
    const mod = loadInitialised(undefined);
    mod.captureTogetherFinishFailure(
      new Error("workout-changed"),
      "finish_all",
    );
    expect(mocks.captureException).not.toHaveBeenCalled();
  });

  it("tags the mode and the app's own reason code", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    const err = new Error("workout-changed");
    mod.captureTogetherFinishFailure(err, "finish_all");
    expect(mocks.captureException).toHaveBeenCalledWith(err, {
      tags: {
        subsystem: "together_finish",
        together_finish_mode: "finish_all",
        together_finish_reason: "workout-changed",
      },
    });
  });

  it("wraps a non-Error and names a plain finish", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    mod.captureTogetherFinishFailure("boom", undefined);
    expect(mocks.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: "boom" }),
      {
        tags: {
          subsystem: "together_finish",
          together_finish_mode: "finish",
          together_finish_reason: "boom",
        },
      },
    );
  });

  it("tags a native code, and never puts a sentence in a tag", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    const reason = () =>
      mocks.captureException.mock.calls.at(-1)![1].tags.together_finish_reason;
    mod.captureTogetherFinishFailure(
      Object.assign(new Error("Nearby connection failed"), {
        code: "connect_failed",
      }),
      "finish_all",
    );
    expect(reason()).toBe("connect_failed");
    mod.captureTogetherFinishFailure(
      new Error("UNIQUE constraint failed: active_sessions.id"),
      "finish_all",
    );
    expect(reason()).toBe("other");
  });

  it("does not report the expected review step", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    mod.captureTogetherFinishFailure(new Error("review-required"), "save_own");
    expect(mocks.captureException).not.toHaveBeenCalled();
  });
});

describe("captureTogetherFinishStop", () => {
  it("is a no-op when Sentry is disabled", () => {
    const mod = loadInitialised(undefined);
    mod.captureTogetherFinishStop("choice-not-current");
    expect(mocks.captureMessage).not.toHaveBeenCalled();
  });

  it("sends a warning grouped by reason, with and without context", () => {
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    mod.captureTogetherFinishStop("finish-not-settled", {
      mode: "finish_all",
      transport: "cloud",
    });
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "Together finish stopped: finish-not-settled",
      {
        level: "warning",
        tags: {
          subsystem: "together_finish",
          together_finish_reason: "finish-not-settled",
        },
        extra: { mode: "finish_all", transport: "cloud" },
      },
    );
    mod.captureTogetherFinishStop("choice-not-current");
    expect(mocks.captureMessage).toHaveBeenLastCalledWith(
      "Together finish stopped: choice-not-current",
      {
        level: "warning",
        tags: {
          subsystem: "together_finish",
          together_finish_reason: "choice-not-current",
        },
      },
    );
  });
});

describe("safeScrubEvent", () => {
  it("sends a stripped, tagged copy instead of silently dropping an event the scrubber can't handle", () => {
    const { safeScrubEvent } = load();
    const hostile = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error("boom");
        },
      },
    );
    const out = safeScrubEvent({
      event_id: "e1",
      level: "warning",
      release: "r",
      environment: "staging",
      fingerprint: ["together-failure", "nearby", "join", "x"],
      message: "Together join failed: x",
      tags: { "together.code": "x" },
      extra: hostile,
    } as never);
    expect(out).toMatchObject({
      event_id: "e1",
      level: "warning",
      release: "r",
      fingerprint: ["together-failure", "nearby", "join", "x"],
      tags: { "together.code": "x", "scrub.failed": "true" },
    });
    expect(out).not.toHaveProperty("extra");
  });
  it("passes a normal event through the scrubber", () => {
    const { safeScrubEvent } = load();
    const out = safeScrubEvent({
      message: "a@b.com",
      extra: { note: "ok" },
    } as never);
    expect(out.message).toBe("[redacted]-email");
    expect(out.tags).toBeUndefined();
  });
});

describe("sendSentryCheck", () => {
  function memory(fail = false) {
    const items = new Map<string, string>();
    return {
      getItem: jest.fn(async (k: string) => {
        if (fail) throw new Error("storage");
        return items.get(k) ?? null;
      }),
      setItem: jest.fn(async (k: string, v: string) => {
        items.set(k, v);
      }),
    };
  }
  it("sends one check per build on a staging build, read from the native build number", async () => {
    mockNativeBuild = "29";
    const mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    const storage = memory();
    expect(await mod.sendSentryCheck(storage)).toBe(true);
    expect(await mod.sendSentryCheck(storage)).toBe(false);
    expect(mocks.captureMessage).toHaveBeenCalledTimes(1);
    expect(mocks.captureMessage).toHaveBeenCalledWith("Sentry check", {
      level: "info",
      tags: { "sentry.check": "true", "app.build": "1.2.0+29" },
    });
    // A newer build of the same version installed over it checks again.
    mockNativeBuild = "30";
    expect(await mod.sendSentryCheck(storage)).toBe(true);
    expect(mocks.captureMessage).toHaveBeenLastCalledWith("Sentry check", {
      level: "info",
      tags: { "sentry.check": "true", "app.build": "1.2.0+30" },
    });
  });
  it("never sends on production, without a DSN, or when storage fails", async () => {
    mockAppVariant = "production";
    let mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    expect(await mod.sendSentryCheck(memory())).toBe(false);
    mockAppVariant = "staging";
    mod = loadInitialised(undefined);
    expect(await mod.sendSentryCheck(memory())).toBe(false);
    mod = loadInitialised("https://k@o.ingest.sentry.io/1");
    expect(await mod.sendSentryCheck(memory(true))).toBe(false);
    expect(mocks.captureMessage).not.toHaveBeenCalled();
  });
});
