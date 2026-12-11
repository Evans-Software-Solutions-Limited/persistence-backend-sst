-- Rollback for 20261210160000_drop_invite_client_by_email.sql.
--
-- Recreates `public.invite_client_by_email(uuid, text, text)` exactly as it
-- stood before the drop: the body and comment from
-- 007_trainer_invitations_and_push_notifications.sql, the pinned search_path
-- from 20260626104757_set_search_path_security_definer_functions.sql and the
-- anon revoke from 20260626104612_revoke_anon_execute_security_definer_functions.sql.
--
-- Only roll back if something outside this repo turns out to call the RPC:
-- the function tells its caller whether an email has an account, which is
-- why it was dropped. Safe to re-run (CREATE OR REPLACE, ALTER, REVOKE).

BEGIN;

CREATE OR REPLACE FUNCTION public.invite_client_by_email(
    p_trainer_id UUID,
    p_client_email TEXT,
    p_relationship_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_client_profile RECORD;
    v_invitation_id UUID;
    v_relationship_id UUID;
    v_result JSONB;
    v_current_user_id UUID;
    v_auth_user_id UUID;
BEGIN
    -- Set search path to ensure we're using the right schema
    SET LOCAL search_path = public;
    -- Get current authenticated user
    v_current_user_id := auth.uid();
    
    IF v_current_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;
    
    -- Verify that the caller is the trainer they claim to be
    IF v_current_user_id != p_trainer_id THEN
        RAISE EXCEPTION 'Unauthorized: Cannot create invitations for other trainers';
    END IF;
    
    -- Normalize email (lowercase)
    p_client_email := lower(trim(p_client_email));
    
    -- Validate email format (basic check)
    IF p_client_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' THEN
        RAISE EXCEPTION 'Invalid email format';
    END IF;
    
    -- Check if trainer exists and is a trainer
    -- Use SECURITY DEFINER privileges to bypass RLS
    IF NOT EXISTS (
        SELECT 1 FROM profiles 
        WHERE id = p_trainer_id 
            AND role IN ('personal_trainer', 'physiotherapist')
    ) THEN
        RAISE EXCEPTION 'User is not a trainer';
    END IF;
    
    -- Check if client email matches trainer's email (prevent self-invitation)
    IF EXISTS (
        SELECT 1 FROM profiles 
        WHERE id = p_trainer_id 
        AND lower(email) = p_client_email
    ) THEN
        RAISE EXCEPTION 'Cannot invite yourself';
    END IF;
    
    -- Check if user with this email already exists
    -- IMPORTANT: SECURITY DEFINER functions should bypass RLS, but Supabase applies RLS based on auth.uid()
    -- Solution: Use helper function that queries auth.users first (no RLS), then gets profile by ID
    -- The helper function is SECURITY DEFINER and returns full profile record directly
    BEGIN
        SELECT * INTO v_client_profile
        FROM get_profile_by_email_internal(p_client_email)
        LIMIT 1;
    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            -- No user found, v_client_profile remains NULL
            v_client_profile := NULL;
        WHEN OTHERS THEN
            -- Any other error, treat as no user found
            v_client_profile := NULL;
    END;
    
    -- Check if we found a profile (check id field since RECORD might not be NULL even if empty)
    IF v_client_profile.id IS NOT NULL THEN
        -- User exists - create relationship directly
        -- Check if relationship already exists
        IF EXISTS (
            SELECT 1 FROM pt_client_relationships
            WHERE trainer_id = p_trainer_id
            AND client_id = v_client_profile.id
        ) THEN
            RAISE EXCEPTION 'Relationship already exists with this client';
        END IF;
        
        -- Check trainer slots
        IF NOT (check_trainer_slots(p_trainer_id)->>'has_slots')::boolean THEN
            RAISE EXCEPTION 'Trainer has no available client slots';
        END IF;
        
        -- Create relationship
        INSERT INTO pt_client_relationships (
            trainer_id,
            client_id,
            status,
            relationship_reason
        ) VALUES (
            p_trainer_id,
            v_client_profile.id,
            'pending',
            p_relationship_reason
        ) RETURNING id INTO v_relationship_id;
        
        -- Return success with relationship info
        RETURN jsonb_build_object(
            'success', true,
            'action', 'relationship_created',
            'relationship_id', v_relationship_id,
            'client_id', v_client_profile.id,
            'client_name', v_client_profile.full_name,
            'message', 'Training request sent to ' || v_client_profile.full_name
        );
    ELSE
        -- User doesn't exist - create invitation
        -- Check trainer slots before creating invitation (consistent with existing user path)
        IF NOT (check_trainer_slots(p_trainer_id)->>'has_slots')::boolean THEN
            RAISE EXCEPTION 'Trainer has no available client slots';
        END IF;
        
        -- Check if pending invitation already exists
        IF EXISTS (
            SELECT 1 FROM trainer_invitations
            WHERE trainer_id = p_trainer_id
            AND lower(client_email) = p_client_email
            AND status = 'pending'
        ) THEN
            RAISE EXCEPTION 'Invitation already sent to this email';
        END IF;
        
        -- Create invitation
        INSERT INTO trainer_invitations (
            trainer_id,
            client_email,
            relationship_reason,
            status
        ) VALUES (
            p_trainer_id,
            p_client_email,
            p_relationship_reason,
            'pending'
        ) RETURNING id INTO v_invitation_id;
        
        -- Return success with invitation info
        RETURN jsonb_build_object(
            'success', true,
            'action', 'invitation_created',
            'invitation_id', v_invitation_id,
            'client_email', p_client_email,
            'message', 'Invitation will be sent when ' || p_client_email || ' signs up'
        );
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

COMMENT ON FUNCTION public.invite_client_by_email(uuid, text, text) IS 'Invites a client by email. If user exists, creates relationship directly. If not, creates pending invitation that will be processed when user signs up.';

ALTER FUNCTION public.invite_client_by_email(uuid, text, text) SET search_path = public;
REVOKE EXECUTE ON FUNCTION public.invite_client_by_email(uuid, text, text) FROM anon;

COMMIT;
