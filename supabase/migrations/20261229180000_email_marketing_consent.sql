-- PER-266 (PR 1): who has asked for marketing email ("Email updates"), and the
-- proof of each answer.
--
-- 1. email_marketing_consent_events: append-only. One row each time someone
--    says yes ('grant'), says no when asked ('decline') or stops a yes
--    ('withdraw'). It keeps the email, the account if there was one, the
--    basis, the wording they were shown, where they answered and the campaign.
-- 2. email_marketing_subscriptions: where each email stands now, one row per
--    email, plus whether that state has reached Resend yet. A website sign-up
--    has no account (user_id NULL) and is linked when that email gets one.
--
-- Nothing here reads or writes profiles.marketing_consent. That column is
-- advertising-measurement (Meta) consent, a different choice.
--
-- Keyed by email, not account: an unsubscribe has to outlive the account, so
-- a purged account's email stays here as "do not email" (user_id goes NULL).
--
-- Server-only: RLS on, no policies, as data_sharing_consents. Additive and
-- idempotent; no row is written here. Rollback:
-- supabase/rollbacks/20261229180000_email_marketing_consent.sql

CREATE TABLE IF NOT EXISTS email_marketing_consent_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Lower case, trimmed.
  email text NOT NULL,
  -- The account that answered, if signed in. No foreign key: the history must
  -- not change when an account is purged.
  user_id uuid,
  action text NOT NULL,
  -- Set for a grant only. (The check names IS NOT NULL: a NULL basis would
  -- otherwise make the whole check NULL, which Postgres lets through.)
  basis text,
  -- The wording shown (emailUpdates/surfaces.ts).
  wording_version text NOT NULL,
  surface text NOT NULL,
  campaign text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_marketing_consent_events_action_check
    CHECK (action IN ('grant', 'decline', 'withdraw')),
  CONSTRAINT email_marketing_consent_events_basis_check
    CHECK (
      (action = 'grant' AND basis IS NOT NULL
        AND basis IN ('consent', 'soft_opt_in'))
      OR (action <> 'grant' AND basis IS NULL)
    ),
  CONSTRAINT email_marketing_consent_events_email_check
    CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 320),
  CONSTRAINT email_marketing_consent_events_text_check
    CHECK (
      char_length(wording_version) BETWEEN 1 AND 64
      AND char_length(surface) BETWEEN 1 AND 64
      AND (campaign IS NULL OR char_length(campaign) BETWEEN 1 AND 60)
    )
);
CREATE INDEX IF NOT EXISTS email_marketing_consent_events_email_idx
  ON email_marketing_consent_events (email, id DESC);
CREATE INDEX IF NOT EXISTS email_marketing_consent_events_user_idx
  ON email_marketing_consent_events (user_id)
  WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS email_marketing_subscriptions (
  email text PRIMARY KEY,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  -- subscribed: may be emailed. declined: asked, said no, never subscribed.
  -- unsubscribed: was subscribed and stopped.
  status text NOT NULL,
  -- Of the yes in force; NULL unless subscribed.
  basis text,
  -- Where and under which wording the yes in force was given (or, when not
  -- subscribed, the latest answer).
  surface text NOT NULL,
  campaign text,
  wording_version text NOT NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  -- Set whenever the state changes; cleared once Resend has it. NULL = in step.
  sync_needed_at timestamptz,
  sync_attempts integer NOT NULL DEFAULT 0,
  -- Goes up with every change of state. A push clears sync_needed_at only if
  -- this is still the version it sent.
  sync_version integer NOT NULL DEFAULT 0,
  -- One push per email at a time: set while a push is in flight, so two can
  -- never reach Resend out of order. Expires by itself if the push dies.
  sync_lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_marketing_subscriptions_status_check
    CHECK (status IN ('subscribed', 'declined', 'unsubscribed')),
  CONSTRAINT email_marketing_subscriptions_basis_check
    CHECK (
      (status = 'subscribed' AND basis IS NOT NULL
        AND basis IN ('consent', 'soft_opt_in'))
      OR (status <> 'subscribed' AND basis IS NULL)
    ),
  CONSTRAINT email_marketing_subscriptions_email_check
    CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 320)
);
-- One row per account.
CREATE UNIQUE INDEX IF NOT EXISTS email_marketing_subscriptions_user_uq
  ON email_marketing_subscriptions (user_id)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_marketing_subscriptions_sync_idx
  ON email_marketing_subscriptions (sync_needed_at)
  WHERE sync_needed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_marketing_subscriptions_status_idx
  ON email_marketing_subscriptions (status, surface);

ALTER TABLE email_marketing_consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_marketing_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON email_marketing_consent_events FROM anon, authenticated;
REVOKE ALL ON email_marketing_subscriptions FROM anon, authenticated;

COMMENT ON TABLE email_marketing_consent_events IS 'Append-only history of marketing-email answers (PER-266). Backend-only: RLS on, no policies. Never updated or deleted by the app.';
COMMENT ON TABLE email_marketing_subscriptions IS 'Current marketing-email state per email (PER-266), kept in step with one Resend list. Backend-only: RLS on, no policies.';
