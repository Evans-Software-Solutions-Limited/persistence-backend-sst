-- Rollback for 20261224090000_content_translations.sql (PER-246).
--
-- Turn TRANSLATION_ENABLED off (or roll back the core deploy) FIRST: reads look
-- in this table while it is on. Reports are lost; translations can be made
-- again, and the originals are untouched.
DROP TRIGGER IF EXISTS forget_translations ON workouts;
DROP TRIGGER IF EXISTS forget_translations ON workout_exercises;
DROP TRIGGER IF EXISTS forget_translations ON workout_programs;
DROP TRIGGER IF EXISTS forget_translations ON coach_forms;
DROP TRIGGER IF EXISTS forget_translations ON coach_form_versions;
DROP TRIGGER IF EXISTS forget_translations ON nutrition_plans;
DROP TRIGGER IF EXISTS forget_translations ON nutrition_plan_meals;
DROP TRIGGER IF EXISTS forget_translations ON nutrition_plan_assignments;
DROP TRIGGER IF EXISTS forget_translations ON coach_resources;
DROP TRIGGER IF EXISTS forget_translations ON notifications;
DROP FUNCTION IF EXISTS forget_content_translations();
DROP TABLE IF EXISTS content_translation_reports;
DROP TABLE IF EXISTS content_translations;
