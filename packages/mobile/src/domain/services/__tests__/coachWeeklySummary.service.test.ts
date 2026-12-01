import type { CoachWeeklySummary } from "@/domain/models/coachWeeklySummary";
import type { ApiError } from "@/shared/errors";
import {
  firstSummaryDay,
  summaryLines,
  summaryRange,
  summaryUpdated,
  summaryWeek,
  weeklySummaryView,
} from "../coachWeeklySummary.service";

/** PER-128: wording and state of the coach AI weekly summary. */

const err = (status: number, code: ApiError["code"] = "unknown"): ApiError =>
  ({ kind: "api", code, status, message: "x" }) as ApiError;

const READY: CoachWeeklySummary = {
  state: "ready",
  summary: "Paragraph.",
  coversDate: "2026-10-27",
  generatedAt: "2026-10-28T06:00:00.000Z",
  canManualRefresh: false,
  headline: "Headline.",
  areas: [
    { area: "checkIns", status: "info", text: "Check-in in" },
    { area: "training", status: "good", text: "4 of 4" },
  ],
  ask: "Ask this.",
  weekOfProgramme: { week: 6, of: 12 },
  refreshing: false,
  readAt: "2026-10-28T09:14:00",
};

const NOW = new Date("2026-10-28T09:00:00.000Z").getTime();

describe("summaryRange", () => {
  it("the 7 days ending on the covered day, across months too", () => {
    expect(summaryRange("2026-10-27")).toBe("21–27 Oct");
    expect(summaryRange("2026-11-03")).toBe("28 Oct–3 Nov");
    expect(summaryRange(null)).toBeNull();
    expect(summaryRange("not a day")).toBeNull();
  });
});

describe("summaryWeek", () => {
  it("week of a programme, with or without an end", () => {
    expect(summaryWeek({ week: 6, of: 12 })).toBe("week 6 of 12");
    expect(summaryWeek({ week: 3, of: null })).toBe("week 3");
    expect(summaryWeek(null)).toBeNull();
  });
});

describe("summaryUpdated", () => {
  it("relative to now", () => {
    expect(summaryUpdated("2026-10-28T09:00:00.000Z", NOW)).toBe(
      "Updated just now",
    );
    expect(summaryUpdated("2026-10-28T08:35:00.000Z", NOW)).toBe(
      "Updated 25m ago",
    );
    expect(summaryUpdated("2026-10-28T06:00:00.000Z", NOW)).toBe(
      "Updated 3h ago",
    );
    expect(summaryUpdated("2026-10-26T06:00:00.000Z", NOW)).toBe(
      "Updated 2d ago",
    );
    expect(summaryUpdated(null, NOW)).toBeNull();
    expect(summaryUpdated("nope", NOW)).toBeNull();
  });
});

describe("firstSummaryDay", () => {
  it("weekday, day and month", () => {
    expect(firstSummaryDay("2026-11-09")).toBe("Mon 9 Nov");
    expect(firstSummaryDay(undefined)).toBeNull();
  });
});

describe("summaryLines", () => {
  it("canvas order and labels; blank and unknown areas dropped; odd status is info", () => {
    expect(
      summaryLines([
        { area: "checkIns", status: "info", text: "c" },
        { area: "mealPlan", status: "check", text: "m" },
        { area: "calories", status: "good", text: "n" },
        { area: "training", status: "good", text: "t" },
        { area: "training", status: "good", text: "  " },
        { area: "body" as never, status: "good", text: "b" },
        { area: "calories", status: "weird" as never, text: "n2" },
      ]).map((l) => [l.label, l.status, l.text]),
    ).toEqual([
      ["Training", "good", "t"],
      ["Nutrition", "good", "n"],
      ["Nutrition", "info", "n2"],
      ["Meal plan", "check", "m"],
      ["Check-in", "info", "c"],
    ]);
  });
});

describe("weeklySummaryView", () => {
  const view = (
    data: CoachWeeklySummary | null,
    error: ApiError | null = null,
    online = true,
  ) => weeklySummaryView({ data, error, online, now: NOW });

  it("ready, online", () => {
    expect(view(READY)).toEqual({
      kind: "ready",
      range: "21–27 Oct",
      week: "week 6 of 12",
      updated: "Updated 3h ago",
      headline: "Headline.",
      lines: [
        { area: "training", label: "Training", status: "good", text: "4 of 4" },
        {
          area: "checkIns",
          label: "Check-in",
          status: "info",
          text: "Check-in in",
        },
      ],
      ask: "Ask this.",
      offlineAsOf: null,
    });
  });

  it("the saved copy offline, or after a connection failure, has its time", () => {
    expect(view(READY, null, false)).toMatchObject({ offlineAsOf: "09:14" });
    expect(view(READY, err(0, "network"))).toMatchObject({
      offlineAsOf: "09:14",
    });
    expect(view(READY, err(0, "timeout"))).toMatchObject({
      offlineAsOf: "09:14",
    });
    expect(view({ ...READY, readAt: undefined }, null, false)).toMatchObject({
      offlineAsOf: null,
    });
  });

  it("a summary cached before PER-115 shows its paragraph alone", () => {
    expect(view({ ...READY, headline: null })).toMatchObject({
      kind: "ready",
      headline: "Paragraph.",
      lines: [],
      ask: null,
    });
  });

  it("first week, generating and no evidence", () => {
    expect(
      view({ ...READY, state: "firstWeek", firstSummaryOn: "2026-11-09" }),
    ).toEqual({ kind: "firstWeek", firstOn: "Mon 9 Nov" });
    expect(view({ ...READY, state: "generating" })).toEqual({
      kind: "generating",
    });
    expect(view({ ...READY, headline: null, summary: null })).toEqual({
      kind: "empty",
    });
  });

  it("generating, then a failed read: unavailable or the error line, never generating", () => {
    const generating = { ...READY, state: "generating" as const };
    expect(view(generating, err(503))).toEqual({ kind: "unavailable" });
    expect(view(generating, err(429))).toEqual({ kind: "unavailable" });
    expect(view(generating, err(500, "server"))).toEqual({
      kind: "error",
      offline: false,
    });
    expect(view(generating, err(0, "network"))).toEqual({
      kind: "error",
      offline: true,
    });
    expect(view(generating, null, false)).toEqual({ kind: "generating" });
  });

  it("a refusal wins over the saved copy", () => {
    expect(view(READY, err(403))).toEqual({ kind: "refused" });
    expect(view(null, err(403))).toEqual({ kind: "refused" });
  });

  it("no copy: unavailable (402, 429, 503), errors and loading", () => {
    expect(view(null, err(402, "entitlement_denied"))).toEqual({
      kind: "unavailable",
    });
    expect(view(null, err(429))).toEqual({ kind: "unavailable" });
    expect(view(null, err(503))).toEqual({ kind: "unavailable" });
    expect(view(null, err(500, "server"))).toEqual({
      kind: "error",
      offline: false,
    });
    expect(view(null, err(0, "network"))).toEqual({
      kind: "error",
      offline: true,
    });
    expect(
      view(null, { kind: "api", code: "server", message: "x" } as ApiError),
    ).toEqual({ kind: "error", offline: false });
    expect(view(null)).toEqual({ kind: "loading" });
  });
});
