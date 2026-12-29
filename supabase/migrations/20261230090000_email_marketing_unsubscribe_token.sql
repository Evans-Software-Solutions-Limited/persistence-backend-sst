-- PER-266 (PR 2): each email on the marketing record gets its own unsubscribe
-- token, so the link in an email works without signing in and carries no
-- address. It is random (two v4 UUIDs, 244 random bits), never derived from
-- the email, and never changes: an old email's link keeps working.
--
-- Adding the column with a volatile default gives every existing row its own
-- value. Additive and idempotent. Rollback:
-- supabase/rollbacks/20261230090000_email_marketing_unsubscribe_token.sql

ALTER TABLE email_marketing_subscriptions
  ADD COLUMN IF NOT EXISTS unsubscribe_token text NOT NULL
  DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

CREATE UNIQUE INDEX IF NOT EXISTS email_marketing_subscriptions_token_uq
  ON email_marketing_subscriptions (unsubscribe_token);

-- When we last set out to tell Resend this address is unsubscribed. Resend
-- reports every change of that flag back to our webhook, our own included;
-- this is how the webhook tells the echo of our own push from the person's
-- unsubscribe through Resend's link while a newer yes is waiting to sync.
ALTER TABLE email_marketing_subscriptions
  ADD COLUMN IF NOT EXISTS resend_off_sent_at timestamptz;
