import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migration = readFileSync(
  resolve(
    import.meta.dirname,
    "../../../../../../supabase/migrations/20260901120000_onboarding_states.sql",
  ),
  "utf8",
);

describe("onboarding states migration", () => {
  it("is additive, cascades account deletion, and validates every vocabulary", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS");
    expect(migration).toContain(
      "REFERENCES public.profiles(id) ON DELETE CASCADE",
    );
    expect(migration).toContain("onboarding_states_completed_pages_check");
    expect(migration).toContain("onboarding_states_skipped_pages_check");
    expect(migration).toContain("onboarding_states_intent_keys_check");
  });

  it("keeps the table backend-only with RLS and explicit client revocation", () => {
    expect(migration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain(
      "REVOKE ALL ON TABLE public.onboarding_states FROM anon, authenticated",
    );
    expect(migration).not.toMatch(/CREATE POLICY/);
  });
});

describe("onboarding meal-plans answer and coach self-training migration", () => {
  const followUp = readFileSync(
    resolve(
      import.meta.dirname,
      "../../../../../../supabase/migrations/20261208130000_onboarding_meal_plans_coach_trains_self.sql",
    ),
    "utf8",
  );

  it("can be re-run: the column and the dropped check are both guarded", () => {
    expect(followUp).toContain(
      "ADD COLUMN IF NOT EXISTS coach_trains_self boolean",
    );
    expect(followUp).toContain(
      "DROP CONSTRAINT IF EXISTS onboarding_states_intent_keys_check",
    );
  });

  it("widens the answer list without dropping any existing answer", () => {
    const list = (sql: string) =>
      /intent_keys <@ ARRAY\[([^\]]+)\]/
        .exec(sql)![1]
        .split(",")
        .map((key) => key.trim().replace(/'/g, ""));
    const before = list(migration);
    const after = list(followUp);
    for (const key of before) expect(after).toContain(key);
    expect(after).toContain("nutrition_meal_plans");
    expect(after).toHaveLength(before.length + 1);
  });
});
