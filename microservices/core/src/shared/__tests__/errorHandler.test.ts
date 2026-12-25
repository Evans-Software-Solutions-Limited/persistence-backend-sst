import Elysia, { t } from "elysia";
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type MockInstance,
} from "vitest";
import { coreErrorHandler } from "../errorHandler";
import { EntitlementError } from "../../application/entitlement/assertEntitlement";
import { captureServerError } from "../sentry";
import { TogetherError } from "../../application/together/shared";

vi.mock("../sentry", () => ({ captureServerError: vi.fn() }));

describe("coreErrorHandler", () => {
  let consoleErrorSpy: MockInstance<typeof console.error>;
  const originalStage = process.env.SST_STAGE;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(captureServerError).mockClear();
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    if (originalStage === undefined) {
      delete process.env.SST_STAGE;
    } else {
      process.env.SST_STAGE = originalStage;
    }
  });

  async function jsonBody(response: Response) {
    return (await response.json()) as Record<string, unknown>;
  }

  it.each(["DRAFT_PROMOTED", "TOGETHER_REVIEW_REQUIRED"])(
    "preserves %s through the real legacy error boundary",
    async (code) => {
      const app = new Elysia()
        .use(coreErrorHandler)
        .post("/sessions/record", () => {
          throw new TogetherError(code, 409);
        });
      const response = await app.handle(
        new Request("http://localhost/sessions/record", { method: "POST" }),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: { code },
      });
      expect(captureServerError).not.toHaveBeenCalled();
    },
  );

  it("retains Together retry and version metadata when crossing a legacy boundary", async () => {
    const app = new Elysia()
      .use(coreErrorHandler)
      .get("/limited", () => {
        throw new TogetherError("RATE_LIMITED", 429);
      })
      .get("/stale", () => {
        throw new TogetherError("VERSION_CONFLICT", 409, "Conflict", 3);
      });
    const limited = await app.handle(new Request("http://localhost/limited"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    const stale = await app.handle(new Request("http://localhost/stale"));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      error: { code: "VERSION_CONFLICT", currentRevision: 3 },
    });
  });

  it("returns structured 500 body with stack outside production", async () => {
    process.env.SST_STAGE = "staging";

    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      throw new Error("kaboom");
    });

    const response = await app.handle(new Request("http://localhost/boom"));
    expect(response.status).toBe(500);
    const body = await jsonBody(response);
    expect(body.code).toBeDefined();
    expect(body.error).toBe("Internal server error");
    expect(body.detail).toBe("kaboom");
    expect(typeof body.stack).toBe("string");
    expect(body.stack).toMatch(/kaboom/);
  });

  it.each([
    ["production", false],
    [undefined, false],
    ["", false],
    [" ", false],
    ["staging", true],
    ["brad", true],
  ])(
    "stage %j shows a driver's words, SQL and stack: %s",
    async (stage, shows) => {
      if (stage === undefined) delete process.env.SST_STAGE;
      else process.env.SST_STAGE = stage;
      const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
        throw new Error('Failed query: select "secret_column"', {
          cause: Object.assign(new Error("host db.internal refused"), {
            code: "57P01",
            table: "secret_table",
          }),
        });
      });
      const response = await app.handle(new Request("http://localhost/boom"));
      expect(response.status).toBe(500);
      const text = await response.text();
      for (const word of [
        "secret_column",
        "db.internal",
        "secret_table",
        "stack",
      ])
        expect(text.includes(word)).toBe(shows);
      // The log always has them.
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).toContain(
        "db.internal",
      );
    },
  );

  it("strips the stack in production", async () => {
    process.env.SST_STAGE = "production";

    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      throw new Error("kaboom");
    });

    const response = await app.handle(new Request("http://localhost/boom"));
    expect(response.status).toBe(500);
    const body = await jsonBody(response);
    // Stack must NOT leak — may carry internal paths / env data
    expect(body.stack).toBeUndefined();
  });

  it("strips the raw detail on production 500s (CWE-209)", async () => {
    process.env.SST_STAGE = "production";

    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      // Simulate a Postgres driver error leaking schema info
      throw new Error(
        'column "exercises.internal_hash" does not exist at host db.xyz.supabase.co',
      );
    });

    const response = await app.handle(new Request("http://localhost/boom"));
    expect(response.status).toBe(500);
    const body = await jsonBody(response);
    // Raw driver message must NOT leak — no column names, no hostnames
    expect(body.detail).not.toContain("exercises");
    expect(body.detail).not.toContain("supabase.co");
    expect(body.detail).not.toContain("internal_hash");
    // Generic replacement + still tells the client how to follow up
    expect(body.detail).toMatch(/internal error/i);
    expect(body.detail).toMatch(/server logs/i);
  });

  it("maps a Postgres invalid-uuid (22P02) cause to 400 with a SQL-free detail", async () => {
    // Even in production the detail must be safe: a 400 keeps its detail, so it
    // must be the generic message, not the driver's "Failed query: …".
    process.env.SST_STAGE = "production";

    const app = new Elysia().use(coreErrorHandler).get("/workouts/:id", () => {
      // Mirror how Drizzle wraps the driver error: the Postgres error (with its
      // SQLSTATE `code`) hangs off `.cause` of the outer "Failed query" wrapper.
      const pgError = Object.assign(
        new Error(
          'invalid input syntax for type uuid: "local-1784398059991-45kx3l"',
        ),
        { code: "22P02" },
      );
      throw Object.assign(
        new Error('Failed query: select "id" from "workouts" where "id" = $1'),
        { cause: pgError },
      );
    });

    const response = await app.handle(
      new Request("http://localhost/workouts/local-1784398059991-45kx3l"),
    );
    // Client sent a malformed id — 400, not an opaque 500 the sync queue loops.
    expect(response.status).toBe(400);
    const body = await jsonBody(response);
    expect(body.error).toBe("Bad request");
    expect(body.detail).toBe("Invalid identifier format");
    // Must not leak the SQL fragment or the raw offending id.
    expect(String(body.detail)).not.toContain("select");
    expect(String(body.detail)).not.toContain("local-1784398059991");
    // A 4xx is client input, not a server fault — must NOT reach Sentry.
    expect(captureServerError).not.toHaveBeenCalled();
  });

  it("reports a genuine 5xx to Sentry (with request context), but not 4xx", async () => {
    process.env.SST_STAGE = "staging";
    const boom = new Error("kaboom");

    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      throw boom;
    });
    const response = await app.handle(
      new Request("http://localhost/boom", {
        headers: { "x-amz-request-id": "req-123" },
      }),
    );
    expect(response.status).toBe(500);
    // The handled 500 never escapes the Lambda, so this explicit capture is the
    // only path to Sentry — assert it fired with the error + request context.
    expect(captureServerError).toHaveBeenCalledTimes(1);
    expect(captureServerError).toHaveBeenCalledWith(
      boom,
      expect.objectContaining({
        method: "GET",
        path: "/boom",
        status: 500,
        requestId: "req-123",
      }),
    );
  });

  it("forwards only identifier cause fields to Sentry — never the driver's raw detail/where (health PII)", async () => {
    process.env.SST_STAGE = "staging";
    // A CHECK-constraint violation: Postgres puts the whole offending row into
    // `detail` ("Failing row contains (…)") — health data that must not leave
    // the platform.
    const pgError = Object.assign(new Error("check constraint violated"), {
      code: "23514",
      constraint: "habit_configs_target_chk",
      table: "habit_configs",
      detail: "Failing row contains (uid-1, 999, secret personal note).",
      where: "PL/pgSQL assignment",
      // A non-object link deeper in the chain must be dropped (not forwarded).
      cause: "raw notice: 999 secret",
    });
    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      throw Object.assign(
        new Error("Failed query: insert into habit_configs"),
        {
          cause: pgError,
        },
      );
    });

    const response = await app.handle(new Request("http://localhost/boom"));
    expect(response.status).toBe(500);
    expect(captureServerError).toHaveBeenCalledTimes(1);

    const context = vi.mocked(captureServerError).mock.calls[0][1] as {
      causes: Record<string, unknown>[];
    };
    const flat = JSON.stringify(context.causes);
    // Safe identifiers ARE forwarded for triage…
    expect(flat).toContain("23514");
    expect(flat).toContain("habit_configs_target_chk");
    // …but the free-text row values are NOT.
    expect(flat).not.toContain("secret personal note");
    expect(flat).not.toContain("Failing row contains");
    expect(context.causes.some((c) => "detail" in c)).toBe(false);
    expect(context.causes.some((c) => "where" in c)).toBe(false);
    // The primitive `.cause` link is dropped entirely — never forwarded.
    expect(flat).not.toContain("raw notice");
  });

  it("maps a malformed JSON body (PARSE) to 400 without a Sentry capture", async () => {
    process.env.SST_STAGE = "staging";
    const app = new Elysia()
      .use(coreErrorHandler)
      .post("/x", () => ({ ok: true }), { body: t.Object({ a: t.String() }) });
    const response = await app.handle(
      new Request("http://localhost/x", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{ this is not valid json",
      }),
    );
    expect(response.status).toBe(400);
    const body = await jsonBody(response);
    expect(body.error).toBe("Malformed request");
    expect(captureServerError).not.toHaveBeenCalled(); // 400 is not a 5xx
  });

  it("maps an unknown route (NOT_FOUND) to 404 without a Sentry capture", async () => {
    process.env.SST_STAGE = "staging";
    const app = new Elysia().use(coreErrorHandler).get("/known", () => "ok");
    const response = await app.handle(new Request("http://localhost/nope"));
    expect(response.status).toBe(404);
    const body = await jsonBody(response);
    expect(body.error).toBe("Not found");
    expect(captureServerError).not.toHaveBeenCalled(); // 404 is not a 5xx
  });

  it("drops a cause that carries no identifier fields (nothing safe to forward)", async () => {
    process.env.SST_STAGE = "staging";
    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      // Only free-text row values, no code/constraint/etc → nothing safe.
      throw Object.assign(new Error("Failed query"), {
        cause: { detail: "Failing row contains (secret)", hint: "leak" },
      });
    });

    await app.handle(new Request("http://localhost/boom"));
    const context = vi.mocked(captureServerError).mock.calls[0][1] as {
      causes: unknown[];
    };
    expect(context.causes).toEqual([]);
  });

  it("maps a top-level 22P02 (no Drizzle .cause wrapper) to 400", async () => {
    // Defense-in-depth: even if the SQLSTATE rides on the thrown error itself
    // rather than its `.cause`, the guard must still catch it.
    const app = new Elysia().use(coreErrorHandler).get("/goals/:id", () => {
      throw Object.assign(
        new Error('invalid input syntax for type uuid: "not-a-uuid"'),
        { code: "22P02" },
      );
    });

    const response = await app.handle(
      new Request("http://localhost/goals/not-a-uuid"),
    );
    expect(response.status).toBe(400);
    const body = await jsonBody(response);
    expect(body.error).toBe("Bad request");
    expect(body.detail).toBe("Invalid identifier format");
  });

  it("keeps detail on 4xx errors even in production (client-facing)", async () => {
    process.env.SST_STAGE = "production";

    const app = new Elysia()
      .use(coreErrorHandler)
      .post("/require-name", () => ({ ok: true }), {
        body: t.Object({ name: t.String() }),
      });

    const response = await app.handle(
      new Request("http://localhost/require-name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(422);
    const body = await jsonBody(response);
    // Client needs to know WHICH field failed; stripping here would
    // make the API useless. Detail still carries Elysia's message.
    expect(typeof body.detail).toBe("string");
    expect((body.detail as string).length).toBeGreaterThan(0);
    expect(body.detail).not.toMatch(/internal error/i);
  });

  it("maps VALIDATION errors to 422", async () => {
    const app = new Elysia()
      .use(coreErrorHandler)
      .post("/require-name", () => ({ ok: true }), {
        body: t.Object({ name: t.String() }),
      });

    const response = await app.handle(
      new Request("http://localhost/require-name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(422);
    const body = await jsonBody(response);
    expect(body.error).toBe("Validation failed");
    expect(body.code).toBe("VALIDATION");
  });

  it("maps unknown routes to 404 with structured body", async () => {
    const app = new Elysia().use(coreErrorHandler).get("/exists", () => ({
      ok: true,
    }));

    const response = await app.handle(new Request("http://localhost/nope"));
    expect(response.status).toBe(404);
    const body = await jsonBody(response);
    expect(body.error).toBe("Not found");
    expect(body.code).toBe("NOT_FOUND");
  });

  it("leaves handler-set status codes alone (domain 400/403/404)", async () => {
    const app = new Elysia()
      .use(coreErrorHandler)
      .get("/forbidden", ({ set }) => {
        set.status = 403;
        return { error: "nope" };
      });

    const response = await app.handle(
      new Request("http://localhost/forbidden"),
    );
    expect(response.status).toBe(403);
    // Handler's own body shape preserved — onError didn't fire because
    // the handler didn't throw.
    const body = await jsonBody(response);
    expect(body.error).toBe("nope");
  });

  it("logs method + path + code + message to console.error", async () => {
    const app = new Elysia().use(coreErrorHandler).get("/trace", () => {
      throw new Error("traced");
    });

    await app.handle(new Request("http://localhost/trace"));

    // Two log calls: the summary line, then the stack
    expect(consoleErrorSpy).toHaveBeenCalled();
    const summary = consoleErrorSpy.mock.calls[0]?.[0] as string;
    expect(summary).toContain("GET");
    expect(summary).toContain("/trace");
    expect(summary).toContain("traced");
    expect(summary).toContain("500");
  });

  it("surfaces requestId from x-amz-request-id when present", async () => {
    process.env.SST_STAGE = "staging";
    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      throw new Error("kaboom");
    });

    const response = await app.handle(
      new Request("http://localhost/boom", {
        headers: { "x-amz-request-id": "abc-123-def" },
      }),
    );
    const body = await jsonBody(response);
    expect(body.requestId).toBe("abc-123-def");
  });

  it("unwinds `.cause` chain and surfaces driver fields (dev-mode)", async () => {
    // Mirrors how Drizzle wraps a node-postgres / postgres.js driver error:
    // the outer Error carries "Failed query: ..." and the real PG error
    // hangs off `.cause` with its code/severity/detail as own fields.
    process.env.SST_STAGE = "staging";

    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      const driverError = Object.assign(
        new Error("password authentication failed for user 'postgres'"),
        {
          code: "28P01",
          severity: "FATAL",
          routine: "auth_failed",
        },
      );
      const wrapper = new Error("Failed query: select 1", {
        cause: driverError,
      });
      throw wrapper;
    });

    const response = await app.handle(new Request("http://localhost/boom"));
    expect(response.status).toBe(500);
    const body = await jsonBody(response);
    // Causes surfaced on the response body so the Expo network tab shows
    // the real driver reason without CloudWatch.
    expect(Array.isArray(body.causes)).toBe(true);
    const causes = body.causes as Record<string, unknown>[];
    expect(causes[0]?.code).toBe("28P01");
    expect(causes[0]?.severity).toBe("FATAL");
    expect(causes[0]?.message).toContain("password authentication failed");
    // Causes are folded INTO the main `[api:error]` summary line as
    // JSON. Earlier impl logged each cause on a separate line, but
    // CloudWatch sometimes orphaned those into separate entries when
    // copy/pasted, leaving triage users staring at "Failed query: ..."
    // without the postgres-side reason. The assertion now requires
    // the cause's driver code to appear inline in the summary log.
    const summaryLogs = consoleErrorSpy.mock.calls.filter((c) =>
      String(c[0]).startsWith("[api:error]"),
    );
    expect(summaryLogs.length).toBeGreaterThan(0);
    const summaryLine = String(summaryLogs[0]?.[0]);
    expect(summaryLine).toContain("28P01");
    expect(summaryLine).toContain("password authentication failed");
  });

  it("strips the `causes` field in production", async () => {
    process.env.SST_STAGE = "production";
    const app = new Elysia().use(coreErrorHandler).get("/boom", () => {
      throw new Error("outer", { cause: new Error("inner secret") });
    });
    const response = await app.handle(new Request("http://localhost/boom"));
    const body = await jsonBody(response);
    // Prod response must not leak driver internals in the body
    expect(body.causes).toBeUndefined();
    expect(body.stack).toBeUndefined();
  });

  // ─── EntitlementError → 402 mapping (M10.5) ────────────────────────
  //
  // Spec: specs/11-payments-subscriptions/design.md
  //       § Entitlement enforcement (M10.5) > 402 response shape
  // The wire field names MUST be snake_case and match the mobile
  // adapter's parser verbatim — these tests are the contract.
  describe("EntitlementError → HTTP 402 mapping", () => {
    it("maps a limit deny to 402 with the spec snake_case body", async () => {
      process.env.SST_STAGE = "staging";
      const app = new Elysia().use(coreErrorHandler).post("/workouts", () => {
        throw new EntitlementError(
          {
            allowed: false,
            reason: "limit",
            currentTier: "free",
            upgradeTo: "premium",
            upgradePriceMonthly: 7.99,
          },
          "create_workout",
        );
      });

      const response = await app.handle(
        new Request("http://localhost/workouts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      );

      expect(captureServerError).not.toHaveBeenCalled(); // 402 is not a 5xx
      expect(response.status).toBe(402);
      const body = await jsonBody(response);
      // EXACT field names + values — mobile parses these verbatim.
      expect(body).toMatchObject({
        code: "ENTITLEMENT_DENIED",
        error: "Subscription does not include this feature",
        feature: "create_workout",
        reason: "limit",
        current_tier: "free",
        upgrade_to: "premium",
        upgrade_price_monthly: 7.99,
      });
    });

    it("maps a cancelled deny to 402 with null upgrade fields", async () => {
      process.env.SST_STAGE = "staging";
      const app = new Elysia().use(coreErrorHandler).post("/workouts", () => {
        throw new EntitlementError(
          {
            allowed: false,
            reason: "cancelled",
            currentTier: "premium",
            upgradeTo: null,
            upgradePriceMonthly: null,
          },
          "create_workout",
        );
      });

      const response = await app.handle(
        new Request("http://localhost/workouts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      );

      expect(response.status).toBe(402);
      const body = await jsonBody(response);
      expect(body).toEqual(
        expect.objectContaining({
          code: "ENTITLEMENT_DENIED",
          feature: "create_workout",
          reason: "cancelled",
          current_tier: "premium",
          upgrade_to: null,
          upgrade_price_monthly: null,
        }),
      );
    });

    it("does NOT include stack / causes on the 402 response (it's not a server fault)", async () => {
      process.env.SST_STAGE = "staging";
      const app = new Elysia().use(coreErrorHandler).post("/workouts", () => {
        throw new EntitlementError(
          {
            allowed: false,
            reason: "limit",
            currentTier: "free",
            upgradeTo: "premium",
            upgradePriceMonthly: 7.99,
          },
          "create_workout",
        );
      });
      const response = await app.handle(
        new Request("http://localhost/workouts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      );
      const body = await jsonBody(response);
      // The generic 500 path serializes stack + causes; the 402 branch
      // intentionally returns ONLY the entitlement contract fields so
      // the wire shape is stable for the mobile adapter.
      expect(body.stack).toBeUndefined();
      expect(body.causes).toBeUndefined();
      expect(body.detail).toBeUndefined();
    });

    it("logs a concise [api:402] line (not the generic [api:error] line)", async () => {
      process.env.SST_STAGE = "staging";
      const app = new Elysia().use(coreErrorHandler).post("/workouts", () => {
        throw new EntitlementError(
          {
            allowed: false,
            reason: "limit",
            currentTier: "free",
            upgradeTo: "premium",
            upgradePriceMonthly: 7.99,
          },
          "create_workout",
        );
      });
      await app.handle(
        new Request("http://localhost/workouts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      );

      const calls = consoleErrorSpy.mock.calls.map((c) => String(c[0]));
      const has402Log = calls.some((line) => line.startsWith("[api:402]"));
      const hasGenericErrorLog = calls.some((line) =>
        line.startsWith("[api:error]"),
      );
      expect(has402Log).toBe(true);
      expect(hasGenericErrorLog).toBe(false);
    });

    it("surfaces requestId on the 402 body when x-amz-request-id is set", async () => {
      process.env.SST_STAGE = "staging";
      const app = new Elysia().use(coreErrorHandler).post("/workouts", () => {
        throw new EntitlementError(
          {
            allowed: false,
            reason: "limit",
            currentTier: "free",
            upgradeTo: "premium",
            upgradePriceMonthly: 7.99,
          },
          "create_workout",
        );
      });
      const response = await app.handle(
        new Request("http://localhost/workouts", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-amz-request-id": "req-xyz",
          },
          body: "{}",
        }),
      );
      const body = await jsonBody(response);
      expect(body.requestId).toBe("req-xyz");
    });
  });
});
