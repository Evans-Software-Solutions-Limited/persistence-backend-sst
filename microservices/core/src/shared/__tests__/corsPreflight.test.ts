import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import Elysia from "elysia";

/**
 * PER-161: every CORS preflight gets a 2xx before routing.
 *
 * Driven through the real route modules, mounted in the same relative order
 * as `src/api.ts` (error handler, coach guard, the authenticated routes, then
 * the sub-apps that carry their own preflight handling), with the hook
 * installed last exactly as `api.ts` does. `api.ts` itself is not imported: it
 * initialises Sentry and the whole route tree at module load.
 */

const getAuthUserMock = vi.hoisted(() => vi.fn());
vi.mock("@persistence/api-utils/auth/supabaseAuth", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@persistence/api-utils/auth/supabaseAuth")
    >();
  return { ...actual, getAuthUser: getAuthUserMock };
});
// Never reached: every request here stops at the preflight or at auth.
vi.mock("@persistence/db/client", () => ({ getDb: vi.fn() }));

import { coreErrorHandler } from "../errorHandler";
import { coachWorkspaceGuard } from "../../application/entitlement/coachSubscriptionGuard";
import { profilesGetHandler } from "../../application/profiles/get/profilesGetHandler";
import { trainersClientsListHandler } from "../../application/trainers/clients/trainersClientsListHandler";
import { subscriptionsRoutes } from "../../application/subscriptionsRoutes";
import { loadoutRoutes } from "../../application/loadoutRoutes";
import { installCorsPreflight } from "../corsPreflight";

const WEB = "https://persistence.evans-software-solutions.com";

const app = installCorsPreflight(
  new Elysia()
    .use(coreErrorHandler)
    .use(coachWorkspaceGuard)
    .get("/health", () => ({ status: "ok" }))
    .use(profilesGetHandler)
    .use(trainersClientsListHandler)
    .use(subscriptionsRoutes)
    .use(loadoutRoutes),
);

const call = (
  method: string,
  url: string,
  headers: Record<string, string> = {},
) => app.handle(new Request(`http://localhost${url}`, { method, headers }));

const preflight = (url: string, origin = WEB) =>
  call("OPTIONS", url, {
    origin,
    "access-control-request-method": "GET",
    "access-control-request-headers": "authorization, content-type",
  });

describe("CORS preflight on authenticated routes", () => {
  it("answers OPTIONS /profile with an empty 204, without auth", async () => {
    getAuthUserMock.mockReset();
    const res = await preflight("/profile");
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    // Before routing: no auth is attempted for a preflight.
    expect(getAuthUserMock).not.toHaveBeenCalled();
    // The gateway owns CORS headers; the Lambda adds none.
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("answers the coach workspace and /health preflights the staging check found 404", async () => {
    for (const url of ["/trainers/me/clients", "/health"]) {
      const res = await preflight(url);
      expect(res.status, url).toBe(204);
    }
  });

  it("answers OPTIONS on a path no route serves", async () => {
    // Before routing means before the 404 too.
    const res = await preflight("/no-such-route");
    expect(res.status).toBe(204);
  });

  it("still refuses a normal GET /profile without auth", async () => {
    getAuthUserMock.mockResolvedValue(null);
    const res = await call("GET", "/profile");
    expect(res.status).toBe(401);
  });
});

describe("existing preflight handling is unchanged", () => {
  it("keeps the admin preflight's own allow headers", async () => {
    const res = await preflight("/admin/summary");
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(WEB);
    expect(res.headers.get("vary")).toContain("Origin");
  });

  it("keeps the voucher preflight's own headers", async () => {
    const res = await preflight("/vouchers/check");
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe(WEB);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["/leads/waitlist", "POST, OPTIONS"],
    ["/leads/coach", "POST, OPTIONS"],
    ["/store-click", "POST, OPTIONS"],
    ["/founding/checkout", "GET, POST, OPTIONS"],
    ["/blc/checkout", "GET, POST, OPTIONS"],
    ["/blc/code/check", "GET, POST, OPTIONS"],
    ["/subscription-tiers", "GET, OPTIONS"],
    ["/founding/availability", "GET, OPTIONS"],
  ])("keeps %s answering its own preflight", async (url, methods) => {
    const res = await preflight(url, "https://marketing.example");
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toBe(methods);
  });

  it("leaves non-OPTIONS requests to the routes", async () => {
    const res = await call("GET", "/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("api.ts wiring", () => {
  // The order is load-bearing and a handler test cannot see api.ts itself:
  // installed before the chain, it would pre-empt the admin/voucher hooks;
  // installed after `honoApp.mount` reads `app.fetch`, it might never run.
  const source = readFileSync(path.resolve(__dirname, "../../api.ts"), "utf8");

  it("installs the hook after the route chain and before Hono mounts the app", () => {
    const chainEnd = source.indexOf(".use(loadoutRoutes);");
    const install = source.indexOf("installCorsPreflight(app);");
    const mount = source.indexOf('honoApp.mount("/", app.fetch)');
    expect(chainEnd).toBeGreaterThan(-1);
    expect(install).toBeGreaterThan(chainEnd);
    expect(mount).toBeGreaterThan(install);
  });
});
