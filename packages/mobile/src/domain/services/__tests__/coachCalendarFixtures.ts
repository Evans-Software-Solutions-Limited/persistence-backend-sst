import type {
  CalendarFormDue,
  CoachSession,
  MyCoachSession,
} from "@/domain/models/coachCalendar";

/** PER-144 part 2 test data. Dates are local: October 2026. */

export const at = (d: number, h: number, m = 0) =>
  new Date(2026, 9, d, h, m).toISOString();

export function session(over: Partial<CoachSession> = {}): CoachSession {
  return {
    id: "s1",
    kind: "in_person",
    startsAt: at(28, 7),
    endsAt: at(28, 8),
    durationMin: 60,
    location: "Studio A",
    videoUrl: null,
    workout: null,
    seriesId: null,
    notes: null,
    reminderMinutes: 120,
    cancelledAt: null,
    revision: 1,
    createdAt: at(20, 9),
    updatedAt: at(20, 9),
    attendees: [
      {
        clientId: "c-tom",
        relationshipId: "r1",
        name: "Tom Reid",
        avatarUrl: null,
        status: "accepted",
        remindedAt: null,
      },
    ],
    ...over,
  };
}

export function formDue(over: Partial<CalendarFormDue> = {}): CalendarFormDue {
  return {
    requestId: "q1",
    formId: "f1",
    formTitle: "Daily check-in",
    client: { id: "c-sam", name: "Sam Patel", avatarUrl: null },
    dueAt: at(28, 20),
    status: "pending",
    late: false,
    ...over,
  };
}

export function mySession(over: Partial<MyCoachSession> = {}): MyCoachSession {
  return {
    id: "m1",
    kind: "in_person",
    startsAt: at(29, 7),
    endsAt: at(29, 8),
    durationMin: 60,
    location: "Studio A",
    videoUrl: null,
    workout: null,
    seriesId: null,
    reminderMinutes: 120,
    cancelledAt: null,
    revision: 1,
    updatedAt: at(20, 9),
    status: "invited",
    coach: { id: "t1", name: "Ellie Hart", avatarUrl: null },
    ...over,
  };
}
