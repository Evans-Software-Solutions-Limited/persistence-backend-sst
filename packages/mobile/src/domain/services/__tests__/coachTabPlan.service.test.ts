import {
  emptyPlansCache,
  type PlanFromCoach,
} from "@/domain/models/nutritionPlans";
import {
  coachTabPlanVM,
  mealPlanFromCoach,
  mealPlanRow,
} from "../coachTabPlan.service";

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
  const P = "Lean bulk";
  const M = { title: "Meals", meta: "2,000 kcal · 150 g protein" };

  it("rows as read; no note while something shows", () => {
    expect(
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "known", value: P },
        mealPlan: { state: "known", value: M },
        online: true,
      }),
    ).toMatchObject({ programme: P, mealPlan: M, note: null });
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
    ).toMatchObject({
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

  it("puts the note where what it's about would be (PER-247)", () => {
    const noteFor = (programme: string | null, planRead: boolean) =>
      coachTabPlanVM({
        coachFirstName: "Ellie",
        programme: { state: "known", value: programme },
        mealPlan: planRead
          ? { state: "known", value: null }
          : { state: "unknown" },
        online: false,
      }).noteFor;
    // "No programme or meal plan from Ellie yet."
    expect(noteFor(null, true)).toBe("programme");
    // "Your meal plan shows here when you're back online."
    expect(noteFor(P, false)).toBe("mealPlan");
    expect(noteFor(null, false)).toBe("mealPlan");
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
