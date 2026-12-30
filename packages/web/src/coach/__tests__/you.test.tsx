import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Outlet, Route, Routes } from "react-router";
import { CoachApiError } from "../api/coachApi";
import { loadSession, saveSession } from "../api/coachAuth";
import { NotificationSettingsContainer } from "../notifications/NotificationSettingsContainer";
import { CoachLayout } from "../shell/CoachLayout";
import { YouApiContext, type YouApi } from "../you/api";
import { SetupChecklistContainer } from "../you/SetupChecklistContainer";
import { YouContainer } from "../you/YouContainer";
import {
  activeDelta,
  adherenceCells,
  coachLine,
  hoursMinutes,
  leftLine,
  monthName,
  notificationsLine,
  ownSession,
  practiceCells,
  programmeLine,
  recordsLine,
  replyLine,
  setupLine,
  storeLabel,
  subscriptionLine,
  webPlanLine,
  weekCells,
} from "../you/lib";
import type {
  OwnProgramme,
  PracticeSummary,
  SetupStepKey,
  WeekRecap,
} from "../you/types";
import type { ScheduleSession } from "../notifications/types";
import { currentPath, fakeApi, renderCoach } from "./helpers";
import {
  NOW,
  fakeNotificationsApi,
  notificationSettings,
  todayPayload,
} from "./notificationsFixtures";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

/** PER-217 (C9a): the web You place, and settings moving under it. */

function practice(over: Partial<PracticeSummary> = {}): PracticeSummary {
  return {
    timezone: "Europe/London",
    month: {
      from: "2026-11-01",
      to: "2026-11-25",
      previousFrom: "2026-10-01",
      previousTo: "2026-10-31",
    },
    trainer: { name: "Ellie Hart", coachSince: "2025-03-14T10:00:00.000Z" },
    activeClients: { count: 14, previous: 12 },
    retention: {
      pct: 92,
      windowDays: 90,
      left: { month: "2026-08", count: 1 },
    },
    records: { count: 9, names: ["Squat", "Bench", "5k"] },
    checkIns: { answered: 41, reviewed: 38, avgReplyMinutes: 190 },
    seats: { used: 14, limit: 20, plan: "Coach Pro" },
    setup: setup(),
    asOf: NOW.toISOString(),
    ...over,
  };
}

const STEPS: SetupStepKey[] = [
  "profile",
  "plan",
  "inviteCode",
  "firstClient",
  "programme",
  "notifications",
];

function setup(notDone: SetupStepKey[] = []): PracticeSummary["setup"] {
  const steps = STEPS.map((key) => ({ key, done: !notDone.includes(key) }));
  return { steps, done: steps.filter((s) => s.done).length };
}

const PROGRAMME: OwnProgramme = {
  name: "Strength block",
  weekOfProgramme: { week: 3, of: 8 },
  assignedByName: "Ellie Hart",
  // fakeApi()'s coach profile id.
  assignedById: "coach-1",
};

const WEEK: WeekRecap = {
  totals: { workouts: 3, durationSeconds: 11_400, volumeKg: 14_230, sets: 40 },
  records: [{}, {}],
};

function session(over: Partial<ScheduleSession> = {}): ScheduleSession {
  return {
    id: "s",
    kind: "own_training",
    startsAt: new Date(2026, 10, 25, 18, 0).toISOString(),
    endsAt: new Date(2026, 10, 25, 19, 0).toISOString(),
    durationMin: 60,
    location: null,
    workout: { id: "w", name: "Upper A" },
    cancelledAt: null,
    attendees: [],
    ...over,
  };
}

// ─── Display helpers ─────────────────────────────────────────────────────────

describe("You · lib", () => {
  it("names months", () => {
    expect(monthName("2026-11-01")).toBe("November");
    expect(monthName("2026-08")).toBe("August");
    expect(monthName("bad")).toBe("");
  });

  it("builds the profile line from what's known", () => {
    expect(coachLine("Coach Pro", "2025-03-14T10:00:00.000Z")).toBe(
      "Coach Pro · coaching since March 2025",
    );
    expect(coachLine(null, "2025-03-14T10:00:00.000Z")).toBe(
      "coaching since March 2025",
    );
    expect(coachLine("Coach Pro", null)).toBe("Coach Pro");
    expect(coachLine(null, null)).toBe("");
  });

  it("compares active clients with last month", () => {
    expect(activeDelta(practice())).toBe("+2 vs Oct");
    expect(
      activeDelta(practice({ activeClients: { count: 11, previous: 12 } })),
    ).toBe("−1 vs Oct");
    expect(
      activeDelta(practice({ activeClients: { count: 12, previous: 12 } })),
    ).toBe("Same as Oct");
  });

  it("says who left, and when", () => {
    expect(leftLine(practice())).toBe("1 left in Aug");
    expect(
      leftLine(
        practice({
          retention: {
            pct: 100,
            windowDays: 90,
            left: { month: null, count: 0 },
          },
        }),
      ),
    ).toBe("Nobody left");
  });

  it("names the record exercises in sentence case", () => {
    expect(recordsLine(["Squat", "Bench", "5k"])).toBe("Squat, bench, 5k");
    expect(recordsLine([])).toBe("None yet");
  });

  it("gives the average reply in minutes or hours", () => {
    expect(replyLine(190, 41)).toBe("avg reply 3 h");
    expect(replyLine(45, 3)).toBe("avg reply 45 min");
    expect(replyLine(null, 3)).toBe("None reviewed yet");
    expect(replyLine(null, 0)).toBe("None answered yet");
  });

  it("shows adherence per area, never blended, and only tracked areas", () => {
    expect(adherenceCells({})).toEqual([]);
    expect(
      adherenceCells({
        training: { done: 0, target: 0, clients: 1 },
        calories: {
          daysOnTarget: 0,
          daysCounted: 0,
          daysNotLogged: 7,
          clients: 1,
        },
      }),
    ).toEqual([]);
    expect(
      adherenceCells(todayPayload().strip).map((c) => [c.label, c.value]),
    ).toEqual([
      ["Training · 7 d", "9/12"],
      ["Calories · 7 d", "10/14"],
    ]);
  });

  it("lays out the practice row in the canvas order", () => {
    const cells = practiceCells(practice(), todayPayload().strip);
    expect(cells.map((c) => [c.label, c.value, c.sub])).toEqual([
      ["Active clients", "14", "+2 vs Oct"],
      ["Training · 7 d", "9/12", "sessions done"],
      ["Calories · 7 d", "10/14", "days on target"],
      ["Retention · 90 d", "92%", "1 left in Aug"],
      ["Client records", "9", "Squat, bench, 5k"],
      ["Check-ins reviewed", "38 of 41", "avg reply 3 h"],
      ["Seats", "14 of 20", "Coach Pro"],
    ]);
    expect(cells.find((c) => c.key === "records")?.gold).toBe(true);
    expect(cells.some((c) => /adherence/i.test(c.label))).toBe(false);
  });

  it("copes with no Today, no retention base and no plan", () => {
    const cells = practiceCells(
      practice({
        retention: {
          pct: null,
          windowDays: 90,
          left: { month: null, count: 0 },
        },
        seats: { used: 3, limit: null, plan: null },
      }),
      null,
    );
    expect(cells.map((c) => c.key)).toEqual([
      "clients",
      "retention",
      "records",
      "checkins",
      "seats",
    ]);
    expect(cells[1]?.value).toBe("–");
    expect(cells[4]).toMatchObject({ value: "3", sub: "No plan" });
  });

  it("finds today's own training that isn't over or cancelled", () => {
    const now = new Date(2026, 10, 25, 14, 0);
    expect(
      ownSession(
        [
          session({ id: "client", kind: "in_person" }),
          session({
            id: "over",
            startsAt: new Date(2026, 10, 25, 7).toISOString(),
            endsAt: new Date(2026, 10, 25, 8).toISOString(),
          }),
          session({ id: "off", cancelledAt: "x" }),
          session({
            id: "late",
            startsAt: new Date(2026, 10, 25, 20, 0).toISOString(),
            endsAt: new Date(2026, 10, 25, 21, 0).toISOString(),
            workout: { id: "w2", name: "Lower B" },
          }),
          session({ location: "Gym" }),
        ],
        now,
      ),
    ).toEqual({ when: "Today · 18:00", name: "Upper A", sub: "60 min · Gym" });
    expect(ownSession([session({ workout: null })], now)?.name).toBe(
      "Your training",
    );
    expect(ownSession([], now)).toBeNull();
  });

  it("sums the coach's own week", () => {
    expect(hoursMinutes(11_400)).toBe("3:10");
    expect(hoursMinutes(0)).toBe("0:00");
    expect(weekCells(WEEK).map((c) => [c.label, c.value, c.unit])).toEqual([
      ["Workouts", "3", null],
      ["Volume", "14.2", "t"],
      ["Time", "3:10", "h"],
      ["Records", "2", null],
    ]);
  });

  it("summarises notification settings and the plan", () => {
    expect(notificationsLine(undefined)).toBe("12 events");
    expect(notificationsLine(notificationSettings())).toBe("12 events");
    expect(
      notificationsLine(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
    ).toBe("12 events · quiet 21:00–07:00");
    expect(subscriptionLine(undefined)).toBe("Your coach plan");
    expect(subscriptionLine(practice())).toBe("Coach Pro · 14 of 20 clients");
    expect(
      subscriptionLine(
        practice({ seats: { used: 4, limit: null, plan: null } }),
      ),
    ).toBe("4 clients");
  });
});

describe("You · programme and setup lines", () => {
  it("names the coach's own programme by week, set by you (by id)", () => {
    expect(programmeLine(PROGRAMME, "coach-1")).toEqual({
      text: "Strength block · week 3 of 8",
      setBy: "you",
    });
    // The assigner's stored name doesn't matter: a renamed coach is still you.
    expect(
      programmeLine({ ...PROGRAMME, assignedByName: "Old Name" }, "coach-1")
        .setBy,
    ).toBe("you");
  });

  it("names another assigner, and leaves it off with no name", () => {
    const other = { ...PROGRAMME, assignedById: "coach-2" };
    expect(programmeLine(other, "coach-1").setBy).toBe("Ellie Hart");
    // Same name, different coach: not "you".
    expect(programmeLine(PROGRAMME, "coach-9").setBy).toBe("Ellie Hart");
    expect(programmeLine(PROGRAMME, null).setBy).toBe("Ellie Hart");
    expect(
      programmeLine(
        { ...PROGRAMME, assignedById: null, assignedByName: "  " },
        "coach-1",
      ),
    ).toEqual({ text: "Strength block · week 3 of 8", setBy: null });
  });

  it("an ongoing programme has a week and no total", () => {
    expect(
      programmeLine(
        { ...PROGRAMME, weekOfProgramme: { week: 12, of: null } },
        "coach-1",
      ).text,
    ).toBe("Strength block · week 12");
  });

  it("names who manages the plan from RevenueCat's store", () => {
    expect(storeLabel("app_store")).toBe("Managed in the App Store");
    expect(storeLabel("mac_app_store")).toBe("Managed in the App Store");
    expect(storeLabel("play_store")).toBe("Managed in Google Play");
    expect(storeLabel("amazon")).toBe("Managed in the Amazon Appstore");
    expect(storeLabel("stripe")).toBe("Managed by Stripe");
    expect(storeLabel("rc_billing")).toBe("Managed on the web");
    expect(storeLabel("promotional")).toBe("Managed online");
    expect(storeLabel(null)).toBe("Managed online");
  });

  it("says done when every step is, and counts otherwise", () => {
    expect(setupLine(practice())).toBe("Done · 6 of 6");
    expect(setupLine(practice({ setup: setup(["plan", "programme"]) }))).toBe(
      "4 of 6 done",
    );
    expect(setupLine(undefined)).toBe("Get your practice ready");
  });
});

// ─── Container (C9a) ─────────────────────────────────────────────────────────

function fakeYou(over: Partial<Record<keyof YouApi, unknown>> = {}) {
  return {
    practice: vi.fn().mockResolvedValue(practice()),
    week: vi.fn().mockResolvedValue(WEEK),
    programme: vi.fn().mockResolvedValue(PROGRAMME),
    management: vi.fn().mockResolvedValue({ link: null, webPlan: null }),
    updateProfile: vi.fn(async (input: { fullName: string }) => ({
      id: "coach-1",
      fullName: input.fullName,
      avatarUrl: null,
      role: "personal_trainer",
    })),
    ...over,
  } as unknown as YouApi & Record<keyof YouApi, ReturnType<typeof vi.fn>>;
}

function renderYou({
  you = fakeYou(),
  notifications = fakeNotificationsApi({
    today: vi.fn().mockResolvedValue(todayPayload()),
    settings: vi.fn().mockResolvedValue(
      notificationSettings({
        quietHours: { enabled: true, from: "21:00", until: "07:00" },
      }),
    ),
  }),
  onSignOut = vi.fn() as (() => void) | null,
  route = "/coach/you",
} = {}) {
  const page = (
    <YouApiContext.Provider value={you}>
      <Routes>
        <Route
          element={<Outlet context={onSignOut ? { onSignOut } : undefined} />}
        >
          <Route index element={<YouContainer />} />
        </Route>
      </Routes>
    </YouApiContext.Provider>
  );
  renderCoach(page, {
    route,
    path: "/coach/you/*",
    api: fakeApi(),
    notifications,
  });
  return { you, onSignOut };
}

describe("YouContainer", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the profile, the month's practice per area, training and settings", async () => {
    renderYou();
    expect(
      await screen.findByRole("heading", { name: "Ellie Hart", level: 1 }),
    ).toBeTruthy();
    expect(
      await screen.findByText("Coach Pro · coaching since March 2025"),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Your practice · November" }),
    ).toBeTruthy();
    await screen.findByText("Training · 7 d");
    expect(screen.getByText("9/12")).toBeTruthy();
    expect(screen.getByText("10/14")).toBeTruthy();
    expect(screen.queryByText(/Avg adherence/i)).toBeNull();
    expect(screen.queryByText(/vs September/)).toBeNull();
    expect(screen.getByText("38 of 41")).toBeTruthy();
    expect(screen.getByText("14 of 20")).toBeTruthy();
    expect(screen.getByText("9").className).toContain("yo-gold");

    // Your training: today's own session and the week.
    expect(await screen.findByText("Today · 18:00")).toBeTruthy();
    expect(screen.getByText("Upper A")).toBeTruthy();
    const week = await screen.findByLabelText("Your training this week");
    expect(within(week).getByText("14.2").textContent).toBe("14.2t");
    expect(within(week).getByText("3:10").textContent).toBe("3:10h");

    // Settings: Notifications under You, invite, plan.
    const notif = await screen.findByRole("link", { name: /Notifications/ });
    expect(notif.getAttribute("href")).toBe("/coach/you/notifications");
    await waitFor(() =>
      expect(notif.textContent).toContain("12 events · quiet 21:00–07:00"),
    );
    expect(
      screen.getByRole("link", { name: /Invite codes/ }).getAttribute("href"),
    ).toBe("/coach/clients/new");
    const sub = screen.getByRole("link", { name: /Subscription/ });
    expect(sub.getAttribute("href")).toBe("/pricing?for=coaches");
    expect(sub.textContent).toContain("Coach Pro · 14 of 20 clients");
  });

  it("says the coach's own training is in the app", async () => {
    renderYou();
    const start = await screen.findByRole("button", { name: "Start" });
    expect(screen.queryByText(/in the Persistence app/)).toBeNull();
    fireEvent.click(start);
    expect(screen.getByText(/in the Persistence app/)).toBeTruthy();
    for (const name of [
      "Open athlete mode",
      "Plan my training",
      "Plan my meals",
    ]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
  });

  it("with nothing booked today there's no Start", async () => {
    renderYou({
      notifications: fakeNotificationsApi({
        today: vi.fn().mockResolvedValue(todayPayload({ schedule: [] })),
      }),
    });
    expect(await screen.findByText("No training booked")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("signs out with the layout's sign-out", async () => {
    const { onSignOut } = renderYou();
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("has no Sign out outside the layout", async () => {
    renderYou({ onSignOut: null });
    await screen.findByText("38 of 41");
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("shows loading, then an error with Try again", async () => {
    let fail = true;
    const you = fakeYou({
      practice: vi.fn(() =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve(practice()),
      ),
    });
    renderYou({ you });
    expect(screen.getByText("Loading your practice…")).toBeTruthy();
    expect(
      await screen.findByText("We couldn't load your practice numbers."),
    ).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("38 of 41")).toBeTruthy();
  });

  it("shows the coach's programme line under today's session", async () => {
    renderYou();
    expect(await screen.findByText("set by you")).toBeTruthy();
    expect(screen.getByText("set by you").parentElement?.textContent).toBe(
      "Strength block · week 3 of 8 · set by you",
    );
    // No dates on programme work.
    expect(screen.queryByText(/\d{1,2} (Nov|Dec)|20\d\d-/)).toBeNull();
  });

  it("with no programme, today's session shows its own line", async () => {
    renderYou({
      you: fakeYou({ programme: vi.fn().mockResolvedValue(null) }),
      notifications: fakeNotificationsApi({
        today: vi
          .fn()
          .mockResolvedValue(
            todayPayload({ schedule: [session({ location: "Gym" })] }),
          ),
      }),
    });
    expect(await screen.findByText("60 min · Gym")).toBeTruthy();
    expect(screen.queryByText(/set by/)).toBeNull();
  });

  it("with a RevenueCat link, Subscription opens it in a new tab", async () => {
    renderYou({
      you: fakeYou({
        management: vi.fn().mockResolvedValue({
          link: {
            managementUrl: "https://apps.apple.com/account/subscriptions",
            store: "app_store",
          },
          webPlan: null,
        }),
      }),
    });
    const row = await screen.findByRole("link", {
      name: /Manage subscription/,
    });
    expect(row.getAttribute("href")).toBe(
      "https://apps.apple.com/account/subscriptions",
    );
    expect(row.getAttribute("target")).toBe("_blank");
    expect(row.getAttribute("rel")).toBe("noopener noreferrer");
    expect(row.textContent).toContain("Subscription");
    expect(row.textContent).toContain("Managed in the App Store");
    await waitFor(() =>
      expect(row.textContent).toContain("Coach Pro · 14 of 20 clients"),
    );
    expect(
      screen
        .queryAllByRole("link")
        .some((l) => l.getAttribute("href") === "/pricing?for=coaches"),
    ).toBe(false);
  });

  it("with no link, or a failed read, Subscription keeps the plans link", async () => {
    renderYou({
      you: fakeYou({ management: vi.fn().mockRejectedValue(new Error("x")) }),
    });
    const sub = await screen.findByRole("link", { name: /Subscription/ });
    await waitFor(() => expect(sub.textContent).toContain("Coach Pro"));
    expect(sub.getAttribute("href")).toBe("/pricing?for=coaches");
    expect(screen.queryByText(/Manage subscription/)).toBeNull();
  });

  it("links the setup checklist with its count, and no Branding row", async () => {
    renderYou({
      you: fakeYou({
        practice: vi
          .fn()
          .mockResolvedValue(practice({ setup: setup(["notifications"]) })),
      }),
    });
    const row = await screen.findByRole("link", { name: /Setup checklist/ });
    expect(row.getAttribute("href")).toBe("/coach/you/setup");
    await waitFor(() => expect(row.textContent).toContain("5 of 6 done"));
    expect(screen.queryByText(/Branding/)).toBeNull();
  });
});

// ─── Cancel plan (a plan bought by card on the website) ──────────────────────

describe("Cancel plan", () => {
  const WEB_PLAN = {
    id: "row-1",
    periodEndsAt: "2027-03-03T12:00:00.000Z",
    cancelled: false,
    pastDue: false,
  };

  async function openCancel(
    cancelPlan: ReturnType<typeof vi.fn>,
    management = vi.fn().mockResolvedValue({ link: null, webPlan: WEB_PLAN }),
  ) {
    const you = fakeYou({ management, cancelPlan });
    renderYou({ you });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Cancel your plan?",
    });
    const press = () =>
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Cancel plan" }),
      );
    return { you, dialog, press };
  }

  it("says when the plan renews or ends", () => {
    expect(webPlanLine(WEB_PLAN)).toBe("Renews 3 Mar 2027");
    expect(webPlanLine({ ...WEB_PLAN, cancelled: true })).toBe(
      "Cancelled · ends 3 Mar 2027",
    );
    const noDate = { ...WEB_PLAN, periodEndsAt: null };
    expect(webPlanLine(noDate)).toBe("Managed on the web");
    expect(webPlanLine({ ...noDate, cancelled: true })).toBe("Cancelled");
    // A failed payment has already closed the workspace: no date to give.
    const pastDue = { ...WEB_PLAN, pastDue: true };
    expect(webPlanLine(pastDue)).toBe("Payment failed");
    expect(webPlanLine({ ...pastDue, cancelled: true })).toBe("Cancelled");
  });

  it("asks first, then cancels and shows when the plan ends", async () => {
    const cancelPlan = vi
      .fn()
      .mockResolvedValue({ subscription_ends_at: "2027-03-04T12:00:00.000Z" });
    const { dialog, press } = await openCancel(cancelPlan);
    expect(dialog.textContent).toContain("until 3 Mar 2027");
    expect(within(dialog).getByRole("link").getAttribute("href")).toMatch(
      /^mailto:/,
    );
    expect(cancelPlan).not.toHaveBeenCalled();

    press();
    // The server's date, not the one shown before.
    expect(await screen.findByText("Cancelled · ends 4 Mar 2027")).toBeTruthy();
    expect(cancelPlan).toHaveBeenCalledTimes(1);
    expect(cancelPlan).toHaveBeenCalledWith("row-1", expect.any(String));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel plan" })).toBeNull();
  });

  it("Keep plan changes nothing", async () => {
    const cancelPlan = vi.fn();
    const { dialog } = await openCancel(cancelPlan);
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep plan" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(cancelPlan).not.toHaveBeenCalled();
    expect(screen.getByText("Renews 3 Mar 2027")).toBeTruthy();
  });

  it("a failure keeps the dialog, and can be tried again", async () => {
    const cancelPlan = vi
      .fn()
      .mockRejectedValueOnce(new CoachApiError(0, null, true))
      .mockRejectedValueOnce(
        new CoachApiError(409, {
          code: "subscription_change_pending",
          error: "A previous subscription change is still being processed.",
        }),
      )
      .mockRejectedValueOnce(
        new CoachApiError(502, { code: "subscription_cancel_failed" }),
      )
      .mockResolvedValue({ subscription_ends_at: WEB_PLAN.periodEndsAt });
    const { dialog, press } = await openCancel(cancelPlan);
    press();
    expect(await within(dialog).findByText(/You're offline/)).toBeTruthy();
    press();
    expect(await within(dialog).findByText(/still going through/)).toBeTruthy();
    press();
    expect(
      await within(dialog).findByText(/couldn't confirm your cancellation/),
    ).toBeTruthy();
    expect(screen.getByText("Renews 3 Mar 2027")).toBeTruthy();
    press();
    expect(await screen.findByText(/^Cancelled/)).toBeTruthy();
    // The same cancel until Stripe refuses it; Stripe would repeat that
    // refusal for a used key, so the next press is a new one.
    const keys = cancelPlan.mock.calls.map((c) => c[1]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
  });

  it("already cancelled somewhere else: shows that, not a failure", async () => {
    const { press } = await openCancel(
      vi
        .fn()
        .mockRejectedValue(
          new CoachApiError(400, { code: "subscription_already_cancelled" }),
        ),
      vi
        .fn()
        .mockResolvedValueOnce({ link: null, webPlan: WEB_PLAN })
        .mockResolvedValue({
          link: null,
          webPlan: { ...WEB_PLAN, cancelled: true },
        }),
    );
    press();
    expect(await screen.findByText("Cancelled · ends 3 Mar 2027")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ─── Edit profile (C9a) ──────────────────────────────────────────────────────

describe("Edit profile", () => {
  async function openEdit(you = fakeYou()) {
    renderYou({ you });
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit profile" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Edit profile" });
    const input = within(dialog).getByLabelText<HTMLInputElement>("Name");
    await waitFor(() => expect(input.value).toBe("Ellie Hart"));
    return { you, dialog, input };
  }

  it("saves the name through PATCH /profile and shows it", async () => {
    const { you, dialog, input } = await openEdit();
    expect(currentPath()).toBe("/coach/you?edit=profile");
    fireEvent.change(input, { target: { value: "  Ellie Hart-Jones " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Edit profile" })).toBeNull(),
    );
    expect(you.updateProfile).toHaveBeenCalledTimes(1);
    expect(you.updateProfile).toHaveBeenCalledWith({
      fullName: "Ellie Hart-Jones",
    });
    expect(
      await screen.findByRole("heading", {
        name: "Ellie Hart-Jones",
        level: 1,
      }),
    ).toBeTruthy();
    // The practice summary (name, setup checklist) is read again.
    await waitFor(() => expect(you.practice).toHaveBeenCalledTimes(2));
    expect(currentPath()).toBe("/coach/you");
  });

  it("after a rename the programme line still says set by you", async () => {
    // The cached Home read still carries the old assigner name.
    const { dialog, input } = await openEdit();
    expect(await screen.findByText("set by you")).toBeTruthy();
    fireEvent.change(input, { target: { value: "Ellie Hart-Jones" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await screen.findByRole("heading", {
        name: "Ellie Hart-Jones",
        level: 1,
      }),
    ).toBeTruthy();
    expect(screen.getByText("set by you")).toBeTruthy();
    expect(screen.queryByText(/set by Ellie/)).toBeNull();
  });

  it("needs a name, and doesn't send without one", async () => {
    const { you, dialog, input } = await openEdit();
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText("Add your name. Clients see it."),
    ).toBeTruthy();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(you.updateProfile).not.toHaveBeenCalled();
  });

  it("puts the server's field error on the name", async () => {
    const { dialog, input } = await openEdit(
      fakeYou({
        updateProfile: vi.fn().mockRejectedValue(
          new CoachApiError(422, {
            validation: [{ path: "/fullName", message: "Too long." }],
          }),
        ),
      }),
    );
    fireEvent.change(input, { target: { value: "Ellie" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Too long.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Edit profile" })).toBeTruthy();
  });

  it("keeps the change and says so when offline or it fails", async () => {
    const updateProfile = vi
      .fn()
      .mockRejectedValueOnce(new CoachApiError(0, null, true))
      .mockRejectedValueOnce(new Error("boom"));
    const { dialog, input } = await openEdit(fakeYou({ updateProfile }));
    fireEvent.change(input, { target: { value: "Ellie H" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(/You're offline/)).toBeTruthy();
    expect(input.value).toBe("Ellie H");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(
      await within(dialog).findByText(
        "We couldn't save your profile. Try again.",
      ),
    ).toBeTruthy();
  });

  it("opens from ?edit=profile, and Cancel closes without saving", async () => {
    const you = fakeYou();
    renderYou({ you, route: "/coach/you?edit=profile" });
    const dialog = await screen.findByRole("dialog", { name: "Edit profile" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Edit profile" })).toBeNull();
    expect(you.updateProfile).not.toHaveBeenCalled();
  });
});

// ─── Setup checklist page ────────────────────────────────────────────────────

describe("Setup checklist", () => {
  function renderSetup(you = fakeYou()) {
    renderCoach(
      <YouApiContext.Provider value={you}>
        <SetupChecklistContainer />
      </YouApiContext.Provider>,
      { route: "/coach/you/setup", path: "/coach/you/setup", api: fakeApi() },
    );
    return you;
  }

  it("lists each step, done or to do, with where to do it", async () => {
    renderSetup(
      fakeYou({
        practice: vi
          .fn()
          .mockResolvedValue(
            practice({ setup: setup(["inviteCode", "programme"]) }),
          ),
      }),
    );
    expect(screen.getByText("You · settings")).toBeTruthy();
    expect(await screen.findByText("4 of 6 steps done.")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Setup steps" });
    const links = within(list).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/coach/you?edit=profile",
      "/pricing?for=coaches",
      "/coach/clients/new",
      "/coach/clients/new",
      "/coach/library/programmes/new",
      "/coach/you/notifications",
    ]);
    expect(links[2].textContent).toContain("Make an invite code (to do)");
    expect(links[2].textContent).toContain("Make a code");
    expect(links[4].textContent).toContain("(to do)");
    expect(links[0].textContent).toContain("Add your name (done)");
    expect(links[0].className).toContain("done");
  });

  it("says when everything's done", async () => {
    renderSetup();
    expect(
      await screen.findByText("All 6 steps done. Your practice is ready."),
    ).toBeTruthy();
  });

  it("shows loading, then an error with Try again", async () => {
    let fail = true;
    renderSetup(
      fakeYou({
        practice: vi.fn(() =>
          fail
            ? Promise.reject(new Error("down"))
            : Promise.resolve(practice()),
        ),
      }),
    );
    expect(screen.getByText("Loading your checklist…")).toBeTruthy();
    expect(
      await screen.findByText("We couldn't load your checklist."),
    ).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("All 6 steps done. Your practice is ready."),
    ).toBeTruthy();
  });
});

// ─── Shell and settings placement ────────────────────────────────────────────

describe("You in the rail", () => {
  beforeEach(() => localStorage.clear());

  it("You is live and active on its pages", async () => {
    const b = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    saveSession({
      accessToken: `${b({})}.${b({ exp: 9_999_999_999 })}.s`,
      refreshToken: null,
      expiresAt: 9_999_999_999,
      email: "ellie@example.com",
    });
    renderCoach(<CoachLayout />, {
      route: "/coach/you/notifications",
      path: "/coach/you/notifications",
      api: fakeApi(),
    });
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(
      within(nav)
        .getByRole("link", { name: "You" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(
      within(nav)
        .getByRole("link", { name: /Notifications/ })
        .getAttribute("aria-current"),
    ).toBeNull();
  });

  // PER-199: the rail footer is the avatar and name only (canvas K1a), so the
  // You place's Sign out row is the coach's way to sign out.
  it("the rail footer has no Sign out; You signs the coach out", async () => {
    const b = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    saveSession({
      accessToken: `${b({})}.${b({ exp: 9_999_999_999 })}.s`,
      refreshToken: null,
      expiresAt: 9_999_999_999,
      email: "ellie@example.com",
    });
    const { queryClient } = renderCoach(
      <YouApiContext.Provider value={fakeYou()}>
        <Routes>
          <Route element={<CoachLayout />}>
            <Route path="you" element={<YouContainer />} />
          </Route>
        </Routes>
      </YouApiContext.Provider>,
      { route: "/coach/you", path: "/coach/*", api: fakeApi() },
    );
    const rail = await screen.findByRole("complementary", { name: "Coach" });
    const footer = rail.querySelector(".coach-me")!;
    expect(within(rail).getByText("Ellie Hart")).toBeTruthy();
    expect(footer.textContent).toBe("EHEllie Hart");
    expect(within(rail).queryByRole("button")).toBeNull();
    expect(within(rail).queryByText(/sign out/i)).toBeNull();

    const main = screen.getByRole("main");
    fireEvent.click(
      await within(main).findByRole("button", { name: "Sign out" }),
    );
    await waitFor(() => expect(currentPath()).toBe("/coach/login"));
    expect(loadSession()).toBeNull();
    expect(queryClient.getQueryData(["coach", "profile"])).toBeUndefined();
  });

  it("notification settings have the You · settings eyebrow and no back link", async () => {
    renderCoach(<NotificationSettingsContainer />, {
      route: "/coach/you/notifications",
      path: "/coach/you/notifications",
      api: fakeApi(),
    });
    expect(await screen.findByText("You · settings")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Notifications/ })).toBeNull();
  });
});
