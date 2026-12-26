-- PER-262: a coach changes a client's workout.
--
-- client_workouts marks the hidden copies made for one client, so that new
-- workouts in an ongoing programme use the client's version, the Library
-- never lists the copies, and copies nothing uses can be deleted (PER-231).
-- workout_revisions keeps the plan a workout had before each change, so a
-- finished workout still shows what was planned when it was done.
-- notifications.push_held_until holds the push of a change while the coach
-- writes a chat reply about it.
--
-- Server-only: RLS on, no client grants. Additive and idempotent.
-- Rollback: supabase/rollbacks/20261225120000_client_workout_versions.sql

CREATE TABLE IF NOT EXISTS client_workouts (
  workout_id uuid PRIMARY KEY REFERENCES workouts(id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  -- SET NULL, not CASCADE: the row must outlive the client's account, or the
  -- copy would turn up in the coach's Library. The daily clean-up deletes it.
  client_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  library_workout_id uuid REFERENCES workouts(id) ON DELETE SET NULL,
  scope text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_workouts_scope_check
    CHECK (scope IN ('ongoing', 'once', 'retired'))
);

CREATE UNIQUE INDEX IF NOT EXISTS client_workouts_ongoing_uq
  ON client_workouts (trainer_id, client_id, library_workout_id)
  WHERE scope = 'ongoing';
CREATE INDEX IF NOT EXISTS client_workouts_library_idx
  ON client_workouts (library_workout_id);
CREATE INDEX IF NOT EXISTS client_workouts_client_idx
  ON client_workouts (client_id);

CREATE TABLE IF NOT EXISTS workout_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  replaced_at timestamptz NOT NULL DEFAULT now(),
  exercises jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS workout_revisions_workout_idx
  ON workout_revisions (workout_id, replaced_at);

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_held_until timestamptz;
CREATE INDEX IF NOT EXISTS notifications_push_held_idx
  ON notifications (push_held_until)
  WHERE push_held_until IS NOT NULL;

ALTER TABLE client_workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE client_workouts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE workout_revisions FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE client_workouts IS 'PER-262: workouts that are one client''s copy of a Library workout. Never delete a row without its workout.';
COMMENT ON COLUMN client_workouts.scope IS 'ongoing = the client''s version, used from now on. once = one open workout only. retired = replaced or given up; kept for finished workouts.';
COMMENT ON TABLE workout_revisions IS 'PER-262: a workout''s exercises as they were until replaced_at.';
COMMENT ON COLUMN notifications.push_held_until IS 'PER-262: the push waits until then, unless the coach''s chat reply arrives first. NULL = nothing waiting.';

-- The copies Quick edit has already made. Older copies look like any workout a
-- coach writes for a client, so only those with this much evidence are marked:
-- the audited swap came within two minutes of the copy, the copy has the name
-- of the workout it replaced, and nobody but that client was ever given it.
WITH swaps AS (
  SELECT DISTINCT ON (copy.id)
    copy.id AS workout_id,
    a.trainer_id,
    a.client_id,
    library.id AS library_workout_id,
    a.target_table = 'program_assignments' AS for_programme,
    a.created_at
  FROM trainer_actions_audit a
  JOIN workouts copy ON copy.id::text = a.payload->>'toWorkoutId'
  JOIN workouts replaced ON replaced.id::text = a.payload->>'fromWorkoutId'
  LEFT JOIN workout_assignments target
    ON a.target_table = 'workout_assignments' AND target.id = a.target_row_id
  JOIN workouts library ON library.id::text = COALESCE(
    a.payload->>'slotWorkoutId',
    target.swapped_from_workout_id::text,
    a.payload->>'fromWorkoutId'
  )
  WHERE a.action_type = 'workout_swapped'
    AND copy.id <> library.id
    AND copy.created_by = a.trainer_id
    AND copy.show_in_owner_library = false
    AND copy.visibility = 'private'
    AND copy.parent_workout_id IS NULL
    AND copy.name = replaced.name
    AND copy.created_at BETWEEN a.created_at - interval '2 minutes' AND a.created_at
    AND NOT EXISTS (
      SELECT 1 FROM program_workouts pw WHERE pw.workout_id = copy.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM workout_assignments wa
      WHERE wa.workout_id = copy.id AND wa.client_id <> a.client_id
    )
  ORDER BY copy.id, a.created_at DESC
), ranked AS (
  SELECT s.*,
    EXISTS (
      SELECT 1 FROM workout_assignments wa
      WHERE wa.workout_id = s.workout_id AND wa.status = 'assigned'
    ) AS in_use,
    row_number() OVER (
      PARTITION BY s.trainer_id, s.client_id, s.library_workout_id, s.for_programme
      ORDER BY s.created_at DESC, s.workout_id
    ) AS newest
  FROM swaps s
)
INSERT INTO client_workouts
  (workout_id, trainer_id, client_id, library_workout_id, scope)
SELECT workout_id, trainer_id, client_id, library_workout_id,
  CASE
    WHEN NOT for_programme THEN 'once'
    WHEN newest = 1 AND in_use THEN 'ongoing'
    ELSE 'retired'
  END
FROM ranked
ON CONFLICT DO NOTHING;
