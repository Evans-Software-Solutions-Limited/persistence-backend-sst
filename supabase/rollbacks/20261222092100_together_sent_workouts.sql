-- Rollback for 20261222092100_together_sent_workouts.sql.
-- Roll back the core deploy first: it reads these tables. Workouts still
-- waiting are lost; ones already saved stay in workout_sessions.
DROP TABLE IF EXISTS public.together_one_phone_settings;
DROP TABLE IF EXISTS public.together_partner_permissions;
DROP TABLE IF EXISTS public.together_sent_workouts;
