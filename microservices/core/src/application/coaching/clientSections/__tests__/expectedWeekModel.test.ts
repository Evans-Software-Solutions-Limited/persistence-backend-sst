import { describe, expect, it } from "vitest";
import type { TrainingAdherence } from "../../../adherence/computeAdherence";
import type {
  ClientFormDTO,
  ClientFormRuleDTO,
} from "../../forms/requestsRepository";
import {
  expectedWeekModel,
  nextReminderAt,
  nextSendAt,
  workoutModel,
  type PendingRequestRow,
} from "../expectedWeekModel";

/** PER-221: the pure rules behind "Expected this week" (C10f). */

const TZ = "Europe/London";
// A Wednesday, midday in London (GMT in November).
const NOW = new Date("2026-11-25T12:00:00Z");

function training(done: number, target: number | null): TrainingAdherence {
  return {
    from: "2026-11-19",
    to: "2026-11-25",
    target,
    done,
    label: "",
    state: target === null ? "noTarget" : done >= target ? "met" : "behind",
  };
}

const NEXT = { workoutName: "Lower B", programmeName: "Lean bulk" };

function rule(over: Partial<ClientFormRuleDTO> = {}): ClientFormRuleDTO {
  return {
    scheduleId: "s-1",
    trigger: "weekly",
    audience: "all_clients",
    status: "active",
    clientStatus: null,
    weekday: 7,
    timeLocal: "09:00",
    dueAfterHours: 27,
    reminders: [{ afterHours: 9 }],
    override: null,
    ...over,
  };
}

function form(over: Partial<ClientFormDTO> & { id?: string; title?: string }) {
  const { id = "f-1", title = "Weekly check-in", ...rest } = over;
  const rules = rest.rules ?? [];
  return {
    form: { id, title, archivedAt: null },
    rule: rules[0] ?? null,
    rules,
    lastDoneAt: null,
    lastSentAt: null,
    pendingRequestId: null,
    state: "notDoneYet",
    ...rest,
  } as ClientFormDTO;
}

function request(over: Partial<PendingRequestRow> = {}): PendingRequestRow {
  return {
    id: "r-1",
    scheduleId: "s-1",
    status: "pending",
    sentAt: new Date("2026-11-22T09:00:00Z"),
    dueAt: new Date("2026-11-27T12:00:00Z"),
    remindersSent: 0,
    ...over,
  };
}

const model = (
  forms: ClientFormDTO[],
  pending: PendingRequestRow[] = [],
  now = NOW,
) =>
  expectedWeekModel({
    training: null,
    next: null,
    forms,
    pending: new Map(pending.map((p) => [p.id, p])),
    timeZone: TZ,
    now,
  }).forms;

describe("workoutModel", () => {
  it("names Next and counts the session it would be against the target", () => {
    expect(workoutModel(training(3, 4), NEXT)).toEqual({
      name: "Lower B",
      programmeName: "Lean bulk",
      done: 3,
      target: 4,
      status: "notYet",
    });
  });

  it("a met target reads Done, with no workout named", () => {
    expect(workoutModel(training(4, 4), NEXT)).toEqual({
      name: null,
      programmeName: null,
      done: 4,
      target: 4,
      status: "done",
    });
  });

  it("not tracked: Next alone, no count", () => {
    expect(workoutModel(null, NEXT)).toEqual({
      name: "Lower B",
      programmeName: "Lean bulk",
      done: null,
      target: null,
      status: "notYet",
    });
  });

  it("tracked without a target: Next with the count", () => {
    expect(workoutModel(training(2, null), NEXT)).toMatchObject({
      done: 2,
      target: null,
      status: "notYet",
    });
  });

  it("a target with no sequence programme still counts", () => {
    expect(workoutModel(training(1, 3), null)).toEqual({
      name: null,
      programmeName: null,
      done: 1,
      target: 3,
      status: "notYet",
    });
  });

  it("neither a target nor a Next workout: no row", () => {
    expect(workoutModel(null, null)).toBeNull();
    expect(workoutModel(training(2, null), null)).toBeNull();
  });
});

describe("nextSendAt", () => {
  it("weekly: this week's day when it's still ahead", () => {
    expect(
      nextSendAt("weekly", { weekday: 7, timeLocal: "09:00" }, TZ, NOW),
    ).toEqual(new Date("2026-11-29T09:00:00Z"));
    expect(
      nextSendAt("weekly", { weekday: 3, timeLocal: "13:00" }, TZ, NOW),
    ).toEqual(new Date("2026-11-25T13:00:00Z"));
  });

  it("weekly: next week once this week's time has passed", () => {
    expect(
      nextSendAt("weekly", { weekday: 3, timeLocal: "09:00" }, TZ, NOW),
    ).toEqual(new Date("2026-12-02T09:00:00Z"));
    expect(
      nextSendAt("weekly", { weekday: 1, timeLocal: "09:00" }, TZ, NOW),
    ).toEqual(new Date("2026-11-30T09:00:00Z"));
  });

  it("daily: today, or tomorrow once the time has passed", () => {
    expect(
      nextSendAt("daily", { weekday: null, timeLocal: "18:00" }, TZ, NOW),
    ).toEqual(new Date("2026-11-25T18:00:00Z"));
    expect(
      nextSendAt("daily", { weekday: null, timeLocal: "08:00" }, TZ, NOW),
    ).toEqual(new Date("2026-11-26T08:00:00Z"));
  });

  it("uses the athlete's zone", () => {
    expect(
      nextSendAt(
        "weekly",
        { weekday: 7, timeLocal: "09:00" },
        "America/New_York",
        NOW,
      ),
    ).toEqual(new Date("2026-11-29T14:00:00Z"));
  });

  it("no time, no weekday or another trigger: null", () => {
    expect(
      nextSendAt("weekly", { weekday: 7, timeLocal: null }, TZ, NOW),
    ).toBeNull();
    expect(
      nextSendAt("weekly", { weekday: null, timeLocal: "09:00" }, TZ, NOW),
    ).toBeNull();
    expect(
      nextSendAt("once", { weekday: null, timeLocal: "09:00" }, TZ, NOW),
    ).toBeNull();
  });
});

describe("nextReminderAt", () => {
  const sent = { sentAt: new Date("2026-11-25T09:00:00Z"), remindersSent: 0 };

  it("the first reminder still ahead", () => {
    expect(
      nextReminderAt(sent, [{ afterHours: 2 }, { afterHours: 9 }], NOW),
    ).toEqual(new Date("2026-11-25T18:00:00Z"));
  });

  it("skips reminders already sent", () => {
    expect(
      nextReminderAt(
        { ...sent, remindersSent: 1 },
        [{ afterHours: 4 }, { afterHours: 9 }],
        NOW,
      ),
    ).toEqual(new Date("2026-11-25T18:00:00Z"));
  });

  it("none left: null", () => {
    expect(nextReminderAt(sent, [{ afterHours: 1 }], NOW)).toBeNull();
    expect(nextReminderAt(sent, [], NOW)).toBeNull();
  });
});

describe("expectedWeekModel forms", () => {
  it("a sent form not answered is Outstanding, with its next reminder", () => {
    const rows = model(
      [
        form({
          title: "Progress review",
          rules: [rule({ trigger: "once", reminders: [{ afterHours: 48 }] })],
          pendingRequestId: "r-1",
        }),
      ],
      [request({ sentAt: new Date("2026-11-24T09:00:00Z") })],
    );
    expect(rows).toEqual([
      {
        formId: "f-1",
        title: "Progress review",
        status: "outstanding",
        sentAt: "2026-11-24T09:00:00.000Z",
        dueAt: "2026-11-27T12:00:00.000Z",
        reminderAt: "2026-11-26T09:00:00.000Z",
        nextSendAt: null,
        doneAt: null,
      },
    ]);
  });

  it("a client override's reminders win over the rule's", () => {
    const [row] = model(
      [
        form({
          rules: [rule({ override: { reminders: [{ afterHours: 30 }] } })],
          pendingRequestId: "r-1",
        }),
      ],
      [request({ sentAt: new Date("2026-11-25T09:00:00Z") })],
    );
    expect(row!.reminderAt).toBe("2026-11-26T15:00:00.000Z");
  });

  it("past its due time it's Overdue, with no reminder", () => {
    const [row] = model(
      [form({ rules: [rule()], pendingRequestId: "r-1" })],
      [request({ dueAt: new Date("2026-11-24T12:00:00Z") })],
    );
    expect(row).toMatchObject({
      status: "overdue",
      dueAt: "2026-11-24T12:00:00.000Z",
      reminderAt: null,
    });
  });

  it("no reminder from a paused rule, or one the request didn't come from", () => {
    const sentNow = request({ sentAt: new Date("2026-11-25T09:00:00Z") });
    const paused = model(
      [
        form({
          rules: [rule({ clientStatus: "paused" })],
          pendingRequestId: "r-1",
        }),
      ],
      [sentNow],
    );
    expect(paused[0]).toMatchObject({
      status: "outstanding",
      reminderAt: null,
    });
    const other = model(
      [form({ rules: [rule()], pendingRequestId: "r-1" })],
      [{ ...sentNow, scheduleId: null }],
    );
    expect(other[0]!.reminderAt).toBeNull();
  });

  it("an unsent weekly form reads Not sent yet with its next send", () => {
    expect(model([form({ rules: [rule()] })])).toEqual([
      {
        formId: "f-1",
        title: "Weekly check-in",
        status: "notSent",
        sentAt: null,
        dueAt: null,
        reminderAt: null,
        nextSendAt: "2026-11-29T09:00:00.000Z",
        doneAt: null,
      },
    ]);
  });

  describe("an older request still answerable late", () => {
    const answered = {
      rules: [rule()],
      pendingRequestId: "r-old",
      lastSentAt: "2026-11-22T09:00:00.000Z",
      lastDoneAt: "2026-11-22T10:14:00.000Z",
    };

    it("with no due time, and this period answered: Done", () => {
      const [row] = model(
        [form(answered)],
        [
          request({
            id: "r-old",
            status: "missed",
            sentAt: new Date("2026-11-15T09:00:00Z"),
            dueAt: null,
          }),
        ],
      );
      expect(row).toMatchObject({
        status: "done",
        doneAt: "2026-11-22T10:14:00.000Z",
        sentAt: null,
      });
    });

    it("inside its late window, and this period answered: Done", () => {
      const [row] = model(
        [form(answered)],
        [
          request({
            id: "r-old",
            sentAt: new Date("2026-11-15T09:00:00Z"),
            // Due Thu 19 Nov: answerable late until Thu 26 Nov.
            dueAt: new Date("2026-11-19T12:00:00Z"),
          }),
        ],
      );
      expect(row).toMatchObject({ status: "done" });
    });

    it("an open on_join request still on time stays Outstanding behind a weekly answer", () => {
      const [row] = model(
        [
          form({
            ...answered,
            rules: [rule(), rule({ scheduleId: "join", trigger: "on_join" })],
          }),
        ],
        [
          request({
            id: "r-old",
            scheduleId: "join",
            sentAt: new Date("2026-11-15T09:00:00Z"),
            dueAt: null,
          }),
        ],
      );
      expect(row).toMatchObject({
        status: "outstanding",
        sentAt: "2026-11-15T09:00:00.000Z",
      });
    });

    it("with the latest send unanswered, it stays Overdue", () => {
      const [row] = model(
        [form({ ...answered, lastDoneAt: "2026-11-08T10:00:00.000Z" })],
        [
          request({
            id: "r-old",
            sentAt: new Date("2026-11-15T09:00:00Z"),
            dueAt: new Date("2026-11-19T12:00:00Z"),
          }),
        ],
      );
      expect(row).toMatchObject({
        status: "overdue",
        sentAt: "2026-11-15T09:00:00.000Z",
      });
    });
  });

  it("a weekly form sent this period and answered is Done", () => {
    expect(
      model([
        form({
          rules: [rule()],
          lastSentAt: "2026-11-22T09:00:00.000Z",
          lastDoneAt: "2026-11-22T10:14:00.000Z",
        }),
      ]),
    ).toEqual([
      {
        formId: "f-1",
        title: "Weekly check-in",
        status: "done",
        sentAt: null,
        dueAt: null,
        reminderAt: null,
        nextSendAt: null,
        doneAt: "2026-11-22T10:14:00.000Z",
      },
    ]);
  });

  it("a weekly form not sent yet this period is Not sent yet, even if last period's was answered", () => {
    // Weekly on Thursday: this period starts Thu 19 Nov 09:00. The last
    // send (and answer) were the period before.
    const [row] = model([
      form({
        rules: [rule({ weekday: 4 })],
        lastSentAt: "2026-11-12T09:00:00.000Z",
        lastDoneAt: "2026-11-12T10:00:00.000Z",
      }),
    ]);
    expect(row).toMatchObject({
      status: "notSent",
      nextSendAt: "2026-11-26T09:00:00.000Z",
    });
  });

  it("this period's send with no answer, no longer open: Not sent yet", () => {
    const [row] = model([
      form({
        rules: [rule()],
        lastSentAt: "2026-11-22T09:00:00.000Z",
        lastDoneAt: "2026-11-15T10:00:00.000Z",
      }),
    ]);
    expect(row!.status).toBe("notSent");
  });

  it("a daily form answered today is Done", () => {
    const [row] = model([
      form({
        rules: [rule({ trigger: "daily", weekday: null, timeLocal: "08:00" })],
        lastSentAt: "2026-11-25T08:00:00.000Z",
        lastDoneAt: "2026-11-25T08:30:00.000Z",
      }),
    ]);
    expect(row).toMatchObject({
      status: "done",
      doneAt: "2026-11-25T08:30:00.000Z",
    });
  });

  it("a daily form: Done for the current period's answer, Not sent yet once a new period starts", () => {
    const [row] = model([
      form({
        rules: [rule({ trigger: "daily", weekday: null, timeLocal: "18:00" })],
        lastSentAt: "2026-11-24T18:00:00.000Z",
        lastDoneAt: "2026-11-24T19:00:00.000Z",
      }),
    ]);
    // This period started Tue 18:00, so yesterday's answer counts as Done.
    expect(row!.status).toBe("done");
    const [later] = model([
      form({
        rules: [rule({ trigger: "daily", weekday: null, timeLocal: "08:00" })],
        lastSentAt: "2026-11-24T08:00:00.000Z",
        lastDoneAt: "2026-11-24T09:00:00.000Z",
      }),
    ]);
    expect(later).toMatchObject({
      status: "notSent",
      nextSendAt: "2026-11-26T08:00:00.000Z",
    });
  });

  it("the client's own day and time and trigger override the rule's", () => {
    const [weekly] = model([
      form({ rules: [rule({ override: { weekday: 5, timeLocal: "07:30" } })] }),
    ]);
    expect(weekly!.nextSendAt).toBe("2026-11-27T07:30:00.000Z");
    const [daily] = model([
      form({
        rules: [rule({ trigger: "once", override: { trigger: "daily" } })],
      }),
    ]);
    expect(daily!.nextSendAt).toBe("2026-11-26T09:00:00.000Z");
  });

  it("the soonest of several rules", () => {
    const [row] = model([
      form({
        rules: [
          rule({ scheduleId: "a" }),
          rule({ scheduleId: "b", trigger: "daily", timeLocal: "18:00" }),
        ],
      }),
    ]);
    expect(row!.nextSendAt).toBe("2026-11-25T18:00:00.000Z");
  });

  it("paused, stopped-for-client or one-off rules don't send", () => {
    expect(
      model([
        form({ rules: [rule({ status: "paused" })] }),
        form({ id: "f-2", rules: [rule({ clientStatus: "paused" })] }),
        form({ id: "f-3", rules: [rule({ trigger: "once" })] }),
      ]),
    ).toEqual([]);
  });

  it("answered in the last 7 days with nothing to send: Done", () => {
    expect(
      model([
        form({
          title: "New client form",
          rules: [rule({ trigger: "on_join" })],
          lastDoneAt: "2026-11-20T10:14:00.000Z",
        }),
      ]),
    ).toEqual([
      expect.objectContaining({
        status: "done",
        doneAt: "2026-11-20T10:14:00.000Z",
      }),
    ]);
  });

  it("answered more than 7 days ago with nothing to send: no row", () => {
    expect(model([form({ lastDoneAt: "2026-11-18T11:59:00.000Z" })])).toEqual(
      [],
    );
  });

  it("an archived form shows only while it's open or just done", () => {
    const archived = { id: "f-1", title: "Old", archivedAt: "2026-11-01" };
    expect(model([{ ...form({ rules: [rule()] }), form: archived }])).toEqual(
      [],
    );
    const [open] = model(
      [
        {
          ...form({ rules: [rule()], pendingRequestId: "r-1" }),
          form: archived,
        },
      ],
      [request()],
    );
    expect(open!.status).toBe("outstanding");
  });

  it("orders open first (oldest sent), then next sends, then done", () => {
    const rows = model(
      [
        form({
          id: "done",
          lastDoneAt: "2026-11-21T10:00:00.000Z",
        }),
        form({
          id: "done-later",
          lastDoneAt: "2026-11-23T10:00:00.000Z",
        }),
        form({ id: "sun", rules: [rule()] }),
        form({
          id: "fri",
          rules: [rule({ weekday: 5 })],
        }),
        form({
          id: "new",
          rules: [rule({ scheduleId: "x" })],
          pendingRequestId: "r-new",
        }),
        form({
          id: "old",
          rules: [rule({ scheduleId: "y" })],
          pendingRequestId: "r-old",
        }),
      ],
      [
        request({ id: "r-new", sentAt: new Date("2026-11-24T09:00:00Z") }),
        request({ id: "r-old", sentAt: new Date("2026-11-20T09:00:00Z") }),
      ],
    );
    expect(rows.map((r) => r.formId)).toEqual([
      "old",
      "new",
      "fri",
      "sun",
      "done-later",
      "done",
    ]);
  });

  it("returns the workout row and asOf", () => {
    const out = expectedWeekModel({
      training: training(3, 4),
      next: NEXT,
      forms: [],
      pending: new Map(),
      timeZone: TZ,
      now: NOW,
    });
    expect(out.workout?.name).toBe("Lower B");
    expect(out.asOf).toBe(NOW.toISOString());
  });
});
