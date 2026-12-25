-- Removes what is left of the pre-SST backend, and pins five search paths.
--
--   * create_test_user_direct, delete_auth_user: test helpers nothing calls.
--     Accounts are deleted through the Supabase Auth admin API.
--   * The push trigger: it called an Edge Function that is not in this repo.
--     The API sends pushes itself (notificationDispatcher.ts).
--   * The Algolia trigger: search runs on Postgres. It only logged a warning
--     for every exercise written.
--   * Four avatar policies: avatars live in S3 (profilesAvatarHandler.ts). The
--     empty `avatars` bucket is deleted from the dashboard, not here.
--   * idx_workout_exercises_workout: a copy of idx_workout_exercises_workout_id.
--
-- Idempotent. Rollback: supabase/rollbacks/20261225150100_remove_unused_supabase_objects.sql

BEGIN;

-- Fail instead of queueing the app behind this migration's locks.
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS notification_push_trigger ON public.notifications;
DROP FUNCTION IF EXISTS public.trigger_push_notification();

DROP TRIGGER IF EXISTS exercise_algolia_sync ON public.exercises;
DROP FUNCTION IF EXISTS public.sync_exercise_to_algolia();

DROP FUNCTION IF EXISTS public.create_test_user_direct(text, text);
DROP FUNCTION IF EXISTS public.delete_auth_user(uuid);

-- Storage may not be enabled everywhere (as in 006).
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Users can upload avatars to their own folder" ON storage.objects;
    DROP POLICY IF EXISTS "Users can update their own avatars" ON storage.objects;
    DROP POLICY IF EXISTS "Users can delete their own avatars" ON storage.objects;
    DROP POLICY IF EXISTS "Public can view avatars" ON storage.objects;
  END IF;
END $$;

-- Only while its twin is there and defined the same, name aside.
DO $$
DECLARE
  spare regclass := to_regclass('public.idx_workout_exercises_workout');
  kept regclass := to_regclass('public.idx_workout_exercises_workout_id');
BEGIN
  IF spare IS NULL THEN
    RETURN;
  END IF;
  IF kept IS NULL OR
     split_part(pg_get_indexdef(spare), ' ON ', 2)
       IS DISTINCT FROM split_part(pg_get_indexdef(kept), ' ON ', 2) THEN
    RAISE EXCEPTION 'idx_workout_exercises_workout has no identical twin; not dropping it';
  END IF;
  DROP INDEX public.idx_workout_exercises_workout;
END $$;

ALTER FUNCTION public.cleanup_old_health_data() SET search_path = public;
ALTER FUNCTION public.coach_form_versions_immutable() SET search_path = public;
ALTER FUNCTION public.get_workout_metadata(uuid[]) SET search_path = public;
ALTER FUNCTION public.get_workout_metadata_single(uuid) SET search_path = public;
ALTER FUNCTION public.set_pt_relationship_activated_at() SET search_path = public;

COMMIT;
