-- PER-246 (localisation) — which template a notification was written from.
--
-- `title` and `message` stay what every app version shows, written in the
-- recipient's language when the notification is sent (L7). These two columns
-- record the template and its values. NULL for someone's own words with no
-- template, for rows written by triggers, and for every existing row.
--
-- Additive and idempotent: nullable columns with no default don't rewrite the
-- table, and code that doesn't know them is unaffected.
-- Rollback: supabase/rollbacks/20261223200000_notification_templates.sql

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS template_key text,
  ADD COLUMN IF NOT EXISTS params jsonb;

COMMENT ON COLUMN notifications.template_key IS 'PER-246: the template title and message were written from (core notificationText.ts). NULL = none.';
COMMENT ON COLUMN notifications.params IS 'PER-246: the values the template was filled with.';
