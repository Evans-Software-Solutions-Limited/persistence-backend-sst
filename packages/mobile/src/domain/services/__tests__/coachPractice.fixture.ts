import type { CoachPractice } from "@/domain/models/coachPractice";

/** A `GET /trainers/me/practice` answer (PER-216 tests). */
export function makePractice(over: Partial<CoachPractice> = {}): CoachPractice {
  return {
    timezone: "Europe/London",
    month: {
      from: "2026-12-01",
      to: "2026-12-06",
      previousFrom: "2026-11-01",
      previousTo: "2026-11-30",
    },
    trainer: { name: "Ellie Hart", coachSince: "2025-03-02T10:00:00.000Z" },
    activeClients: { count: 14, previous: 12 },
    retention: { pct: 92, windowDays: 90, left: { month: null, count: 0 } },
    records: { count: 9, names: ["Squat"] },
    checkIns: { answered: 4, reviewed: 3, avgReplyMinutes: 90 },
    seats: { used: 14, limit: 20, plan: "Coach Pro" },
    setup: { steps: [], done: 0 },
    asOf: "2026-12-06T10:00:00.000Z",
    ...over,
  };
}
