-- Rollback for 20261205143000_chat_channels_coach_replied_at.sql (PER-222).
--
-- Roll back the core deploy FIRST: the Stream webhook writes this column and
-- every chat_channels read selects it. The previous core build never reads
-- it, so dropping it loses only the band's "replied" signal.
ALTER TABLE chat_channels DROP COLUMN IF EXISTS coach_replied_at;
