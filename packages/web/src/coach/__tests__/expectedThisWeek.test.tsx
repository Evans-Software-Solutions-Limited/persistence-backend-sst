import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { ClientPage } from "../clients/ClientPage";
import {
  ExpectedThisWeekView,
  ExpectedThisWeekContainer,
} from "../clients/expected/ExpectedThisWeek";
import {
  expectedRows,
  formLine,
  ordinal,
  workoutLine,
} from "../clients/expected/lib";
import type {
  ExpectedForm,
  ExpectedWeek,
  ExpectedWorkout,
} from "../clients/sections/types";
import type { SectionState } from "../clients/sections/parts";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
  setOnline,
} from "./helpers";

/** PER-221: "Expected this week" on the client Overview (C10f). */

afterEach(() => {
  cleanup();
  setOnline(true);
});

/** Local times, so the words don't depend on the test machine's zone. */
const local = (month: number, day: number, h: number, m = 0) =>
  new Date(2026, month - 1, day, h, m).toISOString();

function workout(over: Partial<ExpectedWorkout> = {}): ExpectedWorkout {
  return {
    name: "Lower B",
    programmeName: "Lean bulk",
    done: 3,
    target: 4,
    status: "notYet",
    ...over,
  };
}

function form(over: Partial<ExpectedForm> = {}): ExpectedForm {
  return {
    formId: "f-1",
    title: "Progress review",
    status: "outstanding",
    sentAt: local(11, 1, 9),
    dueAt: null,
    reminderAt: local(11, 3, 9),
    nextSendAt: null,
    doneAt: null,
    ...over,
  };
}

/** The canvas's three rows (C10f). */
const CANVAS: ExpectedWeek = {
  workout: workout(),
  forms: [
    form(),
    form({
      formId: "f-2",
      title: "Weekly check-in",
      status: "notSent",
      sentAt: null,
      reminderAt: null,
      nextSendAt: local(11, 2, 9),
    }),
  ],
  asOf: "2026-10-31T12:00:00.000Z",
};

describe("ordinal", () => {
  it("adds st, nd, rd and th, with the teens as th", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
      "101st",
    ]);
  });
});

describe("workoutLine", () => {
  it("names the session it would be, with no day (programme order)", () => {
    expect(workoutLine(workout())).toBe("4th of 4 sessions");
    expect(workoutLine(workout({ done: 0, target: 1 }))).toBe(
      "1st of 1 session",
    );
  });

  it("a met week counts what's done", () => {
    expect(
      workoutLine(workout({ name: null, done: 4, target: 4, status: "done" })),
    ).toBe("4 of 4 sessions");
  });

  it("no target: the programme, and the count when tracked", () => {
    expect(workoutLine(workout({ target: null, done: null }))).toBe(
      "Lean bulk",
    );
    expect(workoutLine(workout({ target: null, done: 1 }))).toBe(
      "Lean bulk · 1 session in the last 7 days",
    );
    expect(
      workoutLine(workout({ programmeName: null, target: null, done: 2 })),
    ).toBe("2 sessions in the last 7 days");
  });
});

describe("formLine", () => {
  it("Outstanding: when it went out and the next reminder", () => {
    expect(formLine(form())).toBe("Sent Sun 1 Nov · reminder Tue 09:00");
  });

  it("with no reminder left, its due time", () => {
    expect(formLine(form({ reminderAt: null, dueAt: local(11, 2, 12) }))).toBe(
      "Sent Sun 1 Nov · due Mon 12:00",
    );
    expect(
      formLine(
        form({ status: "overdue", reminderAt: null, dueAt: local(11, 2, 12) }),
      ),
    ).toBe("Sent Sun 1 Nov · due Mon 12:00");
    expect(formLine(form({ reminderAt: null }))).toBe("Sent Sun 1 Nov");
    expect(formLine(form({ sentAt: null, reminderAt: null }))).toBe("");
  });

  it("Not sent yet: the next send; Done: when it came back", () => {
    expect(
      formLine(form({ status: "notSent", nextSendAt: local(11, 8, 9) })),
    ).toBe("Next Sun 09:00");
    expect(formLine(form({ status: "notSent", nextSendAt: null }))).toBe("");
    expect(
      formLine(form({ status: "done", doneAt: local(11, 1, 10, 14) })),
    ).toBe("Sun 10:14");
    expect(formLine(form({ status: "done", doneAt: null }))).toBe("");
  });
});

describe("expectedRows", () => {
  it("the workout first, then the forms, each with words for its status", () => {
    const rows = expectedRows({
      workout: workout({ name: null, done: 4, status: "done" }),
      forms: [
        form({ status: "overdue" }),
        form({ formId: "f-2", status: "done" }),
      ],
    });
    expect(rows.map((r) => [r.title, r.status.label, r.status.tone])).toEqual([
      ["Training", "Done", "ok"],
      ["Progress review", "Overdue", "warn"],
      ["Progress review", "Done", "ok"],
    ]);
  });

  it("nothing expected: no rows", () => {
    expect(expectedRows({ workout: null, forms: [] })).toEqual([]);
  });
});

describe("ExpectedThisWeekView", () => {
  it("draws the canvas rows: icon, name, line and a worded status", () => {
    const { container } = render(
      <ExpectedThisWeekView
        state={{ kind: "ready", data: CANVAS }}
        clientFirst="Sam"
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Expected this week" }),
    ).toBeTruthy();
    const rows = within(container.querySelector("ul.exp-week")!).getAllByRole(
      "listitem",
    );
    expect(rows.map((r) => r.textContent)).toEqual([
      "Lower B4th of 4 sessionsNot yet",
      "Progress reviewSent Sun 1 Nov · reminder Tue 09:00Outstanding",
      "Weekly check-inNext Mon 09:00Not sent yet",
    ]);
    expect(rows.map((r) => r.querySelector(".pl")!.className)).toEqual([
      "pl exp-pl idle",
      "pl exp-pl warn",
      "pl exp-pl idle",
    ]);
    // Words and an icon, never colour alone; violet row icons.
    for (const r of rows) {
      expect(r.querySelectorAll("svg.exp-ic")).toHaveLength(1);
      expect(r.querySelectorAll(".pl svg")).toHaveLength(1);
    }
    expect(rows[0]!.getAttribute("data-kind")).toBe("workout");
    expect(rows[1]!.getAttribute("data-kind")).toBe("form");
    // No weekday on programme work (product rule).
    expect(rows[0]!.textContent).not.toMatch(/Mon|Tue|Wed|Thu|Fri|Sat|Sun/);
  });

  it("a Done row has a check, and a row with no line draws none", () => {
    const { container } = render(
      <ExpectedThisWeekView
        state={{
          kind: "ready",
          data: {
            workout: null,
            forms: [form({ status: "done", doneAt: null })],
            asOf: "",
          },
        }}
        clientFirst="Sam"
      />,
    );
    const row = container.querySelector("li")!;
    expect(row.querySelector(".s")).toBeNull();
    expect(row.querySelector(".pl")!.textContent).toBe("Done");
    expect(row.querySelector(".pl")!.className).toContain("ok");
  });

  it("draws nothing while loading, switched off, or with nothing expected", () => {
    const states: SectionState<ExpectedWeek>[] = [
      { kind: "loading" },
      { kind: "off" },
      { kind: "ready", data: { workout: null, forms: [], asOf: "" } },
    ];
    for (const state of states) {
      const { container } = render(
        <ExpectedThisWeekView state={state} clientFirst="Sam" />,
      );
      expect(container.innerHTML).toBe("");
      cleanup();
    }
  });

  it("a failed read says so with Retry; offline says when it will show", () => {
    const retry = vi.fn();
    render(
      <ExpectedThisWeekView
        state={{ kind: "error", offline: false, retry }}
        clientFirst="Sam"
      />,
    );
    expect(screen.getByText(/We couldn't load Sam's week\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalled();
    cleanup();
    render(
      <ExpectedThisWeekView
        state={{ kind: "error", offline: true, retry }}
        clientFirst="Sam"
      />,
    );
    expect(
      screen.getByText(
        /You're offline\. Sam's week will show when you're back online\./,
      ),
    ).toBeTruthy();
  });
});

describe("Overview: Expected this week", () => {
  const PATH = "/coach/clients/:clientId/:tab?";

  it("sits under the AI weekly summary with the client's rows", async () => {
    const sections = fakeSectionsApi({
      expectedWeek: vi.fn().mockResolvedValue(CANVAS),
    });
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      sections,
    });
    await screen.findByText("Lower B");
    expect(sections.expectedWeek).toHaveBeenCalledWith(CLIENT_ID);
    const titles = [
      ...container.querySelectorAll<HTMLElement>(
        '[data-frame="client-overview"] h2',
      ),
    ].map((h) => h.textContent);
    const ai = titles.findIndex((t) => t?.startsWith("AI weekly summary"));
    expect(titles[ai + 1]).toBe("Expected this week");
    expect(screen.getByText("Not sent yet")).toBeTruthy();
  });

  it("nothing expected: no section", async () => {
    const sections = fakeSectionsApi();
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      sections,
    });
    await waitFor(() => expect(sections.expectedWeek).toHaveBeenCalled());
    await screen.findByRole("heading", { name: "Sam Patel" });
    expect(screen.queryByText("Expected this week")).toBeNull();
  });

  it("a failed read offers Retry, which reads again", async () => {
    const expectedWeek = vi
      .fn()
      // A refusal is shown at once (no retries).
      .mockRejectedValueOnce(apiError(403, { code: "not_your_client" }))
      .mockResolvedValue(CANVAS);
    renderCoach(
      <ExpectedThisWeekContainer clientId={CLIENT_ID} clientName="Sam Patel" />,
      {
        route: "/x",
        path: "/x",
        api: fakeApi(),
        sections: fakeSectionsApi({ expectedWeek }),
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Lower B")).toBeTruthy();
    expect(expectedWeek).toHaveBeenCalledTimes(2);
  });

  it("offline before the first answer says so", async () => {
    setOnline(false);
    renderCoach(
      <ExpectedThisWeekContainer clientId={CLIENT_ID} clientName="Sam Patel" />,
      {
        route: "/x",
        path: "/x",
        api: fakeApi(),
        sections: fakeSectionsApi({
          expectedWeek: vi.fn(() => new Promise(() => {})),
        }),
      },
    );
    expect(
      await screen.findByText(/You're offline\. Sam's week will show/),
    ).toBeTruthy();
  });
});
