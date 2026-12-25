-- Rollback for 20261225150000_lock_down_public_functions.sql.
--
-- Reopens the app's functions to PUBLIC, which lets anon run them: only for a
-- database where something turned out to need that. Prefer one GRANT to the
-- role that needs it. Functions that were already closed to anon before
-- the migration stay closed. Undo 20261225150100 first if it is going back too.
-- Safe to re-run.

BEGIN;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;

DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND pg_has_role(p.proowner, 'USAGE')
      AND p.proname NOT IN (
        'end_translation_consent', 'forget_agreed_translations',
        'forget_client_text', 'forget_client_text_translations',
        'forget_content_translations', 'handle_new_user',
        'keep_translation_consents'
      )
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass
          AND d.objid = p.oid
          AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('GRANT EXECUTE ON ROUTINE %s TO PUBLIC', f);
  END LOOP;
END $$;

ALTER FUNCTION public.trigger_check_pr() SECURITY INVOKER;
ALTER FUNCTION public.trigger_increment_workout_limit() SECURITY INVOKER;
ALTER FUNCTION public.trigger_increment_ai_limit() SECURITY INVOKER;
ALTER FUNCTION public.trigger_update_subscription_limits() SECURITY INVOKER;
ALTER FUNCTION public.check_trainer_slot_limit() SECURITY INVOKER;

ALTER POLICY "Users can create workouts within subscription limits"
  ON public.workouts
  WITH CHECK (
    created_by = auth.uid() AND public.can_user_create_workout(auth.uid())
  );

ALTER POLICY "Users can share workouts with Basic+ subscription"
  ON public.workouts
  USING (
    created_by = auth.uid()
    AND (
      visibility = 'private'
      OR (
        visibility IN ('friends', 'public')
        AND EXISTS (
          SELECT 1 FROM public.get_user_subscription(auth.uid())
          WHERE tier_name IN ('basic', 'premium')
        )
      )
    )
  );

ALTER POLICY "Users can create AI conversations with AI access"
  ON public.ai_conversations
  WITH CHECK (user_id = auth.uid() AND public.user_has_ai_access(auth.uid()));

ALTER POLICY "Trainers can create PT relationships"
  ON public.pt_client_relationships
  WITH CHECK (
    trainer_id = auth.uid()
    AND (
      is_ai_trainer = true
      OR (
        is_ai_trainer = false
        AND (public.check_trainer_slots(trainer_id)->>'has_slots')::boolean = true
      )
    )
  );

DROP FUNCTION IF EXISTS private.can_create_workout();
DROP FUNCTION IF EXISTS private.subscription_tier();
DROP FUNCTION IF EXISTS private.has_ai_access();
DROP FUNCTION IF EXISTS private.has_trainer_slots();
DROP SCHEMA IF EXISTS private;

COMMIT;
