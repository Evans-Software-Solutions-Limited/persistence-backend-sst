-- Rollback for 20261223200000_notification_templates.sql (PER-246).
--
-- Roll back the core deploy FIRST: notification writes and reads name these
-- columns. The titles and messages people see are kept.
ALTER TABLE notifications
  DROP COLUMN IF EXISTS template_key,
  DROP COLUMN IF EXISTS params;
