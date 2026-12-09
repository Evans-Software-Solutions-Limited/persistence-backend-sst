/** Fixed browser destinations used by the deployed web app. */
export function webConnectSrcOrigins(supabaseOrigin: string): string[] {
  return [
    "'self'",
    supabaseOrigin,
    "https://itunes.apple.com",
    "https://www.facebook.com",
    "https://connect.facebook.net",
    "https://challenges.cloudflare.com",
    // Tradedoubler conversion beacons (PER-3, Blue Light Card offer).
    "https://tbs.tradedoubler.com",
    // Coach chat (PER-136): `stream-chat` calls the REST API and opens its
    // websocket on this host. `'self'` doesn't cover another host's wss://,
    // so both schemes are listed. Without them the browser blocks the
    // socket and the Messages screen sits on "You're offline".
    "https://chat.stream-io-api.com",
    "wss://chat.stream-io-api.com",
  ];
}
