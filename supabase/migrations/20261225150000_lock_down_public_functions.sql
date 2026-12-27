-- Nobody but the server may run the app's own functions in `public`.
--
-- 20260626104612 revoked EXECUTE from anon and authenticated but not from
-- PUBLIC, the grant Postgres gives every new function, so both roles could
-- still run them (SECURITY DEFINER ones included). Clients never call these
-- functions: the API connects as `postgres`, and the Data API is off.
--
-- What still needs a function, and under which role:
--   * Triggers. The role is checked when the trigger is created, not when it
--     fires, so none needs a grant. That covers signup, where
--     supabase_auth_admin fires handle_new_user and emit_registration_event
--     (both SECURITY DEFINER). Five trigger functions are not SECURITY DEFINER
--     and call another function as whoever wrote the row; they become so below.
--   * Four row level security policies, evaluated as `authenticated`. They now
--     go through `private`, a schema the Data API does not expose
--     (supabase/config.toml), and can only ask about the caller.
--   * Views, defaults, generated columns, Auth hooks: none calls one.
--
-- Extension functions (pg_trgm and others) are left alone, or search breaks.
--
-- Idempotent. Rollback: supabase/rollbacks/20261225150000_lock_down_public_functions.sql

BEGIN;

-- Fail instead of queueing the app behind this migration's locks.
SET LOCAL lock_timeout = '5s';

-- 1. New functions. Only the role-wide form can remove the built-in PUBLIC
--    grant; the grants to anon and authenticated are Supabase's, per schema.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;

-- 2. What the policies ask, about the caller only.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.can_create_workout()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.can_user_create_workout(auth.uid()) $$;

CREATE OR REPLACE FUNCTION private.subscription_tier()
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT tier_name FROM public.get_user_subscription(auth.uid()) $$;

CREATE OR REPLACE FUNCTION private.has_ai_access()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.user_has_ai_access(auth.uid()) $$;

CREATE OR REPLACE FUNCTION private.has_trainer_slots()
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT (public.check_trainer_slots(auth.uid())->>'has_slots')::boolean $$;

REVOKE ALL ON FUNCTION
  private.can_create_workout(), private.subscription_tier(),
  private.has_ai_access(), private.has_trainer_slots()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  private.can_create_workout(), private.subscription_tier(),
  private.has_ai_access(), private.has_trainer_slots()
  TO authenticated, service_role;

ALTER POLICY "Users can create workouts within subscription limits"
  ON public.workouts
  WITH CHECK (created_by = auth.uid() AND private.can_create_workout());

ALTER POLICY "Users can share workouts with Basic+ subscription"
  ON public.workouts
  USING (
    created_by = auth.uid()
    AND (
      visibility = 'private'
      OR (
        visibility IN ('friends', 'public')
        AND private.subscription_tier() IN ('basic', 'premium')
      )
    )
  );

ALTER POLICY "Users can create AI conversations with AI access"
  ON public.ai_conversations
  WITH CHECK (user_id = auth.uid() AND private.has_ai_access());

ALTER POLICY "Trainers can create PT relationships"
  ON public.pt_client_relationships
  WITH CHECK (
    trainer_id = auth.uid()
    AND (
      is_ai_trainer = true
      OR (is_ai_trainer = false AND private.has_trainer_slots())
    )
  );

-- 3. Trigger functions that call a function revoked below. `postgres` already
--    owns them and is who the API connects as, so nothing changes for it.
ALTER FUNCTION public.trigger_check_pr() SECURITY DEFINER;
ALTER FUNCTION public.trigger_increment_workout_limit() SECURITY DEFINER;
ALTER FUNCTION public.trigger_increment_ai_limit() SECURITY DEFINER;
ALTER FUNCTION public.trigger_update_subscription_limits() SECURITY DEFINER;
ALTER FUNCTION public.check_trainer_slot_limit() SECURITY DEFINER;

-- 4. Every function the app owns in `public`, by catalogue, not by name, so
--    none is missed. One owned by a role we cannot act for is reported.
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS signature,
           pg_has_role(p.proowner, 'USAGE') AS ours
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass
          AND d.objid = p.oid
          AND d.deptype = 'e'
      )
  LOOP
    IF f.ours THEN
      EXECUTE format(
        'REVOKE EXECUTE ON ROUTINE %s FROM PUBLIC, anon, authenticated',
        f.signature
      );
      EXECUTE format('GRANT EXECUTE ON ROUTINE %s TO service_role', f.signature);
    ELSE
      RAISE WARNING 'Not ours, still open: %', f.signature;
    END IF;
  END LOOP;
END $$;

COMMIT;
