-- Rollback for 20261229180000_email_marketing_consent.sql (PER-266).
--
-- Roll back the core deploy FIRST: the API reads both tables.
--
-- This deletes the proof of every marketing-email answer and the record of who
-- unsubscribed. EXPORT BOTH TABLES before running it if either holds a row,
-- and send no marketing email until they are restored: Resend's own
-- unsubscribed flags stay, but nothing here would know who withdrew.
DROP TABLE IF EXISTS email_marketing_subscriptions;
DROP TABLE IF EXISTS email_marketing_consent_events;
