import { renderWithTheme } from "../../../../../__tests__/test-utils";
import type { Last7Days } from "@/domain/models/adherence";
import {
  COACH_SHARE_ROWS,
  notSharedLine,
  sharedCount,
} from "@/domain/models/coachSharing";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import { bandRows } from "@/domain/services/adherence.service";
import { featureOn } from "@/domain/services/coachClientProfiles.service";
import { sectionState } from "@/ui/containers/coachClients/ClientSectionsContainers";
import { ThisWeekBandPresenter } from "../AdherencePresenters";
import { TrainingWeekSection } from "../ClientSectionsPresenters";

/**
 * PER-193 / PER-225: the coach iPhone's "What Sam shares with you" helpers,
 * and "Not shared" wherever the client's tabs show an area the client
 * hasn't shared with this coach (PER-212).
 */

const ALL_ON: SharingAreas = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: true,
  sleep: true,
};

const FORBIDDEN = {
  kind: "api" as const,
  code: "unknown" as const,
  status: 403,
  message: "Not shared",
};

describe("sharing helpers", () => {
  it("the five board rows, in order, and how many are shared", () => {
    expect(COACH_SHARE_ROWS.map((r) => r.label)).toEqual([
      "Workouts and records",
      "Food and calories",
      "Weight and body",
      "Progress photos",
      "Sleep and heart data",
    ]);
    expect(sharedCount({ ...ALL_ON, sleep: false })).toBe(4);
    expect(sharedCount({ ...ALL_ON, habits: false })).toBe(5);
    expect(sharedCount({ ...ALL_ON, food: false, body: false })).toBe(3);
    expect(notSharedLine("Sam")).toBe(
      "Not shared. Only Sam can change this, from Train › Plan.",
    );
  });

  it("featureOn: stored values win; missing PER-208 switches read as on, Meal plans as Nutrition", () => {
    const base = {
      messages: true,
      checkIns: true,
      photos: true,
      habits: true,
      nutrition: false,
      resources: true,
    };
    expect(featureOn(base, "nutrition")).toBe(false);
    expect(featureOn(base, "trainingPlan")).toBe(true);
    expect(featureOn(base, "workoutLogging")).toBe(true);
    expect(featureOn(base, "mealPlans")).toBe(false);
    expect(featureOn({ ...base, nutrition: true }, "mealPlans")).toBe(true);
    expect(featureOn({ ...base, mealPlans: true }, "mealPlans")).toBe(true);
    expect(featureOn({ ...base, trainingPlan: false }, "trainingPlan")).toBe(
      false,
    );
  });
});

describe("sectionState · notShared", () => {
  it("wins over a refusal and saved data, but not over the coach's own switch", () => {
    expect(
      sectionState({ data: 1, error: FORBIDDEN }, true, { notShared: true }),
    ).toEqual({ kind: "notShared" });
    expect(
      sectionState({ data: 1, error: null }, true, { notShared: true }),
    ).toEqual({ kind: "notShared" });
    expect(
      sectionState({ data: 1, error: null }, true, {
        off: true,
        notShared: true,
      }),
    ).toEqual({ kind: "off" });
    // Without it, a 403 is still a refusal.
    expect(sectionState({ data: 1, error: FORBIDDEN }, true)).toEqual({
      kind: "refused",
    });
  });

  it("a section draws the Not shared line", () => {
    const r = renderWithTheme(
      <TrainingWeekSection
        onOpenSession={jest.fn()}
        state={{ kind: "notShared" }}
        clientFirst="Sam"
        weightUnit="kg"
        onRetry={jest.fn()}
      />,
    );
    expect(
      r.getByText("Not shared. Only Sam can change this, from Train › Plan."),
    ).toBeTruthy();
  });
});

describe("This week band · Not shared", () => {
  const EMPTY: Last7Days = { training: null, calories: null };

  it("an unshared area's row says Not shared; a shared, untracked one is left out", () => {
    expect(bandRows(EMPTY, { ...ALL_ON, workouts: false })).toEqual([
      {
        key: "training",
        area: "Training",
        sub: "Set in their Train › Plan",
        value: "–",
        status: { text: "Not shared", tone: "idle" },
      },
    ]);
    expect(
      bandRows(EMPTY, { ...ALL_ON, food: false }).map((r) => r.key),
    ).toEqual(["calories"]);
    expect(bandRows(EMPTY, ALL_ON)).toEqual([]);
    expect(bandRows(EMPTY)).toEqual([]);
  });

  it("the band draws both cells instead of 'Not tracked'", () => {
    const r = renderWithTheme(
      <ThisWeekBandPresenter
        last7Days={EMPTY}
        sharing={{ ...ALL_ON, workouts: false, food: false }}
        offlineLine={null}
      />,
    );
    expect(r.getByTestId("this-week-training")).toBeTruthy();
    expect(r.getByTestId("this-week-calories")).toBeTruthy();
    expect(r.getAllByText("Not shared")).toHaveLength(2);
    expect(r.queryByTestId("this-week-not-tracked")).toBeNull();
  });
});
