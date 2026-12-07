-- Rollback for 20261207120000_meal_plan_assignment_targets.sql (PER-205).
--
-- Roll back the core deploy FIRST: the coach's client meal-plans read and the
-- targets write use this table. Dropping it loses only the per-plan targets;
-- every plan is then measured against the client's own target again.
DROP TABLE IF EXISTS nutrition_plan_assignment_targets;
