import {
  emptyPlansCache,
  type PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import type {
  ActiveProgramme,
  TodaysTrainingItem,
} from "@/domain/models/progress";
import {
  coachTabPlanVM,
  mealPlanFromCoach,
  mealPlanRow,
  programmeRow,
} from "../coachTabPlan.service";

const SEQ: ActiveProgramme = {
  assignmentId: "pa-1",
  programId: "p-1",
  name: "Lean bulk",
  week: 2,
  totalWeeks: 12,
  endDate: null,
  startDate: "2026-11-01",
  scheduleMode: "sequence",
  nextAssignmentId: "wa-0",
  weekOfProgramme: { week: 6, of: 12 },
};

const row = (name: string | null): TodaysTrainingItem => ({
  assignmentId: "wa-0",
  workoutId: "w-0",
  name,
  estimatedDurationMinutes: null,
  dueDate: null,
  assignedByType: "personal_trainer",
  sequenceIndex: 0,
});

function fromCoach(
  id: string,
  trainerId: string,
  over: Partial<PlanFromCoach> = {},
): PlanFromCoach {
  return {
    plan: {
      id,
      ownerId: trainerId,
      name: id,
      notes: null,
      source: "coach",
      sourcePlanId: null,
      revision: 1,
      archivedAt: null,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
      totals: { kcal: 1999.6, proteinG: 149.5, carbsG: 0, fatG: 0 },
      meals: [],
    },
    coach: { id: trainerId, name: "Ellie Hart", avatarUrl: null },
    assignmentId: `a-${id}`,
    note: null,
    status: "added",
    sentAt: "2026-11-01T00:00:00Z",
    addedAt: "2026-11-01T00:00:00Z",
    updatedSinceSeen: false,
    ...over,
  };
}

describe("programmeRow (PER-170)", () => {
  it("names Next by workout only, never a day", () => {
    expect(programmeRow(SEQ, [row("Upper B")])).toEqual({
      title: "Lean bulk",
      meta: "Week 6 of 12 · Next: Upper B",
    });
    expect(programmeRow(SEQ, [row(null)]).meta).toBe(
      "Week 6 of 12 · Next: Workout",
    );
  });

  it("all done, and Next not loaded yet", () => {
    expect(programmeRow({ ...SEQ, nextAssignmentId: null }, []).meta).toBe(
      "Week 6 of 12 · All done",
    );
    expect(programmeRow(SEQ, []).meta).toBe("Week 6 of 12");
  });

  it("the full order with nothing left is all done, though the read still names a Next (finished offline)", () => {
    expect(programmeRow(SEQ, [], { fullOrder: true }).meta).toBe(
      "Week 6 of 12 · All done",
    );
    expect(programmeRow(SEQ, [row("Upper B")], { fullOrder: true }).meta).toBe(
      "Week 6 of 12 · Next: Upper B",
    );
  });

  it("a dated programme keeps its calendar week and names no Next", () => {
    const dated: ActiveProgramme = {
      ...SEQ,
      scheduleMode: "dated",
      weekOfProgramme: undefined,
      totalWeeks: null,
    };
    expect(programmeRow(dated, [row("Upper B")]).meta).toBe("Week 2");
  });
});

describe("mealPlanFromCoach / mealPlanRow (PER-170)", () => {
  it("newest added plan first, then the newest waiting; dismissed, removed, archived and other coaches' never", () => {
    const cache = {
      ...emptyPlansCache(),
      fromCoaches: [
        fromCoach("other", "t-marcus"),
        fromCoach("dismissed", "t-ellie", { status: "dismissed" }),
        fromCoach("removed", "t-ellie", { status: "removed" }),
        fromCoach("archived", "t-ellie", {
          plan: { ...fromCoach("x", "t-ellie").plan, archivedAt: "2026-11-02" },
        }),
        fromCoach("sent-new", "t-ellie", {
          status: "sent",
          addedAt: null,
          sentAt: "2026-11-09T00:00:00Z",
        }),
        fromCoach("added-old", "t-ellie", { addedAt: "2026-11-02T00:00:00Z" }),
        fromCoach("added-new", "t-ellie", { addedAt: "2026-11-05T00:00:00Z" }),
      ],
    };
    expect(mealPlanFromCoach(cache, "t-ellie")?.plan.id).toBe("added-new");
    const waitingOnly = {
      ...cache,
      fromCoaches: cache.fromCoaches.filter((c) => c.status !== "added"),
    };
    expect(mealPlanFromCoach(waitingOnly, "t-ellie")?.plan.id).toBe("sent-new");
    expect(mealPlanFromCoach(emptyPlansCache(), "t-ellie")).toBeNull();
  });

  it("kcal and protein, rounded", () => {
    expect(mealPlanRow(fromCoach("Training day meals", "t"))).toEqual({
      title: "Training day meals",
      meta: "2,000 kcal · 150 g protein",
    });
  });
});

describe("coachTabPlanVM (PER-170)", () => {
  const P = { title: "Lean bulk", meta: "Week 6 of 12" };
  const M = { title: "Meals", meta: "2,000 kcal · 150 g protein" };

  it("rows as read; no note while something shows", () => {
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "known", value: P },
        mealPlan: { state: "known", value: M },
        online: true,
      }),
    ).toEqual({ programme: P, mealPlan: M, note: null });
  });

  it("offline: names what isn't read yet", () => {
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "known", value: P },
        mealPlan: { state: "unknown" },
        online: false,
      }).note,
    ).toBe("Your meal plan shows here when you're back online.");
  });

  it("online and a read failed: says it couldn't load, never an empty heading", () => {
    const failed = { state: "unknown", failed: true } as const;
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: failed,
        mealPlan: { state: "known", value: M },
        online: true,
      }),
    ).toEqual({
      programme: null,
      mealPlan: M,
      note: "Couldn't load your programme. Pull to try again.",
    });
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: failed,
        mealPlan: failed,
        online: true,
      }).note,
    ).toBe("Couldn't load your programme and meal plan. Pull to try again.");
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "known", value: null },
        mealPlan: failed,
        online: true,
      }).note,
    ).toBe("Couldn't load your meal plan. Pull to try again.");
    // Offline, the back-online line stands.
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: failed,
        mealPlan: failed,
        online: false,
      }).note,
    ).toBe("Your programme and meal plan show here when you're back online.");
  });

  it("online and still reading: no note; all read and empty: one line", () => {
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "unknown" },
        mealPlan: { state: "known", value: null },
        online: true,
      }).note,
    ).toBeNull();
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "known", value: null },
        mealPlan: { state: "known", value: null },
        online: true,
      }).note,
    ).toBe("No programme or meal plan from Ellie yet.");
    expect(
      coachTabPlanVM({
        coachFirstName: "",
        programme: { state: "known", value: null },
        mealPlan: { state: "known", value: null },
        online: true,
      }).note,
    ).toBe("No programme or meal plan from your coach yet.");
  });
});
