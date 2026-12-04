import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { TodayContainer } from "../notifications/TodayContainer";
import { weekRows } from "../notifications/lib";
import type { ThisWeek } from "../notifications/types";
import { fakeApi, renderCoach } from "./helpers";
import {
  NOW,
  fakeNotificationsApi,
  todayPayload,
} from "./notificationsFixtures";

/**
 * PER-223 (canvas K1a): the This week panel under Schedule today. Clients on
 * track is per area, never one blended number (Brad, 3 Dec).
 */

const week = (over: Partial<ThisWeek> = {}): ThisWeek => ({
  checkIns: { reviewed: 9, total: 12 },
  sessionsLogged: 41,
  onTrack: {
    training: { onTrack: 11, clients: 14 },
    calories: { onTrack: 8, clients: 12 },
  },
  programmesEnding: 1,
  ...over,
});

function renderToday(thisWeek: ThisWeek | undefined) {
  return renderCoach(<TodayContainer now={() => NOW} />, {
    route: "/coach/today",
    path: "/coach/today",
    api: fakeApi(),
    notifications: fakeNotificationsApi({
      today: vi.fn().mockResolvedValue(todayPayload({ thisWeek })),
    }),
  });
}

/** [label, figure, class] for each row of the panel. */
function panelRows() {
  const panel = screen.getByRole("region", { name: "This week" });
  return [...panel.querySelectorAll(".nt-wrow")].map((row) => {
    const dd = row.querySelector("dd")!;
    return [row.querySelector("dt")!.textContent, dd.textContent, dd.className];
  });
}

describe("weekRows", () => {
  it("gives the canvas rows in order, with one on-track row per area", () => {
    expect(weekRows(week())).toEqual([
      {
        key: "checkIns",
        label: "Check-ins reviewed",
        value: "9 of 12",
        tone: null,
      },
      {
        key: "sessions",
        label: "Sessions clients logged",
        value: "41",
        tone: null,
      },
      {
        key: "onTrack-training",
        label: "Clients on track · Training",
        value: "11 of 14",
        tone: "ok",
      },
      {
        key: "onTrack-calories",
        label: "Clients on track · Calories",
        value: "8 of 12",
        tone: "ok",
      },
      { key: "programmes", label: "Programmes ending", value: "1", tone: null },
    ]);
  });

  it("shows only the tracked area", () => {
    const rows = weekRows(
      week({ onTrack: { calories: { onTrack: 2, clients: 3 } } }),
    );
    expect(rows.map((r) => r.label)).toEqual([
      "Check-ins reviewed",
      "Sessions clients logged",
      "Clients on track · Calories",
      "Programmes ending",
    ]);
  });

  it("gives each coach-set habit its own row, in a fixed order, never blended", () => {
    const rows = weekRows(
      week({
        onTrack: {
          sleep: { onTrack: 1, clients: 2 },
          water: { onTrack: 0, clients: 1 },
          steps: { onTrack: 3, clients: 4 },
          gym: { onTrack: 2, clients: 2 },
          calories: { onTrack: 5, clients: 6 },
          training: { onTrack: 7, clients: 9 },
        },
      }),
    );
    expect(
      rows
        .filter((r) => r.key.startsWith("onTrack"))
        .map((r) => [r.label, r.value, r.tone]),
    ).toEqual([
      ["Clients on track · Training", "7 of 9", "ok"],
      ["Clients on track · Calories", "5 of 6", "ok"],
      ["Clients on track · Gym habit", "2 of 2", "ok"],
      ["Clients on track · Steps habit", "3 of 4", "ok"],
      ["Clients on track · Water habit", "0 of 1", "ok"],
      ["Clients on track · Sleep habit", "1 of 2", "ok"],
    ]);
  });

  it("shows a habit row alone, with no Not tracked row", () => {
    const rows = weekRows(
      week({ onTrack: { steps: { onTrack: 1, clients: 1 } } }),
    );
    expect(rows.map((r) => r.label)).toEqual([
      "Check-ins reviewed",
      "Sessions clients logged",
      "Clients on track · Steps habit",
      "Programmes ending",
    ]);
  });

  it("says Not tracked when no client tracks either area", () => {
    const rows = weekRows(
      week({
        checkIns: { reviewed: 0, total: 0 },
        sessionsLogged: 0,
        onTrack: {},
        programmesEnding: 0,
      }),
    );
    expect(rows).toEqual([
      {
        key: "checkIns",
        label: "Check-ins reviewed",
        value: "0 of 0",
        tone: null,
      },
      {
        key: "sessions",
        label: "Sessions clients logged",
        value: "0",
        tone: null,
      },
      {
        key: "onTrack",
        label: "Clients on track",
        value: "Not tracked",
        tone: "idle",
      },
      { key: "programmes", label: "Programmes ending", value: "0", tone: null },
    ]);
  });
});

describe("Today's This week panel (K1a)", () => {
  it("sits under Schedule today, in the same column", async () => {
    renderToday(week());
    const panel = await screen.findByRole("region", { name: "This week" });
    const schedule = screen.getByRole("region", { name: "Schedule today" });
    expect(panel.parentElement).toBe(schedule.parentElement);
    expect(panel.parentElement!.className).toBe("nt-side");
    expect(
      schedule.compareDocumentPosition(panel) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(panel).getByRole("heading", { name: "This week" }),
    ).toBeTruthy();
  });

  it("shows the four facts with mono figures, clients on track per area and green", async () => {
    renderToday(week());
    await screen.findByRole("region", { name: "This week" });
    expect(panelRows()).toEqual([
      ["Check-ins reviewed", "9 of 12", "mono"],
      ["Sessions clients logged", "41", "mono"],
      ["Clients on track · Training", "11 of 14", "mono ok"],
      ["Clients on track · Calories", "8 of 12", "mono ok"],
      ["Programmes ending", "1", "mono"],
    ]);
    // Never one blended number.
    const panel = screen.getByRole("region", { name: "This week" });
    expect(within(panel).queryByText(/adherence/i)).toBeNull();
    expect(within(panel).queryByText(/%/)).toBeNull();
  });

  it("says Not tracked, muted, when no area is tracked", async () => {
    renderToday(week({ onTrack: {} }));
    await screen.findByRole("region", { name: "This week" });
    expect(panelRows()[2]).toEqual([
      "Clients on track",
      "Not tracked",
      "mono idle",
    ]);
  });

  it("is left out when the server sends no counts (an older server)", async () => {
    renderToday(undefined);
    expect(
      await screen.findByRole("region", { name: "Schedule today" }),
    ).toBeTruthy();
    expect(screen.queryByRole("region", { name: "This week" })).toBeNull();
  });
});
