import type { AnyElysia } from "elysia";

/**
 * PER-161: answer every CORS preflight (`OPTIONS`) with an empty 204.
 *
 * ─── Why ───
 *
 * The core API Gateway sends every request to the Lambda through `$default`,
 * including the browser's `OPTIONS` preflight. The gateway adds the CORS
 * headers itself (and strips any the Lambda sets — see the long comment on
 * `coreAPI` in `infra/api.ts`), but it does not answer the preflight. Only a
 * few public routes had an Elysia `OPTIONS` handler, so every authenticated
 * route (`/profile`, `/trainers/me/…`, `/health`…) answered the preflight with
 * 404. A browser needs a 2xx preflight, so it never sent the real request and
 * the coach web saw itself as offline.
 *
 * ─── How ───
 *
 * An app-level `onRequest` hook, which runs BEFORE routing and before any
 * auth, so a preflight (which never carries `Authorization`) is not refused
 * with 401 by a route's guard. No headers are set here: the gateway owns them.
 *
 * Two kinds of existing preflight handling are left exactly as they were:
 *
 *  - Other `onRequest` hooks (`adminCors`, `vouchersHandler`) run in
 *    registration order. Install this AFTER the whole route chain so theirs run
 *    first and keep answering `/admin/*` and `/vouchers/*` themselves.
 *  - Explicit `.options()` routes (`/leads/*`, `/founding/*`, `/blc/*`,
 *    `/subscription-tiers`, `/store-click`) are read off the router and skipped,
 *    so those routes keep answering their own preflights. Matched on the exact
 *    static path; every such route today is static.
 *
 * Install it before anything reads `app.fetch` (Hono's `mount` in `api.ts`),
 * because Elysia compiles the request pipeline from the hooks present then.
 */
export function installCorsPreflight<T extends AnyElysia>(app: T): T {
  // Read lazily: the router is complete by the first request.
  let explicitOptionsPaths: ReadonlySet<string> | undefined;

  app.onRequest(({ request }) => {
    if (request.method !== "OPTIONS") return;
    explicitOptionsPaths ??= new Set(
      app.routes
        .filter((route) => route.method.toUpperCase() === "OPTIONS")
        .map((route) => route.path),
    );
    if (explicitOptionsPaths.has(new URL(request.url).pathname)) return;
    return new Response(null, { status: 204 });
  });

  return app;
}
