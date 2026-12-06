import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import type { ClientAdherence, SharingAreas } from "../api/types";
import { ClientPage } from "../clients/ClientPage";
import { ClientTabsApiContext, type ClientTabsApi } from "../clients/tabs/api";
import { bandCells } from "../lib/adherence";
import { SHARE_ROWS, areaOff, isNotShared, sharedCount } from "../lib/sharing";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
  setOnline,
} from "./helpers";

/**
 * PER-225 (canvas C3.9a): "Sam shares with you · Set by Sam" in the coach's
 * client settings, read from `sharing` on the Client Detail read (PER-212),
 * and "Not shared" wherever the client page shows an area the client hasn't
 * shared with this coach.
 */

const PATH = "/coach/clients/:clientId/:tab?";
const ALL_ON: SharingAreas = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: true,
  sleep: true,
};
const CANVAS: SharingAreas = { ...ALL_ON, sleep: false };
const NOT_SHARED = (area: string) =>
  apiError(403, { code: "not_shared", area, message: "Not shared" });
const LINE = "Not shared. Only Sam can change this, from their Coach tab.";

function detailWith(sharing?: SharingAreas) {
  return vi.fn().mockResolvedValue({
    goal: null,
    prs: [
      {
        type: "1rm",
        exerciseName: "Back squat",
        value: 140,
        unit: "kg",
        achievedAt: "2026-10-20T09:00:00.000Z",
      },
    ],
    notes: [],
    ...(sharing ? { sharing } : {}),
  });
}

beforeEach(() => setOnline(true));
afterEach(() => cleanup());

describe("lib/sharing", () => {
  it("lists the five board rows in order and counts the shared ones", () => {
    expect(SHARE_ROWS.map((r) => r.label)).toEqual([
      "Workouts and records",
      "Food and calories",
      "Weight and body",
      "Progress photos",
      "Sleep and heart data",
    ]);
    expect(sharedCount(CANVAS)).toBe(4);
    // Habits and steps isn't one of the five rows.
    expect(sharedCount({ ...ALL_ON, habits: false })).toBe(5);
    expect(sharedCount({ ...CANVAS, workouts: false, photos: false })).toBe(2);
  });

  it("an area is off only when the server says so", () => {
    expect(areaOff(CANVAS, "sleep")).toBe(true);
    expect(areaOff(CANVAS, "food")).toBe(false);
    expect(areaOff(undefined, "food")).toBe(false);
    expect(areaOff(null, "food")).toBe(false);
  });

  it("knows the 403 not_shared refusal from other failures", () => {
    expect(isNotShared(NOT_SHARED("workouts"))).toBe(true);
    expect(isNotShared(apiError(403, { code: "not_your_client" }))).toBe(false);
    expect(isNotShared(apiError(500, { code: "not_shared" }))).toBe(false);
    expect(isNotShared(new Error("not_shared"))).toBe(false);
  });
});

describe("Settings · Sam shares with you (C3.9a)", () => {
  const PAGE = `/coach/clients/${CLIENT_ID}/settings`;

  it("shows the five areas, Shared or Not shared, with Set by Sam", async () => {
    const sections = fakeSectionsApi({ clientDetail: detailWith(CANVAS) });
    renderCoach(<ClientPage />, {
      route: PAGE,
      path: PATH,
      api: fakeApi(),
      sections,
    });
    const region = await screen.findByRole("region", {
      name: "Sam shares with you",
    });
    expect(within(region).getByText("Set by Sam")).toBeTruthy();
    const rows = within(region)
      .getAllByRole("term")
      .map((t) => `${t.textContent}: ${t.nextElementSibling?.textContent}`);
    expect(rows).toEqual([
      "Workouts and records: Shared",
      "Food and calories: Shared",
      "Weight and body: Shared",
      "Progress photos: Shared",
      "Sleep and heart data: Not shared",
    ]);
    expect(
      within(region).getByText(
        "Only Sam can change this, from their Coach tab.",
      ),
    ).toBeTruthy();
    // Read only: the coach can't change it.
    expect(within(region).queryByRole("switch")).toBeNull();
    expect(within(region).queryByRole("button")).toBeNull();
    // One Client Detail read for the header, Coaching and this section.
    expect(sections.clientDetail).toHaveBeenCalledTimes(1);
  });

  it("follows each area the client switched off", async () => {
    renderCoach(<ClientPage />, {
      route: PAGE,
      path: PATH,
      api: fakeApi(),
      sections: fakeSectionsApi({
        clientDetail: detailWith({
          ...ALL_ON,
          workouts: false,
          food: false,
          photos: false,
        }),
      }),
    });
    const region = await screen.findByRole("region", {
      name: "Sam shares with you",
    });
    const value = (label: string) =>
      within(region).getByText(label).nextElementSibling?.textContent;
    expect(value("Workouts and records")).toBe("Not shared");
    expect(value("Food and calories")).toBe("Not shared");
    expect(value("Weight and body")).toBe("Shared");
    expect(value("Progress photos")).toBe("Not shared");
    expect(value("Sleep and heart data")).toBe("Shared");
  });

  it("draws nothing for an older server without sharing, or a failed read", async () => {
    renderCoach(<ClientPage />, {
      route: PAGE,
      path: PATH,
      api: fakeApi(),
      sections: fakeSectionsApi({ clientDetail: detailWith(undefined) }),
    });
    await screen.findByText("Features for Sam");
    expect(
      screen.queryByRole("region", { name: "Sam shares with you" }),
    ).toBeNull();
    cleanup();

    renderCoach(<ClientPage />, {
      route: PAGE,
      path: PATH,
      api: fakeApi(),
      sections: fakeSectionsApi({
        clientDetail: vi.fn().mockRejectedValue(apiError(500, null)),
      }),
    });
    await screen.findByText("Features for Sam");
    expect(
      screen.queryByRole("region", { name: "Sam shares with you" }),
    ).toBeNull();
  });
});

describe("Not shared on the client page (PER-212 folded into PER-225)", () => {
  it("Overview: training, body, calories and habits each say Not shared", async () => {
    const report: ClientAdherence = {
      asOf: "2026-10-28T12:00:00.000Z",
      sharing: { ...ALL_ON, workouts: false, body: false, food: false },
    };
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi({
        clientAdherence: vi.fn().mockResolvedValue(report),
      }),
      sections: fakeSectionsApi({
        clientDetail: detailWith({
          ...ALL_ON,
          workouts: false,
          body: false,
          food: false,
          habits: false,
        }),
        trainingWeek: vi.fn().mockRejectedValue(NOT_SHARED("workouts")),
        bodyTrend: vi.fn().mockRejectedValue(NOT_SHARED("body")),
        habitsWeek: vi.fn().mockRejectedValue(NOT_SHARED("habits")),
      }),
    });
    const lines = await screen.findAllByText(LINE);
    // Last 7 days, Body, Nutrition (calories) and Habits.
    expect(lines.length).toBe(4);
    expect(screen.queryByText(/We couldn't load/)).toBeNull();
    // The band says it too, instead of dropping the cells.
    const band = screen.getByRole("list", { name: "This week by area" });
    expect(
      within(band)
        .getAllByText("Not shared")
        .map((p) => p.closest("[data-cell]")?.getAttribute("data-cell")),
    ).toEqual(["training", "calories"]);
  });

  it("Training: the week and records say Not shared when Workouts is off", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/training`,
      path: PATH,
      api: fakeApi(),
      sections: fakeSectionsApi({
        clientDetail: detailWith({ ...ALL_ON, workouts: false }),
        trainingWeek: vi.fn().mockRejectedValue(NOT_SHARED("workouts")),
      }),
    });
    expect((await screen.findAllByText(LINE)).length).toBe(2);
    expect(screen.queryByText("Back squat")).toBeNull();
  });

  it("Training: records still show when Workouts is shared", async () => {
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/training`,
      path: PATH,
      api: fakeApi(),
      sections: fakeSectionsApi({ clientDetail: detailWith(ALL_ON) }),
    });
    expect(await screen.findByText(/Back squat/)).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it("Body tab: the weight and the measurements say Not shared", async () => {
    const tabs = {
      measurements: vi.fn().mockRejectedValue(NOT_SHARED("body")),
      logMeasurement: vi.fn(),
      bodyTrend: vi.fn().mockRejectedValue(NOT_SHARED("body")),
      habitsMonth: vi.fn(),
      setHabit: vi.fn(),
      notesTimeline: vi.fn(),
      addNote: vi.fn(),
      sendBrief: vi.fn(),
    };
    renderCoach(
      <ClientTabsApiContext.Provider value={tabs as unknown as ClientTabsApi}>
        <ClientPage />
      </ClientTabsApiContext.Provider>,
      {
        route: `/coach/clients/${CLIENT_ID}/body`,
        path: PATH,
        api: fakeApi(),
        sections: fakeSectionsApi({
          clientDetail: detailWith({ ...ALL_ON, body: false }),
        }),
      },
    );
    expect((await screen.findAllByText(LINE)).length).toBe(2);
    expect(screen.queryByText(/We couldn't load/)).toBeNull();
  });

  it("Habits tab: a not_shared refusal says Not shared, not switched off", async () => {
    const tabs = {
      measurements: vi.fn(),
      logMeasurement: vi.fn(),
      bodyTrend: vi.fn(),
      habitsMonth: vi.fn().mockRejectedValue(NOT_SHARED("habits")),
      setHabit: vi.fn(),
      notesTimeline: vi.fn(),
      addNote: vi.fn(),
      sendBrief: vi.fn(),
    };
    renderCoach(
      <ClientTabsApiContext.Provider value={tabs as unknown as ClientTabsApi}>
        <ClientPage />
      </ClientTabsApiContext.Provider>,
      {
        route: `/coach/clients/${CLIENT_ID}/habits`,
        path: PATH,
        api: fakeApi(),
      },
    );
    expect(await screen.findByText(LINE)).toBeTruthy();
    expect(screen.queryByText(/switched off/)).toBeNull();
  });
});

describe("This week band cells (PER-225)", () => {
  const NOW = new Date(2026, 10, 30, 10, 0).getTime();

  it("an unshared area's cell reads Not shared; a shared, untracked one is left out", () => {
    const cells = bandCells(
      {
        asOf: "2026-11-30T10:00:00.000Z",
        sharing: { ...ALL_ON, workouts: false },
      },
      NOW,
    );
    expect(cells).toEqual([
      {
        key: "training",
        area: "Training",
        value: "–",
        status: { text: "Not shared", tone: "idle" },
        sub: "Set on their Coach tab",
      },
    ]);
    expect(
      bandCells(
        {
          asOf: "2026-11-30T10:00:00.000Z",
          sharing: { ...ALL_ON, food: false },
        },
        NOW,
      ).map((c) => c.key),
    ).toEqual(["calories"]);
    // An older server: no sharing, nothing tracked.
    expect(bandCells({ asOf: "2026-11-30T10:00:00.000Z" }, NOW)).toEqual([]);
  });
});
