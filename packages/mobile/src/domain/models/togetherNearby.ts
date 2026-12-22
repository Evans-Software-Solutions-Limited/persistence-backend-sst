/**
 * Release flag for Train together's Nearby connection (Wi-Fi / Bluetooth, no
 * internet). ON: the athlete chooses Nearby or Online.
 *
 * Off from 13 Dec 2026, when Brad's staging test found iPhone to iPhone never
 * connected. The join was rebuilt in PER-249, and Brad turned it back on
 * (22 Dec) so its device runs can use the staging build.
 *
 * The fallback, if those runs fail, is setting this to false. That hides
 * every Nearby surface: the connection choice and "Open nearby" audience on
 * the start sheet and Start a shared session, the nearby search on Join a
 * session, the hub's Nearby copy, "Use nearby or Wi-Fi instead" on the Online
 * sheet, and the default Who can join in Together settings. Nothing in the UI
 * then calls the lobby's host, browse, select or join, so the native Nearby
 * and LAN modules never start and no local network or Bluetooth permission
 * prompt is shown. Keep the "Nearby off" tests passing for that reason.
 */
export const TOGETHER_NEARBY_ENABLED: boolean = true;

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
