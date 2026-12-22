/**
 * Release flag for Train together's Nearby connection (Wi-Fi / Bluetooth, no
 * internet). OFF: Online is the only way to connect.
 *
 * Brad's staging test (13 Dec 2026): iPhone to iPhone, Nearby never connected
 * and its search found no phones, while Online worked. Until Nearby is
 * reliable, every Nearby surface is hidden: the connection choice and "Open
 * nearby" audience on the start sheet and Start a shared session, the nearby
 * search on Join a session, the hub's Nearby copy, "Use nearby or Wi-Fi
 * instead" on the Online sheet, and the default Who can join in Together
 * settings. With the flag off nothing in the UI calls the lobby's host,
 * browse, select or join, so the native Nearby and LAN modules never start
 * and no local network or Bluetooth permission prompt is shown.
 *
 * The Nearby code stays in place behind this one constant so it can come back
 * once it works: set it to true.
 */
export const TOGETHER_NEARBY_ENABLED: boolean = false;

/**
 * Whether an iPhone host is also advertised on Google Nearby, beside its own
 * LAN and peer-to-peer Wi-Fi advert (PER-249).
 *
 * On: it is the only way an Android guest finds an iPhone with no shared
 * Wi-Fi. An iPhone guest may be offered the Google Nearby copy when the LAN
 * one is slow to appear; a connect that fails there falls back to LAN.
 * Turn off if the device tests show the extra advert doing harm: iPhone to
 * iPhone and shared Wi-Fi keep working, Android with no network does not.
 */
export const IPHONE_HOST_ADVERTISES_GOOGLE_NEARBY: boolean = true;
