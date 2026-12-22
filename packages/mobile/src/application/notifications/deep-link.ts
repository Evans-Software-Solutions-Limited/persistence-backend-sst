/**
 * Notification deep-link route resolver.
 *
 * Maps a notification's `data.deepLink` onto a concrete app route. There
 * is no central `14-navigation` redirect map in the codebase, so this is
 * the (small, self-contained) redirect table for notification taps:
 *   - legacy paths are remapped to their current routes,
 *   - already-valid absolute paths pass through,
 *   - empty / unknown links fall back to Home (AC 5.5).
 *
 * Spec: specs/09-notifications-social/requirements.md STORY-005
 *       design.md § Push notification listener
 */

export const HOME_ROUTE = "/(app)/(tabs)";

/**
 * The auth-callback route. Target of `persistencemobile://auth/callback` —
 * the Supabase email-confirmation / password-recovery / OAuth redirect that
 * the web callback page (the Supabase Site URL) deep-links into on-device.
 * The screen at `app/auth/callback.tsx` reads the token fragment off the raw
 * launch URL, so the routed path is bare (no query/fragment needed here).
 */
export const AUTH_CALLBACK_HOST = "auth/callback";
export const AUTH_CALLBACK_ROUTE = "/auth/callback";

/**
 * The Train hub route — exported so notification dispatch sites can detect
 * a train-bound resolution and prime the Training-segment one-shot (M17
 * Send-brief lands the athlete on Train → Training even when a persisted
 * "Workouts"/"Exercises" segment would otherwise win). See
 * `ui/navigation/notificationRoute.ts`.
 */
export const TRAIN_ROUTE = "/(app)/(tabs)/train";

/** PER-144: the athlete's Coach tab, and the push type that opens it. */
export const COACH_TAB_ROUTE = "/(app)/(tabs)/coach";
export const COACH_SESSION_TYPE = "coach_session";

/**
 * Legacy → current path remaps. Extend additively as new producers emit
 * deep links. Keys are the raw `data.deepLink` values; values are valid
 * Expo Router paths.
 */
const LEGACY_REDIRECTS: Record<string, string> = {
  "/progress": "/(app)/(tabs)/you",
  "/notifications": "/(app)/notifications",
  "/profile/notifications": "/(app)/profile/notifications",
  // `nutrition_target_set_by_trainer` (core `setClientNutritionTarget`) emits
  // `/nutrition/targets`, which is not an app route. Passed through, it landed
  // on the root +not-found screen, which unmounts the (app) tree; AuthGate then
  // bounced back to the tabs and the remounted deep-link hook replayed the same
  // launching tap — a navigation loop that crashed with "Maximum update depth
  // exceeded" (PER-96). The athlete's Fuel Targets screen is the target.
  "/nutrition/targets": "/(app)/fuel/targets",
  "/nutrition": "/(app)/(tabs)/fuel",
};

/**
 * Custom-scheme deep links emitted by the backend (DB notification triggers +
 * handlers) look like `persistencemobile://<host>?<query>`. Map the known
 * hosts onto in-app routes. Unknown hosts fall back to Home so a tap never
 * dead-ends. Producers historically emitted these under `data.deeplink`
 * (lowercase) while the app reads `data.deepLink`; the adapters now tolerate
 * both, and this resolver normalises the scheme.
 *
 * Matches the app's custom scheme across variants (see `app.config.ts`):
 * `persistencemobile://`, `persistencemobile-staging://`,
 * `persistencemobile-dev://`. NOT `https://` or `exp://` — those fall
 * through to the existing path handling. Kept as a regex (rather than a
 * per-variant constant) so this module stays pure — no expo/Constants import
 * — while still resolving links from any variant's build.
 */
const APP_SCHEME_RE = /^persistencemobile(?:-[a-z0-9-]+)?:\/\//i;

const SCHEME_HOSTS: Record<string, string> = {
  requests: "/(app)/requests",
  clients: "/(app)/(tabs)/clients",
  profile: "/(app)/(tabs)/you",
  // M17 Send-brief — the coach_brief notification lands on the athlete
  // Training page (Train tab; the dispatch sites prime the Training segment).
  train: TRAIN_ROUTE,
  // Coach Mode Phase 8 (invite/QR) — a scanned/shared invite-code link
  // (`persistencemobile://accept-invite?code=X`) lands on the athlete
  // redeem screen, which reads `code` off the preserved query string.
  "accept-invite": "/(app)/accept-invite",
  "together/join": "/(app)/together/join",
  "together/partners": "/(app)/together/partners",
};

/**
 * Split a scheme "rest" (everything after `persistencemobile://`, or a bare
 * OS path with any single leading slash removed) into its first segment
 * (`host`) and the query string (including the leading `?`, or ""). Shared by
 * the notification resolver and the OS-linking redirect so both map hosts the
 * same way.
 */
function splitHostAndQuery(rest: string): { host: string; query: string } {
  const qIndex = rest.indexOf("?");
  return qIndex === -1
    ? { host: rest, query: "" }
    : { host: rest.slice(0, qIndex), query: rest.slice(qIndex) };
}

/**
 * PER-154: a form push's `persistencemobile://forms/<requestId>` opens that
 * form (C10o → C4f). A custom-scheme link rather than a bare path, so 1.2.0
 * (whose table has no `forms` host) falls back to Home instead of an
 * unknown route. Only a plain id is accepted.
 */
const FORM_LINK_RE = /^forms\/([A-Za-z0-9-]{1,64})$/;

/**
 * PER-254: a workout a partner logged for me opens its review, and one I
 * logged for partners (`sent/<clientWorkoutId>`) opens it with their statuses.
 */
const SENT_WORKOUT_LINK_RE =
  /^together\/sent-workouts\/((?:sent\/)?[A-Za-z0-9-]{1,64})$/;
function sentWorkoutRoute(host: string): string | null {
  const id = host.match(SENT_WORKOUT_LINK_RE)?.[1];
  return id && id !== "sent" ? `/(app)/together/sent-workouts/${id}` : null;
}

function resolveSchemeLink(rest: string): string {
  const { host, query } = splitHostAndQuery(rest);
  const sent = sentWorkoutRoute(host);
  if (sent) return sent;
  const form = host.match(FORM_LINK_RE);
  if (form) return `/(app)/forms/${form[1]}`;
  const base = SCHEME_HOSTS[host];
  if (!base) return HOME_ROUTE;
  return query ? `${base}${query}` : base;
}

/**
 * Resolve a deep link to a route. Returns Home for null/empty/unknown so
 * a tap always lands somewhere valid (never a dead route).
 */
export function resolveNotificationRoute(
  deepLink: string | null | undefined,
  notificationType?: string | null,
  relatedEntityId?: string | null,
): string {
  if (notificationType === "friend_request") return "/(app)/together/partners";
  // PER-130 (C10o): a form sent or a reminder opens that form (C4f). The
  // push carries no deep link; the request id is the related entity.
  if (
    (notificationType === "form_request" ||
      notificationType === "form_reminder") &&
    relatedEntityId
  ) {
    return `/(app)/forms/${encodeURIComponent(relatedEntityId)}`;
  }
  // PER-144: a session booked, moved, cancelled or reminded opens the Coach
  // tab with that session picked out. No deep link on the push (1.2.0 goes
  // Home); the session id is the related entity / `data.sessionId`.
  if (notificationType === COACH_SESSION_TYPE) {
    return relatedEntityId
      ? `${COACH_TAB_ROUTE}?sessionId=${encodeURIComponent(relatedEntityId)}`
      : COACH_TAB_ROUTE;
  }
  if (!deepLink) return HOME_ROUTE;
  const trimmed = deepLink.trim();
  if (trimmed === "") return HOME_ROUTE;
  const schemeMatch = trimmed.match(APP_SCHEME_RE);
  if (schemeMatch) {
    return resolveSchemeLink(trimmed.slice(schemeMatch[0].length));
  }
  if (LEGACY_REDIRECTS[trimmed]) return LEGACY_REDIRECTS[trimmed];
  // Already an absolute app path → pass through. Anything else is unknown.
  if (trimmed.startsWith("/")) return trimmed;
  return HOME_ROUTE;
}

/**
 * Rewrite an OS-level deep-link path onto an in-app route — the body of Expo
 * Router's `app/+native-intent.ts` `redirectSystemPath`.
 *
 * A QR scan or a shared invite link opens through the native `Linking`
 * pipeline, NOT the push-notification tap resolver, so a custom-scheme host
 * link (`persistencemobile://accept-invite?code=X`) would otherwise reach the
 * router as a bare `accept-invite?code=X` segment and dead-end on the
 * Unmatched route. Reusing the same `SCHEME_HOSTS` table keeps both entry
 * points in sync.
 *
 * Handles all three shapes Expo can hand us: a full custom-scheme URL, the
 * `Linking.createURL` canonical form (leading-slash path), and the legacy
 * host-form (no leading slash). Unlike `resolveNotificationRoute`, an
 * unrecognised path is returned UNCHANGED so Expo Router can still match it
 * normally — we only claim the known custom-scheme hosts.
 */
export function redirectSystemPathForDeepLink(
  path: string | null | undefined,
): string {
  if (!path) return HOME_ROUTE;
  // Strip the custom scheme if the OS handed us a full URL, then drop a single
  // leading slash so the first path segment lines up with the scheme-host keys.
  const pathSchemeMatch = path.match(APP_SCHEME_RE);
  const stripped = pathSchemeMatch
    ? path.slice(pathSchemeMatch[0].length)
    : path;
  const candidate = stripped.startsWith("/") ? stripped.slice(1) : stripped;

  // Auth callback is a two-segment host (`auth/callback`) that carries its
  // tokens in the fragment, which the callback screen reads off the raw launch
  // URL — so drop any query/fragment and land Expo Router on the bare route.
  // Handled ahead of the single-segment SCHEME_HOSTS lookup below; without a
  // matching route a cold open would dead-end on the Unmatched route.
  const pathOnly = candidate.split(/[?#]/)[0];
  if (pathOnly === AUTH_CALLBACK_HOST) return AUTH_CALLBACK_ROUTE;

  const { host, query } = splitHostAndQuery(candidate);
  const sent = sentWorkoutRoute(host);
  if (sent) return sent;
  const base = SCHEME_HOSTS[host];
  if (!base) return path;
  return query ? `${base}${query}` : base;
}
