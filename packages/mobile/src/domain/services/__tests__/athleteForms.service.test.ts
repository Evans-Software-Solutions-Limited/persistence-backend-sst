import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type {
  AthleteFormHistory,
  AthleteFormRequest,
  FormHistoryItem,
  LocalFormState,
} from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import {
  clockTime,
  coachFormsView,
  dayTime,
  dueCount,
  dueLine,
  hasPhotoQuestion,
  joinHeadline,
  joinSummary,
  joiningForms,
  lateNote,
  minutesFor,
  nextJoiningForm,
  offlineLine,
  pastCheckIns,
  pastDay,
  pausedLine,
  repliedLine,
  shouldShowJoinIntro,
  sizeLine,
} from "../athleteForms.service";

// Thursday 26 Nov 2026, 09:00 local.
const NOW = new Date(2026, 10, 26, 9, 0);
const at = (d: number, h = 12, m = 0) =>
  new Date(2026, 10, d, h, m).toISOString();

const q = (
  type: Question["type"],
  extra: Partial<Question> = {},
): Question => ({
  id: `${type}-${Math.random()}`,
  type,
  prompt: type,
  required: false,
  ...extra,
});

function req(
  id: string,
  extra: Partial<AthleteFormRequest> = {},
): AthleteFormRequest {
  return {
    id,
    formId: `f-${id}`,
    title: `Form ${id}`,
    description: null,
    coach: { id: "ellie", name: "Ellie Hart" },
    trigger: "weekly",
    periodKey: "p",
    sentAt: at(23),
    dueAt: null,
    closesAt: null,
    status: "pending",
    late: false,
    version: { id: "v", version: 1, questions: [q("scale"), q("short_text")] },
    ...extra,
  };
}

function loc(id: string, extra: Partial<LocalFormState> = {}): LocalFormState {
  return {
    requestId: id,
    title: `Form ${id}`,
    coachId: "ellie",
    trigger: "weekly",
    answers: {},
    step: 0,
    updatedAt: at(26, 8),
    submittedAt: null,
    sentAt: null,
    closed: false,
    rejected: null,
    submitKey: null,
    uploadKeys: {},
    introSeen: false,
    ...extra,
  };
}

describe("times", () => {
  it("clock, day + time within a week, date beyond", () => {
    expect(clockTime(at(26, 8, 12))).toBe("08:12");
    expect(clockTime("nope")).toBe("");
    expect(dayTime(at(24), NOW)).toBe("Tue 12:00");
    expect(dayTime(at(30), NOW)).toBe("Mon 12:00");
    expect(dayTime(at(12), NOW)).toBe("12 Nov 12:00");
    expect(dayTime("bad", NOW)).toBe("");
  });

  it("past days: today, yesterday, last weekday, then a date", () => {
    expect(pastDay(at(26, 7), NOW)).toBe("today");
    expect(pastDay(at(25), NOW)).toBe("yesterday");
    expect(pastDay(at(22), NOW)).toBe("last Sunday");
    expect(pastDay(at(12), NOW)).toBe("12 Nov");
    expect(pastDay("bad", NOW)).toBe("");
  });
});

describe("size of a form (C10p)", () => {
  it("counts questions and minutes, and says when there are photos", () => {
    const questions = [
      q("short_text"),
      q("photo"),
      q("yes_no", { detailsIfYes: true }),
    ];
    expect(minutesFor(questions)).toBe(2);
    expect(minutesFor([])).toBe(1);
    expect(sizeLine(questions)).toBe("3 questions · about 2 min · photos");
    expect(sizeLine([q("scale")])).toBe("1 question · about 1 min");
    expect(hasPhotoQuestion(questions)).toBe(true);
    expect(hasPhotoQuestion([q("number")])).toBe(false);
  });
});

describe("due line (C10p / C10r)", () => {
  it("today, tomorrow, a weekday, none", () => {
    expect(dueLine({ dueAt: at(26, 18), status: "pending" }, NOW)).toEqual({
      text: "Due today 18:00",
      tone: "due",
    });
    expect(dueLine({ dueAt: at(27), status: "pending" }, NOW)).toEqual({
      text: "Due tomorrow 12:00",
      tone: "due",
    });
    expect(dueLine({ dueAt: at(30), status: "pending" }, NOW).text).toBe(
      "Due Mon 12:00",
    );
    expect(dueLine({ dueAt: null, status: "pending" }, NOW)).toEqual({
      text: "No due date",
      tone: "none",
    });
  });

  it("late: missed, or past due before the server marks it", () => {
    expect(dueLine({ dueAt: at(24), status: "missed" }, NOW)).toEqual({
      text: "Late · was due Tue 12:00",
      tone: "late",
    });
    expect(dueLine({ dueAt: at(26, 8), status: "pending" }, NOW).tone).toBe(
      "late",
    );
    expect(dueLine({ dueAt: null, status: "missed" }, NOW)).toEqual({
      text: "Late",
      tone: "late",
    });
  });

  it("late note: until when it can still be sent", () => {
    expect(lateNote({ closesAt: at(30) }, NOW)).toBe(
      "You can still send it until Monday",
    );
    expect(lateNote({ closesAt: at(26, 18) }, NOW)).toBe(
      "You can still send it until 18:00 today",
    );
    expect(lateNote({ closesAt: at(10 + 30) }, NOW)).toMatch(/until \d+ Dec/);
    expect(lateNote({ closesAt: null }, NOW)).toBeNull();
    expect(lateNote({ closesAt: "bad" }, NOW)).toBeNull();
  });
});

describe("coachFormsView", () => {
  it("to fill in: this coach's forms not sent, late ones with their note", () => {
    const view = coachFormsView({
      requests: [
        req("a", { dueAt: at(27) }),
        req("b", { status: "missed", dueAt: at(24), closesAt: at(30) }),
        req("c", { coach: { id: "marcus", name: "Marcus" } }),
        req("d"),
        req("e"),
      ],
      locals: [
        loc("a", { answers: { q0: 3 } }),
        loc("d", { submittedAt: at(26, 8, 12) }),
        loc("e", { submittedAt: at(25), rejected: { status: 422 } }),
      ],
      coachId: "ellie",
      now: NOW,
    });
    expect(view.toFill.map((c) => c.requestId)).toEqual(["a", "b", "e"]);
    expect(view.toFill[0]).toMatchObject({
      started: true,
      due: { text: "Due tomorrow 12:00", tone: "due" },
      detail: "2 questions",
    });
    expect(view.toFill[1]).toMatchObject({
      started: false,
      detail: "You can still send it until Monday",
    });
    expect(view.done.map((d) => d.requestId)).toEqual(["d"]);
    expect(view.waitingTitles).toEqual(["Form d"]);
  });

  it("done: waiting, sent today, sent earlier, no longer needed — newest first", () => {
    const locals = [
      loc("w", { submittedAt: at(26, 8, 12) }),
      loc("s", { submittedAt: at(26, 7, 50), sentAt: at(26, 7, 58) }),
      loc("old", { submittedAt: at(24, 10, 10), sentAt: at(24, 10, 14) }),
      loc("x", { closed: true, submittedAt: at(23) }),
      loc("other", { coachId: "marcus", submittedAt: at(26), sentAt: at(26) }),
    ];
    const view = coachFormsView({
      requests: [],
      locals,
      coachId: "ellie",
      now: NOW,
    });
    expect(view.done.map((d) => d.requestId)).toEqual(["w", "s", "old", "x"]);
    expect(view.done[0]).toEqual({
      requestId: "w",
      title: "Form w · today",
      subtitle: "Waiting to send · saved 08:12",
      waiting: true,
      closed: false,
      missed: false,
      paused: false,
      opens: false,
    });
    expect(view.done[1]!.subtitle).toBe("Sent 07:58");
    expect(view.done[2]).toMatchObject({
      title: "Form old · last Tuesday",
      subtitle: "Sent Tue 10:14",
    });
    expect(view.done[3]).toMatchObject({
      subtitle: "This check-in is no longer needed",
      closed: true,
    });
    expect(view.waitingTitles).toEqual(["Form w"]);
  });

  describe("PER-154: done and missed with the server's history", () => {
    const item = (
      requestId: string,
      extra: Partial<FormHistoryItem> = {},
    ): FormHistoryItem => ({
      requestId,
      formId: `f-${requestId}`,
      title: "Weekly check-in",
      coach: { id: "ellie", name: "Ellie Hart" },
      trigger: "weekly",
      periodKey: "p",
      sentAt: at(22, 9),
      dueAt: at(23, 12),
      status: "completed",
      replaced: false,
      response: {
        id: `r-${requestId}`,
        submittedAt: at(22, 10, 14),
        late: false,
        answers: {},
        reviewedAt: null,
        replyText: null,
        version: { id: "v", version: 1, questions: [] },
      },
      ...extra,
    });
    const history = (
      items: FormHistoryItem[],
      paused: AthleteFormHistory["paused"] = [],
    ): AthleteFormHistory => ({
      items,
      paused,
      nextCursor: null,
      asOf: at(26),
    });

    it("shows the coach's reply, missed forms, then paused forms; the server wins for a shared request", () => {
      const view = coachFormsView({
        requests: [],
        // Sent from this phone and now on the server too.
        locals: [
          loc("replied", { submittedAt: at(24, 10), sentAt: at(24, 10, 14) }),
          loc("w", { submittedAt: at(26, 8, 12) }),
        ],
        coachId: "ellie",
        history: history(
          [
            item("replied", {
              response: {
                ...item("x").response!,
                submittedAt: at(24, 10, 14),
                replyText: "Great week. Add 2.5 kg on Lower A.",
                reviewedAt: at(23),
              },
            }),
            item("plain", {
              response: { ...item("x").response!, submittedAt: at(25, 7, 58) },
            }),
            item("missed", {
              title: "Weekly check-in",
              status: "missed",
              replaced: true,
              dueAt: at(23, 12),
              response: null,
            }),
            item("gone", {
              status: "missed",
              dueAt: at(23, 9),
              response: null,
            }),
            item("marcus", { coach: { id: "marcus", name: "Marcus" } }),
          ],
          [
            {
              formId: "daily",
              title: "Daily check-in",
              coach: { id: "ellie", name: "Ellie Hart" },
              trigger: "daily",
              pausedAt: at(20),
            },
            {
              formId: "rehab",
              title: "Rehab check",
              coach: { id: "marcus", name: "Marcus" },
              trigger: "weekly",
              pausedAt: at(20),
            },
          ],
        ),
        now: NOW,
      });
      expect(view.done.map((d) => [d.requestId, d.title, d.subtitle])).toEqual([
        ["w", "Form w · today", "Waiting to send · saved 08:12"],
        ["plain", "Weekly check-in · yesterday", "Sent 07:58"],
        [
          "replied",
          "Weekly check-in · last Tuesday",
          "Sent Tue 10:14 · Ellie replied",
        ],
        [
          "missed",
          "Weekly check-in · last Monday",
          "Missed. The next one replaced it.",
        ],
        ["gone", "Weekly check-in · last Monday", "Missed."],
        ["paused:daily", "Daily check-in", "Paused by Ellie"],
      ]);
      expect(view.done[2]).toMatchObject({ opens: true, missed: false });
      expect(view.done[3]).toMatchObject({ opens: false, missed: true });
      expect(view.done[5]).toMatchObject({ paused: true, opens: false });
      expect(view.waitingTitles).toEqual(["Form w"]);
    });

    it("shows every one from this week; a completed item without a response doesn't open", () => {
      const items = Array.from({ length: 7 }, (_, i) =>
        item(`i${i}`, {
          response: {
            ...item("x").response!,
            submittedAt: at(24, 20 - i),
          },
        }),
      );
      items.push(item("bare", { response: null, sentAt: at(25, 9) }));
      const view = coachFormsView({
        requests: [],
        locals: [],
        coachId: "ellie",
        history: history(items),
        now: NOW,
      });
      expect(view.done.map((d) => d.requestId)).toEqual([
        "bare",
        "i0",
        "i1",
        "i2",
        "i3",
        "i4",
        "i5",
        "i6",
      ]);
      expect(view.done[0]).toMatchObject({
        opens: false,
        subtitle: "Sent 09:00",
      });
    });

    describe("this week only (PER-247)", () => {
      const answered = (id: string, submittedAt: string, extra = {}) =>
        item(id, {
          response: { ...item("x").response!, submittedAt },
          ...extra,
        });
      const missedOn = (id: string, dueAt: string, extra = {}) =>
        item(id, { status: "missed", response: null, dueAt, ...extra });
      const view = (
        items: FormHistoryItem[],
        now: Date,
        locals: LocalFormState[] = [],
        requests: AthleteFormRequest[] = [],
      ) =>
        coachFormsView({
          requests,
          locals,
          coachId: "ellie",
          history: history(items),
          now,
        });
      const ids = (rows: readonly { requestId: string }[]) =>
        rows.map((r) => r.requestId);

      // Sunday 22 Nov 23:59 and Monday 23 Nov 00:00, local.
      const sunday = at(22, 23, 59);
      const monday = at(23, 0, 0);

      it("the week starts on Monday at midnight", () => {
        const items = [
          answered("sun", sunday),
          answered("mon", monday),
          missedOn("missed-sun", sunday),
          missedOn("missed-mon", monday),
        ];
        const onMonday = view(items, new Date(2026, 10, 23, 0, 0));
        expect(ids(onMonday.done)).toEqual(["mon", "missed-mon"]);
        expect(onMonday.hasPast).toBe(true);
        // The same Sunday evening it was still the week before.
        const onSunday = view(
          items.slice(0, 1),
          new Date(2026, 10, 22, 23, 59),
        );
        expect(ids(onSunday.done)).toEqual(["sun"]);
        expect(onSunday.hasPast).toBe(false);
      });

      it.each([
        // Monday 09:00 in Auckland is still Sunday in UTC.
        [
          "Pacific/Auckland",
          "2026-11-22T20:00:00Z",
          "2026-11-22T10:59:00Z",
          "2026-11-22T11:00:00Z",
        ],
        // Sunday 22:00 in Los Angeles is already Monday in UTC.
        [
          "America/Los_Angeles",
          "2026-11-23T06:00:00Z",
          "2026-11-16T07:59:00Z",
          "2026-11-16T08:00:00Z",
        ],
      ])(
        "goes by the phone's own time zone: %s",
        (zone, now, before, after) => {
          const items = [answered("before", before), answered("after", after)];
          // The time zone can't be changed inside a running test.
          const out = execFileSync(
            "bun",
            [
              "-e",
              `import { coachFormsView, pastCheckIns } from "@/domain/services/athleteForms.service";
            const history = ${JSON.stringify(history(items))};
            const now = new Date("${now}");
            const ids = (rows) => rows.map((r) => r.requestId);
            console.log(JSON.stringify({
              week: ids(coachFormsView({ requests: [], locals: [], coachId: "ellie", history, now }).done),
              past: ids(pastCheckIns(history, "ellie", now)),
            }));`,
            ],
            {
              cwd: resolve(__dirname, "../../../.."),
              env: { ...process.env, TZ: zone },
              encoding: "utf8",
            },
          );
          expect(JSON.parse(out)).toEqual({
            week: ["after"],
            past: ["before"],
          });
        },
      );

      it("what waits to send stays whatever its age; older sent and closed ones go", () => {
        const v = view([], NOW, [
          loc("waits", { submittedAt: at(2) }),
          loc("sent", { submittedAt: at(20), sentAt: at(20) }),
          loc("closed", { submittedAt: at(20), closed: true }),
          loc("sent-now", { submittedAt: at(24), sentAt: at(24) }),
        ]);
        expect(ids(v.done)).toEqual(["sent-now", "waits"]);
        expect(v.waitingTitles).toEqual(["Form waits"]);
      });

      it("forms to fill in stay: later, no due date, and last week's until it closes", () => {
        const requests = [
          req("later", { dueAt: at(30), closesAt: at(37) }),
          req("undated"),
          req("last-week", {
            dueAt: at(20),
            closesAt: at(27),
            status: "missed",
          }),
          req("closed", { dueAt: at(18), closesAt: at(25), status: "missed" }),
        ];
        const v = view([], NOW, [], requests);
        expect(ids(v.toFill)).toEqual(["later", "undated", "last-week"]);
        // Train's badge counts the same ones.
        expect(dueCount(requests, [], new Set(["ellie"]), NOW)).toBe(3);
      });

      it("past check-ins: answered before this week, newest first, this coach's", () => {
        const items = [
          answered("old", at(3, 9), {
            response: {
              ...item("x").response!,
              submittedAt: at(3, 9),
              replyText: "Nice",
            },
          }),
          answered("sun", sunday),
          answered("this-week", monday),
          missedOn("missed", at(10)),
          item("bare", { response: null, sentAt: at(9) }),
          answered("marcus", at(12), { coach: { id: "marcus", name: "M" } }),
        ];
        const rows = pastCheckIns(history(items), "ellie", NOW);
        expect(rows.map((r) => [r.requestId, r.subtitle, r.opens])).toEqual([
          ["sun", "Sent Sun 23:59", true],
          ["old", "Sent 3 Nov 09:00 · Ellie replied", true],
        ]);
        expect(view(items, NOW).hasPast).toBe(true);
        // Missed ones alone don't make a list.
        expect(view([missedOn("missed", at(10))], NOW).hasPast).toBe(false);
        expect(pastCheckIns(null, "ellie", NOW)).toEqual([]);
      });

      it("only overdue and missed ones can be dismissed", () => {
        const late = req("late", { dueAt: at(25), status: "missed" });
        const v = view(
          [missedOn("missed", at(24)), answered("done", at(25))],
          NOW,
          [
            loc("waits", { submittedAt: at(26) }),
            loc("gone", { submittedAt: at(25), closed: true }),
          ],
          [late, req("later", { dueAt: at(27) }), req("undated")],
        );
        const can = [...v.toFill, ...v.done].filter((r) => r.dismiss);
        expect(can.map((r) => r.dismiss)).toEqual([
          {
            requestId: "late",
            title: "Form late",
            coachId: "ellie",
            trigger: "weekly",
            sentAt: late.sentAt,
          },
          {
            requestId: "missed",
            title: "Weekly check-in",
            coachId: "ellie",
            trigger: "weekly",
            sentAt: at(22, 9),
          },
        ]);
      });

      it("dismissed ones are gone, until the coach sends the form again or it's answered", () => {
        const dismissed = (id: string, sentAt: string) =>
          loc(id, { dismissed: { sentAt, synced: true } });
        const late = req("late", { dueAt: at(25), status: "missed" });
        const again = req("again", { sentAt: at(26), dueAt: at(27) });
        const locals = [
          dismissed("late", late.sentAt),
          dismissed("again", at(19)),
          dismissed("missed", item("x").sentAt),
          dismissed("answered", item("x").sentAt),
        ];
        const v = view(
          [missedOn("missed", at(24)), answered("answered", at(25))],
          NOW,
          locals,
          [late, again],
        );
        expect(ids(v.toFill)).toEqual(["again"]);
        expect(ids(v.done)).toEqual(["answered"]);
        expect(dueCount([late, again], locals, new Set(["ellie"]), NOW)).toBe(
          1,
        );
      });
    });

    it("lines without a coach name", () => {
      expect(repliedLine(null)).toBe("Your coach replied");
      expect(pausedLine("")).toBe("Paused by your coach");
      expect(pausedLine("Ellie Hart")).toBe("Paused by Ellie");
    });
  });

  it("offline line names what waits to send", () => {
    expect(offlineLine(["Daily check-in"])).toBe(
      "You’re offline. Daily check-in is saved on this phone and sends when you’re back.",
    );
    expect(offlineLine(["a", "b"])).toBe(
      "You’re offline. 2 forms are saved on this phone and send when you’re back.",
    );
    expect(offlineLine([])).toMatch(/^You’re offline. Forms you fill in/);
  });
});

describe("dueCount (Train's badge)", () => {
  const coaches = new Set(["ellie", "m"]);

  it("counts every current coach's forms, late and rejected ones included", () => {
    expect(
      dueCount(
        [
          req("a"),
          req("late", { late: true }),
          req("rejected"),
          req("m1", { coach: { id: "m", name: null } }),
          req("gone", { coach: { id: "old", name: "Old" } }),
        ],
        [loc("rejected", { submittedAt: at(25), rejected: "photo" as never })],
        coaches,
      ),
    ).toBe(4);
  });

  it("leaves out forms sent from this phone, and closed ones", () => {
    expect(
      dueCount(
        [req("sent"), req("closed"), req("draft")],
        [
          loc("sent", { submittedAt: at(25) }),
          loc("closed", { closed: true }),
          loc("draft", { answers: { q: 1 } }),
        ],
        coaches,
      ),
    ).toBe(1);
  });
});

describe("joining forms (C10q)", () => {
  const requests = [
    req("j1", { trigger: "on_join" }),
    req("w", { trigger: "weekly" }),
    req("j2", { trigger: "on_join" }),
    req("j3", { trigger: "on_join", coach: { id: "marcus", name: "M" } }),
  ];

  it("one coach's joining forms in order, not yet sent", () => {
    expect(joiningForms(requests, [], "ellie").map((r) => r.id)).toEqual([
      "j1",
      "j2",
    ]);
    expect(
      joiningForms(requests, [loc("j1", { submittedAt: at(26) })], "ellie").map(
        (r) => r.id,
      ),
    ).toEqual(["j2"]);
  });

  it("opens by itself only while none has been seen or started", () => {
    const joining = joiningForms(requests, [], "ellie");
    expect(shouldShowJoinIntro(joining, [])).toBe(true);
    expect(shouldShowJoinIntro(joining, [loc("j1")])).toBe(true);
    expect(shouldShowJoinIntro(joining, [loc("j2", { introSeen: true })])).toBe(
      false,
    );
    expect(
      shouldShowJoinIntro(joining, [loc("j1", { answers: { q0: "x" } })]),
    ).toBe(false);
    expect(shouldShowJoinIntro([], [])).toBe(false);
  });

  it("headline, strip and the next one", () => {
    expect(joinHeadline(2)).toBe("Two forms to get started");
    expect(joinHeadline(1)).toBe("One form to get started");
    expect(joinHeadline(12)).toBe("12 forms to get started");
    expect(joinSummary(joiningForms(requests, [], "ellie"))).toEqual({
      forms: 2,
      questions: 4,
      minutes: 2,
    });
    expect(nextJoiningForm(requests, [], "ellie", "j1")?.id).toBe("j2");
    expect(nextJoiningForm(requests, [], "ellie", "j2")?.id).toBe("j1");
    expect(
      nextJoiningForm(
        requests,
        [loc("j1", { submittedAt: at(26) })],
        "ellie",
        "j2",
      ),
    ).toBeNull();
  });
});
