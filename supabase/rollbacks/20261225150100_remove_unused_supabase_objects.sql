-- Rollback for 20261225150100_remove_unused_supabase_objects.sql.
--
-- Puts everything back as it was: bodies from 005, 011 and 012, search paths
-- from 20260626104757, avatar policies from 006. Only `postgres` and
-- service_role can run the functions afterwards; the older, wider grants come
-- back with 20261225150000's rollback, which runs after this one.
-- Safe to re-run.

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.create_test_user_direct(p_email TEXT, p_password TEXT)
RETURNS UUID AS $$
DECLARE
    v_user_id UUID;
    v_salt TEXT;
BEGIN
    SET LOCAL search_path = public, extensions;
    v_user_id := gen_random_uuid();
    v_salt := extensions.gen_salt('bf');

    INSERT INTO auth.users (
        id, instance_id, aud, role, email, encrypted_password,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
        v_user_id,
        '00000000-0000-0000-0000-000000000000'::uuid,
        'authenticated', 'authenticated', p_email,
        crypt(p_password, v_salt),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{}'::jsonb,
        NOW(), NOW()
    );

    INSERT INTO public.profiles (
        id, email, full_name, role, fitness_level
    ) VALUES (
        v_user_id, p_email, '', 'user'::user_role, 'beginner'::fitness_level
    ) ON CONFLICT (id) DO NOTHING;

    RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.delete_auth_user(p_user_id UUID)
RETURNS VOID AS $$
BEGIN
    DELETE FROM auth.users WHERE id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.trigger_push_notification()
RETURNS TRIGGER AS $$
DECLARE
    v_device_count INTEGER;
    v_supabase_url TEXT;
    v_service_role_key TEXT;
    v_edge_function_url TEXT;
BEGIN
    -- Check if user has active devices
    SELECT COUNT(*) INTO v_device_count
    FROM user_devices
    WHERE user_id = NEW.user_id
    AND is_active = true;

    -- Only send push notification if user has devices registered
    IF v_device_count = 0 THEN
        RETURN NEW;
    END IF;

    -- Get Supabase URL and service role key from app.settings table
    SELECT
        (SELECT value FROM app.settings WHERE key = 'supabase_url'),
        (SELECT value FROM app.settings WHERE key = 'service_role_key')
    INTO v_supabase_url, v_service_role_key;

    -- If settings not configured, skip push notification
    IF v_supabase_url IS NULL OR v_supabase_url = '' THEN
        RAISE WARNING 'Supabase URL not configured in app.settings. Skipping push notification.';
        RETURN NEW;
    END IF;

    IF v_service_role_key IS NULL OR v_service_role_key = '' THEN
        RAISE WARNING 'Service role key not configured in app.settings. Skipping push notification.';
        RETURN NEW;
    END IF;

    -- Construct Edge Function URL
    v_edge_function_url := v_supabase_url || '/functions/v1/send-push-notification';

    -- Call Edge Function asynchronously via pg_net (non-blocking)
    -- Use service role key to bypass RLS and allow internal calls
    -- pg_net.http_post accepts body as JSONB directly
    PERFORM net.http_post(
        url := v_edge_function_url,
        headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || v_service_role_key,
            'X-Internal-Call', 'true'  -- Flag to indicate internal call from trigger
        ),
        body := jsonb_build_object(
            'user_id', NEW.user_id::text,
            'title', NEW.title,
            'message', NEW.message,
            'data', COALESCE(NEW.data, '{}'::jsonb),
            'notification_type', NEW.type,
            'internal_call', true  -- Flag in body as well for Edge Function to detect
        )
    );

    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        -- Log error but don't fail the notification insert
        RAISE WARNING 'Error calling push notification Edge Function: %', SQLERRM;
        RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.sync_exercise_to_algolia()
RETURNS TRIGGER AS $$
DECLARE
  action_type TEXT;
  exercise_id_val UUID;
  supabase_url TEXT;
  service_role_key TEXT;
BEGIN
  -- Determine action type
  IF TG_OP = 'DELETE' THEN
    action_type := 'delete';
    exercise_id_val := OLD.id;
  ELSE
    action_type := CASE WHEN TG_OP = 'INSERT' THEN 'create' ELSE 'update' END;
    exercise_id_val := NEW.id;
  END IF;

  -- Get Supabase URL and service role key from app.settings table
  -- Same pattern as push notification trigger (migration 011)
  SELECT
    (SELECT value FROM app.settings WHERE key = 'supabase_url'),
    (SELECT value FROM app.settings WHERE key = 'service_role_key')
  INTO supabase_url, service_role_key;

  -- If settings not configured, skip Algolia sync
  IF supabase_url IS NULL OR supabase_url = '' THEN
    RAISE WARNING 'Supabase URL not configured in app.settings. Skipping Algolia sync.';
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  IF service_role_key IS NULL OR service_role_key = '' THEN
    RAISE WARNING 'Service role key not configured in app.settings. Skipping Algolia sync.';
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  -- Call Edge Function via HTTP (async, non-blocking)
  -- Use service role key to bypass RLS and allow internal calls
  -- pg_net.http_post accepts body as JSONB directly
  PERFORM net.http_post(
    url := supabase_url || '/functions/v1/sync-exercise-to-algolia',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_role_key,
      'X-Internal-Call', 'true'  -- Flag to indicate internal call from trigger
    ),
    body := jsonb_build_object(
      'exercise_id', exercise_id_val,
      'action', action_type,
      'internal_call', true  -- Flag in body as well for Edge Function to detect
    )
  );

  -- Return appropriate record
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't fail the transaction
    RAISE WARNING 'Failed to sync exercise to Algolia: %', SQLERRM;
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    ELSE
      RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

ALTER FUNCTION public.create_test_user_direct(text, text) SET search_path = public;
ALTER FUNCTION public.delete_auth_user(uuid) SET search_path = public;
ALTER FUNCTION public.trigger_push_notification() SET search_path = public;
ALTER FUNCTION public.sync_exercise_to_algolia() SET search_path = public;

DROP TRIGGER IF EXISTS notification_push_trigger ON public.notifications;
CREATE TRIGGER notification_push_trigger
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.trigger_push_notification();

DROP TRIGGER IF EXISTS exercise_algolia_sync ON public.exercises;
CREATE TRIGGER exercise_algolia_sync
  AFTER INSERT OR UPDATE OR DELETE ON public.exercises
  FOR EACH ROW EXECUTE FUNCTION public.sync_exercise_to_algolia();

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
        -- Policy 1: Users can only upload files named "avatar.{ext}" to their own folder
        -- Path restriction: avatars/{userId}/avatar.{ext}
        -- Filename restriction: Must be named "avatar.{ext}" (prevents multiple avatars)
        -- File type restriction: Only image extensions allowed
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'storage'
            AND tablename = 'objects'
            AND policyname = 'Users can upload avatars to their own folder'
        ) THEN
            CREATE POLICY "Users can upload avatars to their own folder"
            ON storage.objects
            FOR INSERT
            TO authenticated
            WITH CHECK (
                bucket_id = 'avatars'
                AND (storage.foldername(name))[1] = auth.uid()::text
                AND array_length(storage.foldername(name), 1) = 1
                AND (storage.filename(name)) LIKE 'avatar.%'
                AND (storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp', 'gif')
            );
        END IF;

        -- Policy 2: Users can update their own avatars (must be named "avatar.{ext}")
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'storage'
            AND tablename = 'objects'
            AND policyname = 'Users can update their own avatars'
        ) THEN
            CREATE POLICY "Users can update their own avatars"
            ON storage.objects
            FOR UPDATE
            TO authenticated
            USING (
                bucket_id = 'avatars'
                AND (storage.foldername(name))[1] = auth.uid()::text
                AND array_length(storage.foldername(name), 1) = 1
                AND (storage.filename(name)) LIKE 'avatar.%'
            )
            WITH CHECK (
                bucket_id = 'avatars'
                AND (storage.foldername(name))[1] = auth.uid()::text
                AND array_length(storage.foldername(name), 1) = 1
                AND (storage.filename(name)) LIKE 'avatar.%'
                AND (storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp', 'gif')
            );
        END IF;

        -- Policy 3: Users can delete their own avatars
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'storage'
            AND tablename = 'objects'
            AND policyname = 'Users can delete their own avatars'
        ) THEN
            CREATE POLICY "Users can delete their own avatars"
            ON storage.objects
            FOR DELETE
            TO authenticated
            USING (
                bucket_id = 'avatars'
                AND (storage.foldername(name))[1] = auth.uid()::text
                AND array_length(storage.foldername(name), 1) = 1
            );
        END IF;

        -- Policy 4: Public read access (for displaying avatars)
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'storage'
            AND tablename = 'objects'
            AND policyname = 'Public can view avatars'
        ) THEN
            CREATE POLICY "Public can view avatars"
            ON storage.objects
            FOR SELECT
            TO public
            USING (bucket_id = 'avatars');
        END IF;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_workout_exercises_workout
  ON public.workout_exercises (workout_id);

ALTER FUNCTION public.cleanup_old_health_data() RESET search_path;
ALTER FUNCTION public.coach_form_versions_immutable() RESET search_path;
ALTER FUNCTION public.get_workout_metadata(uuid[]) RESET search_path;
ALTER FUNCTION public.get_workout_metadata_single(uuid) RESET search_path;
ALTER FUNCTION public.set_pt_relationship_activated_at() RESET search_path;

COMMIT;
