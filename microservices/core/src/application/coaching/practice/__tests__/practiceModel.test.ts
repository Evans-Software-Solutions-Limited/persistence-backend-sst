import { describe, expect, it } from "vitest";
import {
  checkInSummary,
  latestDepartures,
  practiceModel,
  topRecordNames,
  setupChecklist,
} from "../practiceModel";

const at = (iso: string) => new Date(iso);

describe("checkInSummary", () => {
  it("counts answered and reviewed, and averages the time to review", () => {
    expect(
      checkInSummary([
        { submittedAt: at("2026-12-01T09:00:00Z"), reviewedAt: null },
        {
          submittedAt: at("2026-12-01T09:00:00Z"),
          reviewedAt: at("2026-12-01T11:00:00Z"),
        },
        {
          submittedAt: at("2026-12-02T09:00:00Z"),
          reviewedAt: at("2026-12-02T13:00:00Z"),
        },
      ]),
    ).toEqual({ answered: 3, reviewed: 2, avgReplyMinutes: 180 });
  });

  it("has no average with nothing reviewed", () => {
    expect(checkInSummary([])).toEqual({
      answered: 0,
      reviewed: 0,
      avgReplyMinutes: null,
    });
  });

  it("never lets a review stamped before the answer go negative", () => {
    expect(
      checkInSummary([
        {
          submittedAt: at("2026-12-01T10:00:00Z"),
          reviewedAt: at("2026-12-01T09:00:00Z"),
        },
      ]).avgReplyMinutes,
    ).toBe(0);
  });
});

describe("topRecordNames", () => {
  it("names the exercises with the most records first, then newest", () => {
    expect(
      topRecordNames(["Bench", "Squat", "5k", "Squat", "Deadlift", "5k"]),
    ).toEqual(["Squat", "5k", "Bench"]);
  });

  it("is empty with no records", () => {
    expect(topRecordNames([])).toEqual([]);
  });
});

describe("latestDepartures", () => {
  it("finds the latest local month a client left in, and how many", () => {
    expect(
      latestDepartures(
        [
          at("2026-08-03T10:00:00Z"),
          at("2026-09-30T23:30:00Z"), // 1 Oct in London
          at("2026-10-12T10:00:00Z"),
        ],
        "Europe/London",
      ),
    ).toEqual({ month: "2026-10", count: 2 });
  });

  it("is null with nobody leaving", () => {
    expect(latestDepartures([], "Europe/London")).toEqual({
      month: null,
      count: 0,
    });
  });
});

describe("practiceModel", () => {
  const base = {
    window: {
      current: { from: "2026-12-01", to: "2026-12-04" },
      previous: { from: "2026-11-01", to: "2026-11-30" },
    },
    timezone: "Europe/London",
    trainer: { name: "Ellie Hart", coachSince: "2025-03-02T00:00:00.000Z" },
    activeClients: 14,
    seatsUsed: 15,
    previousActiveClients: 12,
    retentionPct: 92,
    endedInRetentionWindow: [at("2026-11-10T10:00:00Z")],
    recordNames: ["Squat", "Bench"],
    checkIns: [],
    setup: {
      inviteCode: true,
      firstClient: true,
      programme: false,
      notifications: false,
    },
    asOf: "2026-12-04T10:00:00.000Z",
  };

  it("puts the seats on the live plan", () => {
    const m = practiceModel({
      ...base,
      plan: { name: "Coach Pro", clientLimit: 20 },
    });
    // Seats follow the cap's count, which can differ from active clients.
    expect(m.seats).toEqual({ used: 15, limit: 20, plan: "Coach Pro" });
    expect(m.activeClients).toEqual({ count: 14, previous: 12 });
    expect(m.month).toEqual({
      from: "2026-12-01",
      to: "2026-12-04",
      previousFrom: "2026-11-01",
      previousTo: "2026-11-30",
    });
    expect(m.retention).toEqual({
      pct: 92,
      windowDays: 90,
      left: { month: "2026-11", count: 1 },
    });
    expect(m.records).toEqual({ count: 2, names: ["Squat", "Bench"] });
  });

  it("has no cap or plan name without a live plan", () => {
    expect(practiceModel({ ...base, plan: null }).seats).toEqual({
      used: 15,
      limit: null,
      plan: null,
    });
  });
});

describe("setupChecklist", () => {
  const none = {
    inviteCode: false,
    firstClient: false,
    programme: false,
    notifications: false,
  };

  it("lists the six steps in order, all done", () => {
    const c = setupChecklist({
      name: "Ellie Hart",
      hasPlan: true,
      signals: {
        inviteCode: true,
        firstClient: true,
        programme: true,
        notifications: true,
      },
    });
    expect(c.steps.map((s) => s.key)).toEqual([
      "profile",
      "plan",
      "inviteCode",
      "firstClient",
      "programme",
      "notifications",
    ]);
    expect(c.done).toBe(6);
  });

  it("a blank name and no plan leave those steps to do", () => {
    const c = setupChecklist({ name: "  ", hasPlan: false, signals: none });
    expect(c.done).toBe(0);
    expect(c.steps.every((s) => !s.done)).toBe(true);
  });

  it("is part of the practice summary", () => {
    const c = setupChecklist({
      name: "Ellie",
      hasPlan: true,
      signals: { ...none, firstClient: true },
    });
    expect(c.steps.filter((s) => s.done).map((s) => s.key)).toEqual([
      "profile",
      "plan",
      "firstClient",
    ]);
  });
});
