import { describe, expect, it } from "vitest";
import { pickRosterCheckIn, type CheckInRow } from "../rosterCheckIns";

const NOW = new Date("2026-12-04T12:00:00.000Z");
const at = (iso: string) => new Date(iso);
const row = (over: Partial<CheckInRow>): CheckInRow => ({
  status: "pending",
  sentAt: at("2026-11-29T08:00:00.000Z"),
  dueAt: null,
  submittedAt: null,
  reviewedAt: null,
  ...over,
});

describe("pickRosterCheckIn (PER-188)", () => {
  it("is null with no requests, or only ones not yet due", () => {
    expect(pickRosterCheckIn([], NOW)).toBeNull();
    expect(
      pickRosterCheckIn([row({ dueAt: at("2026-12-05T08:00:00.000Z") })], NOW),
    ).toBeNull();
    expect(pickRosterCheckIn([row({ dueAt: null })], NOW)).toBeNull();
  });

  it("an unreviewed answer is to review, from the newest one, ahead of anything overdue", () => {
    expect(
      pickRosterCheckIn(
        [
          row({
            status: "completed",
            submittedAt: at("2026-11-22T09:00:00.000Z"),
          }),
          row({
            status: "completed",
            submittedAt: at("2026-11-29T09:00:00.000Z"),
          }),
          row({
            sentAt: at("2026-12-01T08:00:00.000Z"),
            dueAt: at("2026-12-02T08:00:00.000Z"),
          }),
        ],
        NOW,
      ),
    ).toEqual({ state: "toReview", at: "2026-11-29T09:00:00.000Z" });
  });

  it("the newest form past due and not done is overdue, pending or missed", () => {
    for (const status of ["pending", "missed"]) {
      expect(
        pickRosterCheckIn(
          [
            row({
              status: "completed",
              sentAt: at("2026-11-22T08:00:00.000Z"),
              submittedAt: at("2026-11-22T09:00:00.000Z"),
              reviewedAt: at("2026-11-23T09:00:00.000Z"),
            }),
            row({ status, dueAt: at("2026-12-01T12:00:00.000Z") }),
          ],
          NOW,
        ),
      ).toEqual({ state: "overdue", at: "2026-12-01T12:00:00.000Z" });
    }
  });

  it("an older overdue form doesn't count once a newer one is sent", () => {
    expect(
      pickRosterCheckIn(
        [
          row({ status: "missed", dueAt: at("2026-11-24T08:00:00.000Z") }),
          row({
            sentAt: at("2026-12-04T08:00:00.000Z"),
            dueAt: at("2026-12-05T08:00:00.000Z"),
          }),
        ],
        NOW,
      ),
    ).toBeNull();
  });

  it("otherwise the newest reviewed answer shows as reviewed", () => {
    expect(
      pickRosterCheckIn(
        [
          row({
            status: "completed",
            sentAt: at("2026-11-22T08:00:00.000Z"),
            submittedAt: at("2026-11-22T09:00:00.000Z"),
            reviewedAt: at("2026-11-23T09:00:00.000Z"),
          }),
          row({
            status: "completed",
            submittedAt: at("2026-11-29T09:00:00.000Z"),
            reviewedAt: at("2026-11-30T09:00:00.000Z"),
            dueAt: at("2026-11-30T08:00:00.000Z"),
          }),
        ],
        NOW,
      ),
    ).toEqual({ state: "reviewed", at: "2026-11-29T09:00:00.000Z" });
  });
});
