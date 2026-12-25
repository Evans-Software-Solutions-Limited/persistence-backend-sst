-- Rollback for 20261225150000_lock_down_public_functions.sql.
--
-- Reopens the app's functions to PUBLIC, which lets anon run them: only for a
-- database where something turned out to need that. Prefer one GRANT to the
-- role that needs it. Only the functions the migration closed are
-- reopened, by name. One created after this rollback is open by default again.
-- Undo 20261225150100 first if it is going back too.
-- Safe to re-run.

BEGIN;

SET LOCAL lock_timeout = '5s';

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
      AND p.proname IN (
        'can_user_create_workout', 'can_user_generate_ai_workout',
        'cancel_ai_trainer_subscription', 'cancel_trainer_invitation',
        'check_ai_generation_limit', 'check_and_update_pr',
        'check_professional_slots', 'check_trainer_slot_limit',
        'check_trainer_slots', 'cleanup_old_health_data',
        'coach_form_versions_immutable', 'create_ai_trainer_subscription',
        'create_friendship_notifications',
        'create_pt_relationship_notifications', 'create_test_user_direct',
        'decrement_usage_limit', 'delete_auth_user',
        'emit_registration_event', 'generate_random_username',
        'get_ai_gym_buddy_user_context', 'get_alternative_exercises',
        'get_detailed_workout_allowance', 'get_pricing_history',
        'get_profile_by_email_internal', 'get_role_setup_status',
        'get_shared_client_context', 'get_trainer_client_summary_data',
        'get_user_active_goals', 'get_user_health_summary',
        'get_user_professional_roles', 'get_user_stats',
        'get_user_subscription', 'get_user_subscription_details',
        'get_user_subscription_history', 'get_workout_metadata',
        'get_workout_metadata_single', 'gym_buddy_can_create_workouts',
        'gym_buddy_can_suggest_workouts', 'has_active_professional_role',
        'increment_usage_limit', 'preserve_business_voucher_redemption',
        'preserve_founding_checkout_account', 'process_pending_invitations',
        'professionals_share_client', 'record_nutrition_target_history',
        'register_device_token', 'reset_monthly_limits', 'set_primary_goal',
        'set_pt_relationship_activated_at', 'setup_subscription',
        'sync_exercise_to_algolia', 'trigger_check_pr',
        'trigger_increment_ai_limit', 'trigger_increment_workout_limit',
        'trigger_push_notification', 'trigger_update_subscription_limits',
        'try_consume_workout_allowance', 'unregister_device_token',
        'update_subscription_limits', 'update_subscription_pricing',
        'update_updated_at_column', 'user_can_access_feature',
        'user_has_ai_access', 'user_has_gym_buddy_access'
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
-- The schema stays: other helpers may live in it, and empty it is harmless.

COMMIT;
