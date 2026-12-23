-- Rollback for 20261223160000_exercise_translations.sql (PER-246).
--
-- Roll back the core deploy FIRST: German exercise reads join this table.
-- Nothing is lost for good: the exercise seed fills it again from the repo.
DROP TABLE IF EXISTS exercise_translations;
