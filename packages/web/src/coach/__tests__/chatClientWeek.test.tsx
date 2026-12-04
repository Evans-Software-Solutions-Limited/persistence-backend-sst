import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FormResponse, RosterClient } from "../api/types";
import { clock, weekdayName } from "../calendar/lib";
import {
  ClientWeekPanel,
  ClientWeekPanelContainer,
} from "../chat/ClientWeekPanel";
import {
  flaggedAnswers,
  sessionsFigure,
  weekRows,
  weekSessionLine,
} from "../chat/clientWeek";
import { fakeCalendarApi, session, withCalendar } from "./calendarFixtures";
import { CLIENT_ID, ROSTER, fakeApi, renderCoach, response } from "./helpers";

/** PER-224: "Priya this week" beside the Messages thread (C6a). */

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 4, 10, 0).getTime(); // Fri 4 Dec 2026

const PAIN = {
  id: "pain",
  type: "yes_no",
  prompt: "Any pain or injury?",
  required: true,
  detailsIfYes: true,
};

const client = (over: Partial<RosterClient> = {}): RosterClient => ({
  ...ROSTER.data[0]!,
  name: "Priya Shah",
  adherenceByArea: {
    training: {
      done: 3,
      target: 4,
      label: "3 of 4 in the last 7 days",
      state: "behind",
    },
    calories: { daysOnTarget: 5, daysCounted: 7, daysNotLogged: 0 },
  },
  // Sunday 29 Nov, within the last 6 days → "Sun".
  checkIn: { state: "toReview", at: new Date(2026, 10, 29, 9).toISOString() },
  programmes: [
    { name: "Fat loss", week: 3, weeks: 10, endDate: "2027-01-31" },
    { name: "Mobility", week: 1, weeks: null, endDate: null },
  ],
  ...over,
});

const painResponse = (answer: unknown, over: Partial<FormResponse> = {}) =>
  response({
    answers: { pain: answer },
    version: { id: "v9", version: 1, questions: [PAIN] },
    ...over,
  });

describe("clientWeek helpers", () => {
  it("writes the next session the canvas way: kind, or the workout", () => {
    const s = session({
      startsAt: new Date(2026, 11, 4, 12, 30).toISOString(),
      kind: "video",
      workout: null,
    });
    expect(weekSessionLine(s)).toBe("Fri 12:30 · video");
    expect(weekSessionLine({ ...s, kind: "in_person" })).toBe(
      "Fri 12:30 · in person",
    );
    expect(
      weekSessionLine({ ...s, workout: { id: "w", name: "Upper B" } }),
    ).toBe("Fri 12:30 · Upper B");
  });

  it("sessions read 'x of y', or the count with no target", () => {
    const t = { done: 3, target: 4, label: "", state: "behind" as const };
    expect(sessionsFigure(t)).toBe("3 of 4");
    expect(sessionsFigure({ ...t, target: null, state: "noTarget" })).toBe("3");
  });

  it("flags only yes-with-details answers on yes/no questions", () => {
    expect(flaggedAnswers(null)).toEqual([]);
    expect(
      flaggedAnswers(
        painResponse({ value: true, details: " knee a bit sore " }),
      ),
    ).toEqual([{ prompt: "Any pain or injury?", details: "knee a bit sore" }]);
    // No, blank details, a bare boolean, a missing answer: nothing to flag.
    expect(
      flaggedAnswers(painResponse({ value: false, details: "was sore" })),
    ).toEqual([]);
    expect(
      flaggedAnswers(painResponse({ value: true, details: "  " })),
    ).toEqual([]);
    expect(flaggedAnswers(painResponse({ value: true, details: 4 }))).toEqual(
      [],
    );
    expect(flaggedAnswers(painResponse(true))).toEqual([]);
    expect(flaggedAnswers(painResponse(null))).toEqual([]);
    // A text answer is not a flag, even when it reads like one.
    expect(flaggedAnswers(response({ answers: { w3: "sore knee" } }))).toEqual(
      [],
    );
  });

  it("builds the canvas rows in order, training only (never blended)", () => {
    const rows = weekRows(
      client(),
      "Fri 12:30 · video",
      painResponse({ value: true, details: "knee a bit sore" }),
      NOW,
    );
    expect(rows.map((r) => [r.label, r.value, r.tone])).toEqual([
      ["Sessions", "3 of 4", "warn"],
      ["Next", "Fri 12:30 · video", null],
      ["Check-in", "Sent Sun · to review", null],
      ["Any pain or injury?", "“knee a bit sore”", "warn"],
      ["Programme", "Fat loss · wk 3/10", null],
    ]);
    // No calories cell and no blended adherence figure.
    expect(rows.some((r) => /calor|adherence/i.test(r.label))).toBe(false);
  });

  it("met training is plain; reviewed, today and overdue check-ins", () => {
    const met = weekRows(
      client({
        adherenceByArea: {
          training: { done: 4, target: 4, label: "", state: "met" },
        },
        checkIn: {
          state: "reviewed",
          at: new Date(NOW - 3600_000).toISOString(),
        },
      }),
      null,
      null,
      NOW,
    );
    expect(met[0]).toMatchObject({ value: "4 of 4", tone: null });
    expect(met[1]).toMatchObject({ label: "Next", value: "None booked" });
    expect(met[2]).toMatchObject({ value: "Sent today · reviewed" });

    const overdue = weekRows(
      client({
        checkIn: {
          state: "overdue",
          at: new Date(NOW - 3 * DAY).toISOString(),
        },
      }),
      undefined,
      null,
      NOW,
    );
    expect(overdue[1]).toMatchObject({ label: "Next", value: "…" });
    expect(overdue[2]).toMatchObject({
      label: "Check-in",
      value: "Overdue 3 d",
      tone: "bad",
    });
  });

  it("leaves out rows with nothing to say; Programme always answers", () => {
    const bare = weekRows(
      client({
        adherenceByArea: {},
        checkIn: null,
        programmes: [],
        programLabel: null,
      }),
      null,
      null,
      NOW,
    );
    expect(bare.map((r) => [r.label, r.value])).toEqual([
      ["Next", "None booked"],
      ["Programme", "No programme"],
    ]);
    // An older server: no per-area adherence or programmes, a single label.
    const older = weekRows(
      client({
        adherenceByArea: undefined,
        checkIn: undefined,
        programmes: undefined,
        programLabel: "Lean bulk · Wk 6 / 12",
      }),
      null,
      null,
      NOW,
    );
    expect(older.at(-1)).toMatchObject({ value: "Lean bulk · Wk 6 / 12" });
  });
});

describe("ClientWeekPanel", () => {
  it("titles itself with the first name and colours by tone", () => {
    render(
      <div className="persistence-coach">
        <ClientWeekPanel
          name="Priya Shah"
          rows={weekRows(
            client({
              checkIn: {
                state: "overdue",
                at: new Date(NOW - 2 * DAY).toISOString(),
              },
            }),
            "Fri 12:30 · video",
            null,
            NOW,
          )}
        />
      </div>,
    );
    const panel = screen.getByRole("region", { name: "Priya this week" });
    expect(within(panel).getByText("Priya this week")).toBeTruthy();
    expect(within(panel).getByText("3 of 4").getAttribute("data-tone")).toBe(
      "warn",
    );
    expect(
      within(panel).getByText("Overdue 2 d").getAttribute("data-tone"),
    ).toBe("bad");
    expect(
      within(panel).getByText("Fri 12:30 · video").hasAttribute("data-tone"),
    ).toBe(false);
  });
});

describe("ClientWeekPanelContainer", () => {
  const soon = () => {
    const d = new Date(Date.now() + 2 * DAY);
    d.setHours(12, 30, 0, 0);
    return d;
  };

  it("reads the calendar and the latest check-in for this client", async () => {
    const when = soon();
    const calendar = fakeCalendarApi({
      range: vi.fn().mockResolvedValue({
        from: "",
        to: "",
        asOf: "",
        formsDue: [],
        sessions: [
          // Someone else's earlier session, and a cancelled one: skipped.
          session({
            id: "other",
            startsAt: new Date(Date.now() + DAY).toISOString(),
            attendees: [],
          }),
          session({
            id: "gone",
            startsAt: new Date(Date.now() + DAY).toISOString(),
            cancelledAt: new Date().toISOString(),
          }),
          session({
            startsAt: when.toISOString(),
            kind: "video",
            workout: null,
          }),
        ],
      }),
    });
    const api = fakeApi({
      responses: vi.fn().mockResolvedValue({
        data: [
          painResponse({ value: true, details: "knee a bit sore" }),
          painResponse({ value: true, details: "older, ignored" }),
        ],
        nextCursor: null,
      }),
    });
    renderCoach(
      withCalendar(<ClientWeekPanelContainer client={client()} />, calendar),
      { route: "/", path: "/", api },
    );
    expect(
      await screen.findByText(`${weekdayName(when)} ${clock(when)} · video`),
    ).toBeTruthy();
    expect(await screen.findByText("“knee a bit sore”")).toBeTruthy();
    expect(screen.queryByText("“older, ignored”")).toBeNull();
    expect(api.responses).toHaveBeenCalledWith(CLIENT_ID);
    expect(calendar.range).toHaveBeenCalledTimes(1);
  });

  it("says when the calendar can't load, and drops notes on a failed read", async () => {
    const calendar = fakeCalendarApi({
      range: vi.fn().mockRejectedValue(new Error("down")),
    });
    const api = fakeApi({
      responses: vi.fn().mockRejectedValue(new Error("down")),
    });
    renderCoach(
      withCalendar(<ClientWeekPanelContainer client={client()} />, calendar),
      { route: "/", path: "/", api },
    );
    expect(screen.getByText("…")).toBeTruthy();
    expect(await screen.findByText("Couldn’t load")).toBeTruthy();
    await waitFor(() => expect(api.responses).toHaveBeenCalled());
    expect(screen.getByText("Fat loss · wk 3/10")).toBeTruthy();
    expect(screen.queryByText(/“/)).toBeNull();
  });
});
