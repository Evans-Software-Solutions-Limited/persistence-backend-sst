/**
 * The wording of the agreement to have what a client and their coach write to
 * each other translated (`consent.translation.*` in the account texts, PER-246
 * canvas H2 and H11). The app sends it with the client's choice, so the server
 * records what they were really shown.
 *
 * Change it whenever that wording changes in meaning, or in who gets the text.
 * Everyone is then asked again, and nothing is translated until they agree.
 */
export const TRANSLATION_CONSENT_VERSION = "translation-v1-2026-12";
