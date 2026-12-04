import type { TrainerClient } from "@/domain/models/trainerClient";
import {
  checkInLine,
  endingSoon,
  filterCounts,
  filterRoster,
  needsAttention,
  seatsEyebrow,
  toReview,
} from "../clientRoster.service";

// Monday 22 June 2026, 09:00 (local, per the test TZ).
const NOW = new Date(2026, 5, 22, 9, 0).getTime();
const local = (d: number, h = 9) => new Date(2026, 5, d, h, 0).toISOString();

const client = (over: Partial<TrainerClient>): TrainerClient => ({
  id: "c",
  name: "Sam Patel",
  initials: "SP",
  avatarUrl: null,
  status: "active",
  programLabel: null,
  programEndDate: null,
  adherence: null,
  band: null,
  lastSeenAt: null,
  flags: [],
  ...over,
});

describe("seatsEyebrow", () => {
  it("reads 'N OF M SEATS' for a finite cap, else 'N ACTIVE'", () => {
    expect(seatsEyebrow(14, 20)).toBe("14 OF 20 SEATS");
    expect(seatsEyebrow(14, null)).toBe("14 ACTIVE");
    expect(seatsEyebrow(3, undefined)).toBe("3 ACTIVE");
  });
});

describe("needsAttention (per area, never blended)", () => {
  it("an overdue check-in needs attention", () => {
    expect(
      needsAttention(
        client({ adherenceByArea: {}, checkIn: { state: "overdue", at: "" } }),
      ),
    ).toBe(true);
  });

  it("reads the training area's state when the server sends areas", () => {
    const training = (state: "met" | "behind" | "noTarget") =>
      client({
        adherenceByArea: {
          training: { done: 1, target: 3, label: "", state },
        },
        // The old blended band is ignored once areas are present.
        band: "crisis",
      });
    expect(needsAttention(training("behind"))).toBe(true);
    expect(needsAttention(training("met"))).toBe(false);
    expect(needsAttention(training("noTarget"))).toBe(false);
    expect(needsAttention(client({ adherenceByArea: {} }))).toBe(false);
  });

  it("falls back to the row's own flags on an older payload", () => {
    expect(needsAttention(client({ band: "atRisk" }))).toBe(true);
    expect(needsAttention(client({ band: "crisis" }))).toBe(true);
    expect(
      needsAttention(
        client({
          band: "strong",
          flags: [{ tone: "ember", label: "2 MISSED" }],
        }),
      ),
    ).toBe(true);
    expect(needsAttention(client({ band: "strong" }))).toBe(false);
  });

  it("a pending client never counts", () => {
    expect(
      needsAttention(
        client({ status: "pending", checkIn: { state: "overdue", at: "" } }),
      ),
    ).toBe(false);
  });
});

describe("toReview and endingSoon", () => {
  it("to review reads the check-in state", () => {
    expect(toReview(client({ checkIn: { state: "toReview", at: "" } }))).toBe(
      true,
    );
    expect(toReview(client({ checkIn: { state: "reviewed", at: "" } }))).toBe(
      false,
    );
    expect(toReview(client({}))).toBe(false);
  });

  it("ending is today through 14 days ahead, active clients only", () => {
    const ends = (programEndDate: string | null, status = "active" as const) =>
      endingSoon(client({ programEndDate, status }), NOW);
    expect(ends("2026-06-22")).toBe(true);
    expect(ends("2026-07-06")).toBe(true);
    expect(ends("2026-07-07")).toBe(false);
    expect(ends("2026-06-21")).toBe(false);
    expect(ends(null)).toBe(false);
    expect(
      endingSoon(
        client({ programEndDate: "2026-06-25", status: "pending" }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe("filterCounts and filterRoster", () => {
  const roster = [
    client({
      id: "a",
      name: "Sam Patel",
      adherenceByArea: {},
      checkIn: { state: "toReview", at: local(21) },
      programEndDate: "2026-06-30",
    }),
    client({
      id: "b",
      name: "Jade Moss",
      adherenceByArea: {},
      checkIn: { state: "overdue", at: local(19) },
    }),
    client({ id: "c", name: "Tom Reid", adherenceByArea: {} }),
    client({ id: "d", name: "Noah", status: "pending" }),
  ];

  it("counts every pill over the whole roster", () => {
    expect(filterCounts(roster, NOW)).toEqual({
      all: 4,
      attention: 1,
      toReview: 1,
      ending: 1,
    });
  });

  it("filters by pill, then by name, ignoring case and spaces", () => {
    const ids = (f: Parameters<typeof filterRoster>[1], q = "") =>
      filterRoster(roster, f, q, NOW).map((c) => c.id);
    expect(ids("all")).toEqual(["a", "b", "c", "d"]);
    expect(ids("attention")).toEqual(["b"]);
    expect(ids("toReview")).toEqual(["a"]);
    expect(ids("ending")).toEqual(["a"]);
    expect(ids("all", "  JADE ")).toEqual(["b"]);
    expect(ids("toReview", "jade")).toEqual([]);
  });
});

describe("checkInLine", () => {
  it("is null without a check-in", () => {
    expect(checkInLine(null, NOW)).toBeNull();
    expect(checkInLine(undefined, NOW)).toBeNull();
  });

  it("to review: Today, a weekday this week, else a date", () => {
    expect(checkInLine({ state: "toReview", at: local(22, 7) }, NOW)).toEqual({
      text: "Today · to review",
      tone: "review",
    });
    expect(checkInLine({ state: "toReview", at: local(21) }, NOW)?.text).toBe(
      "Sun · to review",
    );
    expect(checkInLine({ state: "toReview", at: local(16) }, NOW)?.text).toBe(
      "Tue · to review",
    );
    expect(checkInLine({ state: "toReview", at: local(15) }, NOW)?.text).toBe(
      "15 Jun · to review",
    );
  });

  it("overdue counts whole days since it was due", () => {
    expect(checkInLine({ state: "overdue", at: local(19, 8) }, NOW)).toEqual({
      text: "Overdue 3 d",
      tone: "overdue",
    });
    expect(checkInLine({ state: "overdue", at: local(22, 7) }, NOW)?.text).toBe(
      "Overdue",
    );
  });

  it("reviewed is grey with the day it came in", () => {
    expect(checkInLine({ state: "reviewed", at: local(21) }, NOW)).toEqual({
      text: "Sun · reviewed",
      tone: "reviewed",
    });
  });
});
