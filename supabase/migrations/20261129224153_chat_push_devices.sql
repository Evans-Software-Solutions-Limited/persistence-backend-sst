-- PER-153 — which Stream user holds each phone's chat push device.
--
-- Additive and idempotent. Re-running it is a no-op; no existing table or
-- column changes. Rollback: supabase/rollbacks/20261129224153_chat_push_devices.sql
--
-- Athlete phones register their Stream push device through our server
-- (`POST /chat/devices`), not with Stream directly. The server records the
-- holder here, so it can:
--   * take a token off its old holder before giving it to the new one (a
--     second athlete signing in on the same phone), and
--   * release a token from whoever holds it when the phone signed out while
--     offline (`POST /chat/devices/release`, unauthenticated: holding the
--     native token is the proof).
--
-- One row per token: a phone's token belongs to at most one user. The raw
-- token is kept because Stream needs it to remove the device; it is never
-- logged. Coaches never register (they get message pushes from coach events).
-- `user_id` cascades with the profile, like the other per-user tables: the
-- account purge hard-deletes the profile row (its final step), so an erased
-- account's rows, raw tokens included, go with it. Stream itself is cleared
-- by `eraseChatUser` (the Stream user is hard-deleted with its devices).
-- Service-role only (RLS on, no policies): read and written through the core
-- API, which authorizes explicitly.

CREATE TABLE IF NOT EXISTS chat_push_devices (
  token       text PRIMARY KEY CHECK (char_length(token) BETWEEN 1 AND 512),
  provider    text NOT NULL CHECK (provider IN ('apn', 'firebase')),
  user_id     uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_push_devices_user_idx
  ON chat_push_devices (user_id);

ALTER TABLE chat_push_devices ENABLE ROW LEVEL SECURITY;
