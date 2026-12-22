-- One-phone partner workouts (PER-253; specs/34-train-together/design.md D18).
-- Server-only tables: RLS on, no client grants. New tables only, no change to
-- existing rows. Migrate BEFORE the core deploy. Idempotent.

CREATE TABLE IF NOT EXISTS public.together_sent_workouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  client_workout_id uuid NOT NULL,
  workout_name text NOT NULL,
  started_at timestamptz NOT NULL,
  completed_at timestamptz NOT NULL,
  -- Content is present only while the workout waits.
  plan jsonb,
  exercise_definitions jsonb,
  execution jsonb,
  ratings jsonb,
  status text NOT NULL DEFAULT 'waiting',
  -- False when the recipient had logging off or had muted the sender. The
  -- recipient never sees such a row; the sender only sees "not saved".
  delivered boolean NOT NULL DEFAULT true,
  history_id uuid REFERENCES public.workout_sessions(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  resolved_at timestamptz,
  reminded_at timestamptz,
  last_reminded_at timestamptz,
  CONSTRAINT together_sent_workouts_status_check
    CHECK (status IN ('waiting', 'saved', 'declined', 'expired')),
  CONSTRAINT together_sent_workouts_people_check
    CHECK (sender_id <> recipient_id),
  CONSTRAINT together_sent_workouts_waiting_content_check
    CHECK (
      status <> 'waiting'
      OR (
        delivered AND plan IS NOT NULL AND exercise_definitions IS NOT NULL
        AND execution IS NOT NULL
      )
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS together_sent_workouts_once_idx
  ON public.together_sent_workouts (sender_id, recipient_id, client_workout_id);
CREATE INDEX IF NOT EXISTS together_sent_workouts_inbox_idx
  ON public.together_sent_workouts (recipient_id, expires_at)
  WHERE status = 'waiting';
CREATE INDEX IF NOT EXISTS together_sent_workouts_due_idx
  ON public.together_sent_workouts (expires_at)
  WHERE status = 'waiting';

CREATE TABLE IF NOT EXISTS public.together_partner_permissions (
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Null means off for both.
  previous_numbers_since timestamptz,
  muted_since timestamptz,
  PRIMARY KEY (owner_id, partner_id)
);

CREATE TABLE IF NOT EXISTS public.together_one_phone_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  partners_can_log boolean NOT NULL DEFAULT true
);

ALTER TABLE public.together_sent_workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.together_partner_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.together_one_phone_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.together_sent_workouts,
  public.together_partner_permissions,
  public.together_one_phone_settings
FROM PUBLIC, anon, authenticated;
