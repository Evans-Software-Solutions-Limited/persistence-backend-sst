-- Rollback for 20261230090000_email_marketing_unsubscribe_token.sql.
-- Links already sent stop working; the record of who agreed is untouched.
DROP INDEX IF EXISTS email_marketing_subscriptions_token_uq;
ALTER TABLE email_marketing_subscriptions DROP COLUMN IF EXISTS unsubscribe_token;
ALTER TABLE email_marketing_subscriptions DROP COLUMN IF EXISTS resend_off_sent_at;
