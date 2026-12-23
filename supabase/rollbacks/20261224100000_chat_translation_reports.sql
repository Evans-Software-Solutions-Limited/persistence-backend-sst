-- Rollback for 20261224100000_chat_translation_reports.sql (PER-246).
--
-- Roll back the core deploy FIRST: "Report translation" writes here. The
-- reports are lost; messages and translations are in Stream and untouched.
DROP TABLE IF EXISTS chat_translation_reports;
