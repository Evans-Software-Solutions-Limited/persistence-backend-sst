-- PER-246 (localisation) — which template a notification was written from.
--
-- `title` and `message` stay what every app version shows, written in the
-- recipient's language when the notification is sent (L7). These two columns
-- record the template and its values. NULL for someone's own words with no
-- template, and for every existing row.
--
-- Additive and idempotent: nullable columns with no default don't rewrite the
-- table, and code that doesn't know them is unaffected.
-- Rollback: supabase/rollbacks/20261223200000_notification_templates.sql

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS template_key text,
  ADD COLUMN IF NOT EXISTS params jsonb;

COMMENT ON COLUMN notifications.template_key IS 'PER-246: the template title and message were written from (core notificationText.ts). NULL = none.';
COMMENT ON COLUMN notifications.params IS 'PER-246: the values the template was filled with.';

-- The four notifications the database writes itself. This is the function from
-- 20260711140300_pt_relationship_notify_by_initiator.sql with the two new
-- columns filled in: who is notified, when, and the English are unchanged.
-- `NotificationRepository.list` uses the template to show them in German.
CREATE OR REPLACE FUNCTION create_pt_relationship_notifications()
RETURNS TRIGGER
SET search_path = public
AS $$
DECLARE
    v_trainer_role user_role;
    v_relationship_type TEXT;
BEGIN
    -- Handle DELETE operation (no notification created, just return OLD)
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    -- For INSERT and UPDATE, NEW is available
    SELECT role INTO v_trainer_role
    FROM profiles
    WHERE id = NEW.trainer_id;

    v_relationship_type := CASE
        WHEN NEW.is_ai_trainer THEN 'AI Trainer'
        WHEN v_trainer_role = 'physiotherapist' THEN 'Physiotherapist'
        WHEN v_trainer_role = 'personal_trainer' THEN 'Personal Trainer'
        ELSE 'Trainer'
    END;

    -- Pending INSERT. The AI self-relationship and trainer-initiated
    -- (email-invite) pendings notify the CLIENT as before. Client-initiated
    -- (invite-code) pendings are skipped here — the redeem handler notifies the
    -- coach with a push instead.
    IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
        IF NEW.is_ai_trainer OR NEW.initiated_by = 'trainer' THEN
            INSERT INTO notifications (
                user_id, type, title, message, related_entity_type, related_entity_id, data,
                template_key, params
            )
            SELECT
                NEW.client_id,
                (CASE
                    WHEN NEW.is_ai_trainer THEN 'pt_request'
                    WHEN v_trainer_role = 'physiotherapist' THEN 'physio_request'
                    ELSE 'pt_request'
                END)::notification_type,
                CASE
                    WHEN NEW.is_ai_trainer THEN 'AI Personal Trainer'
                    WHEN v_trainer_role = 'physiotherapist' THEN 'Physiotherapist Request'
                    ELSE 'Training Request'
                END,
                CASE
                    WHEN NEW.is_ai_trainer THEN 'Your AI Personal Trainer is ready to help you reach your goals'
                    ELSE (SELECT full_name FROM profiles WHERE id = NEW.trainer_id) ||
                         ' wants to be your ' || LOWER(v_relationship_type)
                END,
                'pt_relationship',
                NEW.id,
                jsonb_build_object(
                    'is_ai_trainer', NEW.is_ai_trainer,
                    'trainer_role', v_trainer_role,
                    'relationship_reason', NEW.relationship_reason,
                    -- AI trainer (auto-active self relationship) → profile; a real
                    -- coach request → the Requests screen so the client can accept.
                    'deeplink', CASE
                        WHEN NEW.is_ai_trainer THEN 'persistencemobile://profile'
                        ELSE 'persistencemobile://requests?relationshipId=' || NEW.id::text
                    END,
                    'trainer_id', NEW.trainer_id::text,
                    'relationship_id', NEW.id::text
                ),
                CASE WHEN NEW.is_ai_trainer THEN 'aiTrainerReady' ELSE 'coachRequest' END,
                CASE
                    WHEN NEW.is_ai_trainer THEN '{}'::jsonb
                    ELSE jsonb_build_object(
                        'coach', (SELECT full_name FROM profiles WHERE id = NEW.trainer_id),
                        'role', v_trainer_role
                    )
                END;
        END IF;
    END IF;

    -- Pending → active. Trainer-initiated (email-invite, client-accepted) still
    -- notifies the TRAINER. Client-initiated (invite-code, coach-accepted) is
    -- skipped — the coach-accept handler notifies the ATHLETE with a push.
    IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'active'
       AND NEW.is_ai_trainer = false AND NEW.initiated_by = 'trainer' THEN
        INSERT INTO notifications (
            user_id, type, title, message, related_entity_type, related_entity_id, data,
            template_key, params
        )
        SELECT
            NEW.trainer_id,
            (CASE
                WHEN v_trainer_role = 'physiotherapist' THEN 'physio_accepted'
                ELSE 'pt_accepted'
            END)::notification_type,
            'Client Accepted',
            (SELECT full_name FROM profiles WHERE id = NEW.client_id) || ' accepted your request',
            'pt_relationship',
            NEW.id,
            jsonb_build_object(
                'deeplink', 'persistencemobile://clients?clientId=' || NEW.client_id::text,
                'client_id', NEW.client_id::text,
                'relationship_id', NEW.id::text
            ),
            'clientAcceptedRequest',
            jsonb_build_object(
                'client', (SELECT full_name FROM profiles WHERE id = NEW.client_id)
            );
    END IF;

    -- Return NEW for INSERT and UPDATE operations
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
