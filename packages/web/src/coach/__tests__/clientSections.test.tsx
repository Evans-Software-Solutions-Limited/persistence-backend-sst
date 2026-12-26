import { MemoryRouter } from "react-router";
import { finishedWorkoutLink } from "../clients/workout/openClientWorkout";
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
import { LastSevenDaysSection } from "../clients/sections/TrainingSections";
import { assignment, detail, fakeLibraryApi, summary } from "./libraryFixtures";
import type { ClientPhotos } from "../photos/types";
import type {
  ClientDetailSlice,
  CoachChanges,
  HabitsWeek,
  TrainingWeek,
} from "../clients/sections/types";
import {
  bodyView,
  changeText,
  dayLabel,
  dayMonth,
  habitTarget,
  hours,
  minutes,
  monthOf,
  recordValue,
  signed,
  changeWhen,
  volume,
  weekdayLetter,
} from "../clients/sections/lib";
import {
  CLIENT_ID,
  apiError,
  fakeApi,
  fakePhotosApi,
  fakeSectionsApi,
  renderCoach,
  setOnline,
  settings,
} from "./helpers";

/**
 * PER-159: the C3 Overview and C3.1 Training sections on the web, through
 * the client page: data, empty, switch off, refused, offline and failed.
 */

const PATH = "/coach/clients/:clientId/:tab?";

afterEach(() => {
  cleanup();
  setOnline(true);
});

const WEEK: TrainingWeek = {
  timezone: "Europe/London",
  from: "2026-10-20",
  to: "2026-10-26",
  days: [
    {
      date: "2026-10-20",
      sessions: [{ id: "s1", name: "Upper A" }],
      record: null,
    },
    {
      date: "2026-10-21",
      sessions: [{ id: "s2", name: "Lower A" }],
      record: { exerciseName: "Squat", recordType: "3rm", value: 142.5 },
    },
    { date: "2026-10-22", sessions: [], record: null },
    { date: "2026-10-23", sessions: [], record: null },
    { date: "2026-10-24", sessions: [], record: null },
    { date: "2026-10-25", sessions: [], record: null },
    { date: "2026-10-26", sessions: [], record: null },
  ],
  sessions: [
    {
      id: "s2",
      name: "Lower A",
      date: "2026-10-21",
      startedAt: "2026-10-21T07:00:00.000Z",
      durationSeconds: 3660,
      volumeKg: 5300,
      sets: 23,
      record: true,
    },
    {
      id: "s1",
      name: "Upper A",
      date: "2026-10-20",
      startedAt: "2026-10-20T07:00:00.000Z",
      durationSeconds: 3240,
      volumeKg: 3800,
      sets: 1,
      record: false,
    },
  ],
  totals: { workouts: 2, durationSeconds: 6900, volumeKg: 9100, sets: 24 },
  prs: 1,
  sessionsTarget: 4,
  asOf: "2026-10-26T12:00:00.000Z",
};

const DETAIL: ClientDetailSlice = {
  goal: {
    id: "g1",
    title: "Lean bulk",
    targetDate: "2027-01-31",
    weight: { startKg: 80.2, nowKg: 82.4, targetKg: 84 },
  },
  prs: [
    {
      type: "1rm",
      exerciseName: "Squat",
      value: 142.5,
      unit: "kg",
      achievedAt: "2026-10-21T07:40:00.000Z",
    },
    {
      type: "10rm",
      exerciseName: "Hip thrust",
      value: 160,
      unit: "kg",
      achievedAt: null,
    },
  ],
  notes: [
    {
      id: "n1",
      noteType: "progress",
      title: "Knee",
      content: "Left knee: no deep lunges.",
      createdAt: "2026-10-14T10:00:00.000Z",
    },
    {
      id: "n2",
      noteType: "progress",
      title: "Times",
      content: "Prefers early sessions.",
      createdAt: "2026-10-01T10:00:00.000Z",
    },
    {
      id: "n3",
      noteType: "progress",
      title: "Old",
      content: "An older note.",
      createdAt: "2026-09-01T10:00:00.000Z",
    },
  ],
};

const HABITS: HabitsWeek = {
  from: "2026-10-20",
  to: "2026-10-26",
  habits: [
    {
      goalId: "h1",
      category: "steps",
      label: "Steps",
      targetValue: 8000,
      unit: "steps",
      daysDone: 6,
      days: [true, true, true, true, true, true, false],
    },
    {
      goalId: "h2",
      category: "custom",
      label: "Creatine",
      targetValue: 1,
      unit: "x",
      daysDone: 7,
      days: [true, true, true, true, true, true, true],
    },
  ],
  asOf: "x",
};

const CHANGES: CoachChanges = {
  changes: [
    {
      kind: "programme_added",
      at: "2026-10-27T09:00:00.000Z",
      name: "Mobility",
      fromName: null,
    },
    {
      kind: "workout_swapped",
      at: "2026-10-13T09:00:00.000Z",
      name: "Split squats",
      fromName: "Lunges",
    },
  ],
  asOf: "x",
};

function photoSet(): ClientPhotos {
  const photo = (pose: "front" | "side" | "back") => ({
    id: `p-${pose}`,
    pose,
    bytes: 1,
    width: 10,
    height: 10,
    url: `https://cdn.test/${pose}`,
    expiresAt: "2026-10-26T12:05:00.000Z",
  });
  return {
    sets: [
      {
        id: "set-1",
        takenOn: "2026-10-26",
        source: "camera",
        status: "ready",
        createdAt: "2026-10-26T08:00:00.000Z",
        updatedAt: "2026-10-26T08:00:00.000Z",
        photos: [photo("front"), photo("side"), photo("back")],
        weight: null,
        bodyFat: null,
      },
    ],
    asOf: "2026-10-26T12:00:00.000Z",
  };
}

/** A section once the client page has loaded. */
const section = (container: HTMLElement, id: string) => {
  const el = container.querySelector<HTMLElement>(`[data-slot="${id}"]`);
  if (!el) throw new Error(`no ${id} section yet`);
  return el;
};

/** Waits for the page, then the section. */
const findSection = (container: HTMLElement, id: string) =>
  waitFor(() => section(container, id));

function openOverview(
  opts: {
    sections?: ReturnType<typeof fakeSectionsApi>;
    photos?: ReturnType<typeof fakePhotosApi>;
    api?: ReturnType<typeof fakeApi>;
  } = {},
) {
  return renderCoach(<ClientPage />, {
    route: `/coach/clients/${CLIENT_ID}/overview`,
    path: PATH,
    api: opts.api ?? fakeApi(),
    sections: opts.sections,
    photos: opts.photos,
  });
}

function openTraining(sections = fakeSectionsApi()) {
  return renderCoach(<ClientPage />, {
    route: `/coach/clients/${CLIENT_ID}/training`,
    path: PATH,
    api: fakeApi(),
    sections,
  });
}

describe("Overview sections (C3)", () => {
  it("PER-225: a revoked area stops showing what was kept (round 2)", async () => {
    const refused = (area: string) =>
      apiError(403, { code: "not_shared", area, message: "Not shared" });
    const sections = fakeSectionsApi({
      trainingWeek: vi
        .fn()
        .mockResolvedValueOnce(WEEK)
        .mockRejectedValue(refused("workouts")),
      clientDetail: vi.fn().mockResolvedValue(DETAIL),
      bodyTrend: vi
        .fn()
        .mockResolvedValueOnce([
          { date: "2026-10-25", weightKg: 82.4, bodyFat: 14.5 },
        ])
        .mockRejectedValue(refused("body")),
      habitsWeek: vi
        .fn()
        .mockResolvedValueOnce(HABITS)
        .mockRejectedValue(refused("habits")),
    });
    const { container, queryClient } = openOverview({ sections });
    await waitFor(() =>
      expect(
        within(section(container, "last-7-days")).getByText(
          "Wed: Lower A, a record",
        ),
      ).toBeTruthy(),
    );
    await waitFor(() =>
      expect(within(section(container, "body")).getByText("82.4")).toBeTruthy(),
    );
    await waitFor(() =>
      expect(
        within(section(container, "habits")).getByText("Steps 8,000"),
      ).toBeTruthy(),
    );

    // Sam switches Workouts, Weight and Habits off; the next reads refuse.
    await queryClient.refetchQueries();
    const LINE = "Not shared. Only Sam can change this, from Train › Plan.";
    await waitFor(() =>
      expect(
        within(section(container, "last-7-days")).getByText(LINE),
      ).toBeTruthy(),
    );
    expect(
      within(section(container, "last-7-days")).queryByText(
        "Wed: Lower A, a record",
      ),
    ).toBeNull();
    expect(within(section(container, "body")).getByText(LINE)).toBeTruthy();
    expect(within(section(container, "body")).queryByText("82.4")).toBeNull();
    expect(within(section(container, "habits")).getByText(LINE)).toBeTruthy();
    expect(
      within(section(container, "habits")).queryByText("Steps 8,000"),
    ).toBeNull();
  });

  it("fills Training, Body, Habits, notes, check-in and photos", async () => {
    // jsdom has no object URLs; the tiles only need to render.
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("no images in tests"));
    const sections = fakeSectionsApi({
      trainingWeek: vi.fn().mockResolvedValue(WEEK),
      clientDetail: vi.fn().mockResolvedValue(DETAIL),
      bodyTrend: vi.fn().mockResolvedValue([
        { date: "2026-10-10", weightKg: 81.5, bodyFat: 15 },
        { date: "2026-10-20", weightKg: 82, bodyFat: null },
        { date: "2026-10-25", weightKg: 82.4, bodyFat: 14.5 },
      ]),
      habitsWeek: vi.fn().mockResolvedValue(HABITS),
    });
    const photos = fakePhotosApi({
      clientPhotos: vi.fn().mockResolvedValue(photoSet()),
    });
    const { container } = openOverview({ sections, photos });

    // PER-203 (K2a): "2/4 sessions · 9.1 t", then the days as circles.
    const training = await waitFor(() => {
      const s = section(container, "last-7-days");
      expect(within(s).getByText("Wed: Lower A, a record")).toBeTruthy();
      return s;
    });
    expect(within(training).getByLabelText("2 of 4 sessions")).toBeTruthy();
    expect(within(training).getByLabelText("9.1 tonnes lifted")).toBeTruthy();
    const days = within(
      within(training).getByRole("list", { name: "Last 7 days" }),
    ).getAllByRole("listitem");
    expect(days.map((d) => d.dataset.state)).toEqual([
      "trained",
      "record",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
    ]);
    expect(days.map((d) => d.textContent!.charAt(0)).join("")).toBe("TWTFSSM");
    expect(within(training).getByText("Tue: Upper A")).toBeTruthy();
    expect(within(training).getAllByText(/: rest$/)).toHaveLength(5);
    // PER-142's small map sits inside the card.
    expect(training.querySelector('[data-slot="muscles"]')).not.toBeNull();

    const body = await waitFor(() => {
      const s = section(container, "body");
      expect(within(s).getByText("82.4")).toBeTruthy();
      return s;
    });
    // +0.4 a week reaches 84 kg well before January: on pace, in green.
    const pill = within(body).getByText("+0.4 · on pace");
    expect(pill.className).toBe("pl ok");
    expect(
      within(body).getByRole("img", {
        name: "Weight from 81.5 kg on 10 Oct to 82.4 kg on 25 Oct, target 84 kg",
      }),
    ).toBeTruthy();
    expect(within(body).getByText("Target 84")).toBeTruthy();
    expect(within(body).getByText("14.5 %")).toBeTruthy();
    expect(within(body).getByText("84 kg by Jan")).toBeTruthy();
    // PER-218: the Body card links to the Body tab.
    expect(
      within(body).getByRole("link", { name: "Body" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/body`);

    const habits = await waitFor(() => {
      const s = section(container, "habits");
      expect(within(s).getByText("Steps 8,000")).toBeTruthy();
      return s;
    });
    // K2a colours: 6 or more of 7 green.
    expect(within(habits).getByLabelText("6 of 7 days").dataset.tone).toBe(
      "good",
    );
    expect(within(habits).getByText("7 / 7").dataset.tone).toBe("good");

    const notes = section(container, "notes");
    expect(within(notes).getByText("Left knee: no deep lunges.")).toBeTruthy();
    expect(within(notes).queryByText("An older note.")).toBeNull();

    const checkIn = await waitFor(() => {
      const s = section(container, "check-in");
      expect(within(s).getByText("Energy this week")).toBeTruthy();
      return s;
    });
    expect(within(checkIn).getByText("New")).toBeTruthy();
    expect(within(checkIn).getByText(/Work deadline/)).toBeTruthy();
    expect(within(checkIn).getByText("up from before")).toBeTruthy();
    // K2a: a drop (sleep 7 → 6.5 h) reads amber; a rise stays plain.
    expect(
      within(checkIn).getByText("down from before").closest("[data-tone]")!
        .textContent,
    ).toMatch(/^6\.5/);
    expect(
      within(checkIn).getByText("up from before").closest("[data-tone]"),
    ).toBeNull();
    expect(
      within(checkIn)
        .getByRole("link", { name: "Review check-in" })
        .getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/check-ins`);

    const photosSection = await waitFor(() => {
      const s = section(container, "photos");
      expect(
        within(s).getByRole("heading", { name: "Progress photos · 26 Oct" }),
      ).toBeTruthy();
      return s;
    });
    expect(
      within(photosSection).getByRole("img", { name: "Front" }),
    ).toBeTruthy();
    expect(
      within(photosSection).getByRole("link", { name: "Compare" }),
    ).toBeTruthy();
    fetchSpy.mockRestore();
  });

  it("says when each section has nothing yet", async () => {
    const { container } = openOverview({
      api: fakeApi({
        responses: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
      }),
    });
    expect(
      await within(await findSection(container, "last-7-days")).findByText(
        "No workouts from Sam in the last 7 days.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "body")).findByText(
        "No weigh-ins from Sam yet.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "habits")).findByText(
        "Sam has no habits set.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "notes")).findByText(
        "No notes on Sam yet.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "check-in")).findByText(
        "No check-ins from Sam yet.",
      ),
    ).toBeTruthy();
    const photos = await findSection(container, "photos");
    expect(
      await within(photos).findByText("No progress photos from Sam yet."),
    ).toBeTruthy();
  });

  it("names a weekly target even with no workouts", async () => {
    const sections = fakeSectionsApi({
      trainingWeek: vi.fn().mockResolvedValue({
        ...WEEK,
        days: [],
        sessions: [],
        totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
      }),
    });
    const { container } = openOverview({ sections });
    expect(
      await within(await findSection(container, "last-7-days")).findByText(
        "No workouts from Sam in the last 7 days (target 4 a week).",
      ),
    ).toBeTruthy();
  });

  it("respects the C3.9 switches: no read, and a link to Settings", async () => {
    const sections = fakeSectionsApi();
    const photos = fakePhotosApi();
    const api = fakeApi({
      settings: vi.fn().mockResolvedValue(
        settings({
          features: {
            ...settings().features,
            checkIns: false,
            photos: false,
            habits: false,
          },
        }),
      ),
    });
    const { container } = openOverview({ sections, photos, api });
    expect(
      await within(await findSection(container, "habits")).findByText(
        "Habits are switched off for Sam.",
      ),
    ).toBeTruthy();
    expect(
      within(section(container, "check-in")).getByText(
        "Check-ins are switched off for Sam.",
      ),
    ).toBeTruthy();
    expect(
      within(section(container, "photos")).getByText(
        "Progress photos are switched off for Sam.",
      ),
    ).toBeTruthy();
    expect(
      within(section(container, "habits"))
        .getByRole("link", { name: "Settings" })
        .getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/settings`);
    // Training and Body have no switch.
    expect(
      await within(await findSection(container, "body")).findByText(
        "No weigh-ins from Sam yet.",
      ),
    ).toBeTruthy();
    // A switch read before the query started means no request at all.
    await waitFor(() => expect(sections.trainingWeek).toHaveBeenCalled());
  });

  it("shows the server's refusals: habits off, photos off or not shared", async () => {
    const sections = fakeSectionsApi({
      habitsWeek: vi
        .fn()
        .mockRejectedValue(apiError(403, { code: "habits_off" })),
    });
    const photos = fakePhotosApi({
      clientPhotos: vi
        .fn()
        .mockRejectedValue(
          apiError(403, { code: "photo_sharing_not_granted" }),
        ),
    });
    const { container } = openOverview({ sections, photos });
    expect(
      await within(await findSection(container, "habits")).findByText(
        "Habits are switched off for Sam.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "photos")).findByText(
        "Sam hasn't shared progress photos with you.",
      ),
    ).toBeTruthy();
    // A refusal is never retried.
    expect(sections.habitsWeek).toHaveBeenCalledTimes(1);
    cleanup();

    const photosOff = fakePhotosApi({
      clientPhotos: vi
        .fn()
        .mockRejectedValue(apiError(403, { code: "photos_off" })),
    });
    const second = openOverview({ photos: photosOff });
    expect(
      await within(await findSection(second.container, "photos")).findByText(
        "Progress photos are switched off for Sam.",
      ),
    ).toBeTruthy();
    cleanup();

    const ended = fakePhotosApi({
      clientPhotos: vi
        .fn()
        .mockRejectedValue(apiError(403, { code: "not_your_client" })),
    });
    const third = openOverview({ photos: ended });
    expect(
      await within(await findSection(third.container, "photos")).findByText(
        "Coaching with Sam has ended.",
      ),
    ).toBeTruthy();
  });

  it("offline: each section says it loads when back online, and retries", async () => {
    setOnline(false);
    const offline = apiError(0, null, true);
    const sections = fakeSectionsApi({
      trainingWeek: vi
        .fn()
        .mockRejectedValueOnce(offline)
        .mockResolvedValue(WEEK),
      clientDetail: vi.fn().mockRejectedValue(offline),
    });
    const { container } = openOverview({ sections });
    const training = await findSection(container, "last-7-days");
    expect(
      await within(training).findByText(
        "You're offline. Sam's training will show when you're back online.",
        {},
        { timeout: 8000 },
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "notes")).findByText(
        "You're offline. Sam's notes will show when you're back online.",
        {},
        { timeout: 8000 },
      ),
    ).toBeTruthy();
    expect(
      within(section(container, "body")).getByText(
        "You're offline. Sam's body data will show when you're back online.",
      ),
    ).toBeTruthy();
    setOnline(true);
    fireEvent.click(within(training).getByRole("button", { name: "Retry" }));
    expect(
      await within(training).findByText("Wed: Lower A, a record"),
    ).toBeTruthy();
  }, 20_000);

  it("a failed read says so (online)", async () => {
    const sections = fakeSectionsApi({
      bodyTrend: vi.fn().mockRejectedValue(apiError(500, { message: "x" })),
    });
    const { container } = openOverview({ sections });
    expect(
      await within(await findSection(container, "body")).findByText(
        "We couldn't load Sam's body data.",
        {},
        { timeout: 8000 },
      ),
    ).toBeTruthy();
  }, 20_000);
});

describe("Training sections (C3.1)", () => {
  it("fills Last 7 days, Records and Coach changes", async () => {
    const { container } = openTraining(
      fakeSectionsApi({
        trainingWeek: vi.fn().mockResolvedValue(WEEK),
        clientDetail: vi.fn().mockResolvedValue(DETAIL),
        coachChanges: vi.fn().mockResolvedValue(CHANGES),
      }),
    );
    const week = await waitFor(() => {
      const s = section(container, "last-7-days");
      expect(within(s).getByText("Wed 21")).toBeTruthy();
      return s;
    });
    // K3a: headline numbers, then the M–S circles, then plain rows.
    expect(within(week).getByLabelText("2 of 4 sessions")).toBeTruthy();
    expect(within(week).getByLabelText("9.1 tonnes lifted")).toBeTruthy();
    expect(within(week).getByLabelText("1:55 hours")).toBeTruthy();
    const days = within(week).getByRole("list", { name: "Last 7 days" });
    expect(
      within(days)
        .getAllByRole("listitem")
        .map((d) => d.getAttribute("data-state")),
    ).toEqual(["trained", "record", "rest", "rest", "rest", "rest", "rest"]);
    const rows = within(
      within(week).getByRole("list", { name: "Workouts" }),
    ).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Wed 21Lower A61 min · 5.3 tPR",
      "Tue 20Upper A54 min · 3.8 t",
    ]);
    // No boxed tiles or "Record"/"Done" pills any more.
    expect(within(week).queryByText("Record")).toBeNull();
    expect(within(week).queryByText("Done")).toBeNull();
    expect(within(week).queryByText("Rest")).toBeNull();

    const records = await waitFor(() => {
      const s = section(container, "records");
      expect(within(s).getByText("142.5 kg")).toBeTruthy();
      return s;
    });
    expect(within(records).getByText("160 kg × 10")).toBeTruthy();
    expect(within(records).getByText("21 Oct")).toBeTruthy();

    // No programme on the roster: each change keeps its day.
    const changes = await waitFor(() => {
      const s = section(container, "coach-changes");
      expect(
        within(s).getByText("27 Oct · Mobility programme added"),
      ).toBeTruthy();
      return s;
    });
    expect(
      within(changes).getByText("13 Oct · Lunges → Split squats"),
    ).toBeTruthy();
    // Two changes: no "All".
    expect(within(changes).queryByRole("button", { name: "All" })).toBeNull();
  });

  it("Last 7 days with no weekly target and under a tonne", () => {
    render(
      <LastSevenDaysSection
        clientFirst="Sam"
        state={{
          kind: "ready",
          data: {
            ...WEEK,
            sessionsTarget: null,
            totals: { ...WEEK.totals, volumeKg: 850 },
          },
        }}
        linkFor={(w) =>
          finishedWorkoutLink({ clientId: CLIENT_ID, sessionId: w.id })
        }
      />,
      { wrapper: MemoryRouter },
    );
    expect(screen.getByLabelText("2 sessions")).toBeTruthy();
    expect(screen.getByLabelText("850 kg lifted")).toBeTruthy();
  });

  const DAY = 24 * 60 * 60 * 1000;
  const ago = (days: number) => new Date(Date.now() - days * DAY);
  /** A library whose one programme started 20 local days ago. */
  const startedLibrary = (scheduleMode: "dated" | "sequence") => {
    const s = ago(20);
    const start = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}-${String(s.getDate()).padStart(2, "0")}`;
    return fakeLibraryApi({
      programmes: vi.fn().mockResolvedValue([summary()]),
      programme: vi.fn().mockResolvedValue(
        detail({
          assignments: [assignment({ startDate: start, scheduleMode })],
        }),
      ),
    });
  };

  it("a sequence programme: coach changes keep their day, matching the block's progress week", async () => {
    const at = ago(1).toISOString();
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/training`,
      path: PATH,
      api: fakeApi(),
      library: startedLibrary("sequence"),
      sections: fakeSectionsApi({
        coachChanges: vi.fn().mockResolvedValue({
          changes: [
            { kind: "workout_added", at, name: "Core", fromName: null },
          ],
          asOf: "x",
        }),
      }),
    });
    // The block is loaded (its progress week shows), and the change reads
    // its day, not a calendar week.
    expect(
      await within(container).findByText(
        "Week 6 of 12 · 4 a week · workout 22 of 48",
      ),
    ).toBeTruthy();
    const changes = section(container, "coach-changes");
    expect(
      await within(changes).findByText(`${dayMonth(at)} · Core added`),
    ).toBeTruthy();
    expect(changes.textContent).not.toMatch(/Wk \d/);
  });

  it("coach changes read 'Wk N · …' for a dated programme, three at a time with All (K3a)", async () => {
    const library = startedLibrary("dated");
    const many: CoachChanges = {
      changes: [
        {
          kind: "programme_added",
          at: ago(1).toISOString(),
          name: "Mobility",
          fromName: null,
        },
        {
          kind: "workout_added",
          at: ago(8).toISOString(),
          name: "Core",
          fromName: null,
        },
        {
          kind: "workout_swapped",
          at: ago(15).toISOString(),
          name: "Split squats",
          fromName: "Lunges",
        },
        {
          kind: "workout_removed",
          at: ago(22).toISOString(),
          name: "Dips",
          fromName: null,
        },
      ],
      asOf: "x",
    };
    const { container } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/training`,
      path: PATH,
      api: fakeApi(),
      library,
      sections: fakeSectionsApi({
        coachChanges: vi.fn().mockResolvedValue(many),
      }),
    });
    const changes = await waitFor(() => {
      const s = section(container, "coach-changes");
      expect(
        within(s).getByText("Wk 3 · Mobility programme added"),
      ).toBeTruthy();
      return s;
    });
    const lines = () =>
      within(changes)
        .getAllByRole("listitem")
        .map((li) => li.textContent);
    expect(lines()).toEqual([
      "Wk 3 · Mobility programme added",
      "Wk 2 · Core added",
      "Wk 1 · Lunges → Split squats",
    ]);
    const all = within(changes).getByRole("button", { name: "All" });
    expect(all.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(all);
    expect(lines()).toHaveLength(4);
    // Before the programme started: the change keeps its day.
    expect(lines()[3]).toBe(
      `${dayMonth(ago(22).toISOString())} · Dips removed`,
    );
    // The programme detail is read once (the Programmes slot fetches; Coach
    // changes only reads the cache).
    expect(library.programme).toHaveBeenCalledTimes(1);
    fireEvent.click(within(changes).getByRole("button", { name: "Fewer" }));
    expect(lines()).toHaveLength(3);
  });

  it("empty states", async () => {
    const { container } = openTraining();
    expect(
      await within(await findSection(container, "last-7-days")).findByText(
        "No workouts from Sam in the last 7 days.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "records")).findByText(
        "No records from Sam yet.",
      ),
    ).toBeTruthy();
    expect(
      await within(await findSection(container, "coach-changes")).findByText(
        "You haven't changed Sam's training yet.",
      ),
    ).toBeTruthy();
  });

  it("a failed read says so, with Retry", async () => {
    const coachChanges = vi
      .fn()
      .mockRejectedValue(apiError(403, { code: "not_your_client" }));
    const { container } = openTraining(fakeSectionsApi({ coachChanges }));
    const changes = await findSection(container, "coach-changes");
    expect(
      await within(changes).findByText("We couldn't load Sam's coach changes."),
    ).toBeTruthy();
    fireEvent.click(within(changes).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(coachChanges).toHaveBeenCalledTimes(2));
  });
});

describe("section wording (lib)", () => {
  it("words volume, time and dates as the canvas does", () => {
    expect(volume(18_600)).toBe("18.6 t");
    expect(volume(850.4)).toBe("850 kg");
    expect(hours(14_700)).toBe("4:05 h");
    expect(minutes(3480)).toBe("58 min");
    expect(dayLabel("2026-10-24")).toBe("Sat 24");
    expect(weekdayLetter("2026-10-20")).toBe("T");
    expect(dayMonth("2026-09-30T22:00:00.000Z")).toBe("30 Sep");
    expect(monthOf("2027-01-31")).toBe("Jan");
    expect(signed(0.4)).toBe("+0.4");
    expect(signed(-0.25)).toBe("−0.3");
    expect(signed(0)).toBe("0");
  });

  it("dates a timestamp by the viewer's local day, a plain day as written", () => {
    const tz = process.env.TZ;
    process.env.TZ = "Europe/London";
    try {
      // 00:30 BST on 14 Oct is 23:30Z on the 13th.
      expect(dayMonth("2026-10-13T23:30:00.000Z")).toBe("14 Oct");
      expect(dayMonth("2026-10-13")).toBe("13 Oct");
    } finally {
      process.env.TZ = tz;
    }
  });

  it("words records and coach changes", () => {
    expect(recordValue("1rm", 142.5)).toBe("142.5 kg");
    expect(recordValue("max_weight", 100)).toBe("100 kg");
    expect(recordValue("5rm", 120)).toBe("120 kg × 5");
    expect(recordValue("max_volume", 4200)).toBe("4,200 kg volume");
    const at = "2026-10-01T00:00:00.000Z";
    expect(
      changeText({ kind: "programme_added", at, name: null, fromName: null }),
    ).toBe("A programme added");
    expect(
      changeText({ kind: "workout_added", at, name: "Core", fromName: null }),
    ).toBe("Core added");
    expect(
      changeText({ kind: "workout_removed", at, name: null, fromName: null }),
    ).toBe("A workout removed");
    expect(
      changeText({ kind: "workout_swapped", at, name: null, fromName: null }),
    ).toBe("A workout → another workout");
  });

  /** Dated (calendar) programmes starting on these days. */
  const dated = (...starts: string[]) =>
    starts.map((startDate) => ({ startDate, sequence: false }));

  it("dates a coach change by the week of the programme live then, from its start (PER-204)", () => {
    const nov = (d: number, h = 9) => new Date(2026, 10, d, h).toISOString();
    // Started Sat 7 Nov; a change on Fri 27 Nov is day 20: week 3, whatever
    // today is (on 28 Nov the programme is in week 4).
    expect(changeWhen(nov(27), dated("2026-11-07"))).toBe("Wk 3");
    // Week boundaries: days 0–6 are week 1, day 7 starts week 2.
    expect(changeWhen(nov(7, 0), dated("2026-11-07"))).toBe("Wk 1");
    expect(changeWhen(nov(13, 23), dated("2026-11-07"))).toBe("Wk 1");
    expect(changeWhen(nov(14), dated("2026-11-07"))).toBe("Wk 2");
    // Before the start, with no programme, or unreadable: the day.
    expect(changeWhen(nov(6), dated("2026-11-07"))).toBe("6 Nov");
    expect(changeWhen(nov(6), [])).toBe("6 Nov");
    expect(changeWhen("soon", dated("2026-11-07"))).toBe(dayMonth("soon"));
    expect(changeWhen(nov(27), dated("not a day"))).toBe("27 Nov");
    // A plain day is read as written.
    expect(changeWhen("2026-11-27", dated("2026-11-07"))).toBe("Wk 3");
    // Past the programme's length: not capped (a 4-week programme, day 50).
    expect(changeWhen("2026-12-27", dated("2026-11-07"))).toBe("Wk 8");
  });

  it("two overlapping programmes: the earliest live one keeps the count (K3a 'Wk 6 · Mobility programme added')", () => {
    // Lean bulk started Tue 15 Sep; Mobility was added (and started) in
    // Lean bulk's week 6, on Tue 20 Oct. Order of the starts doesn't matter.
    const starts = dated("2026-10-20", "2026-09-15");
    const added = new Date(2026, 9, 20, 9).toISOString();
    expect(changeWhen(added, starts)).toBe("Wk 6");
    expect(
      changeText({
        kind: "programme_added",
        at: added,
        name: "Mobility",
        fromName: null,
      }),
    ).toBe("Mobility programme added");
    // Later changes keep counting from Lean bulk, not from Mobility.
    expect(changeWhen(new Date(2026, 9, 27, 9).toISOString(), starts)).toBe(
      "Wk 7",
    );
    expect(changeWhen("2026-11-27", starts)).toBe("Wk 11");
    // Before Lean bulk started: the day.
    expect(changeWhen("2026-09-10", starts)).toBe("10 Sep");
  });

  it("a sequence programme keeps the change's day, so it can't disagree with the block's progress week", () => {
    // In order with Next, the block's "Week 6 of 12" follows progress; a
    // past change's progress week isn't known, so no calendar "Wk N".
    const seq = [{ startDate: "2026-11-07", sequence: true }];
    expect(changeWhen("2026-11-27", seq)).toBe("27 Nov");
    expect(changeWhen("2026-11-06", seq)).toBe("6 Nov");
    // Mixed: the earliest live programme decides.
    const seqFirst = [
      { startDate: "2026-09-15", sequence: true },
      { startDate: "2026-10-20", sequence: false },
    ];
    expect(changeWhen("2026-10-27", seqFirst)).toBe("27 Oct");
    const datedFirst = [
      { startDate: "2026-09-15", sequence: false },
      { startDate: "2026-10-20", sequence: true },
    ];
    expect(changeWhen("2026-10-27", datedFirst)).toBe("Wk 7");
  });

  it("a sequence and a dated programme starting the same day: the day, in either list order", () => {
    const tie = [
      { startDate: "2026-09-15", sequence: false },
      { startDate: "2026-09-15", sequence: true },
    ];
    expect(changeWhen("2026-10-27", tie)).toBe("27 Oct");
    expect(changeWhen("2026-10-27", [...tie].reverse())).toBe("27 Oct");
    // Two dated programmes on the same day still read "Wk N".
    expect(
      changeWhen("2026-10-27", [
        { startDate: "2026-09-15", sequence: false },
        { startDate: "2026-09-15", sequence: false },
      ]),
    ).toBe("Wk 7");
  });

  it("words habit targets", () => {
    const h = HABITS.habits[0]!;
    expect(habitTarget(h)).toBe("8,000");
    expect(habitTarget({ ...h, targetValue: 3, unit: "L" })).toBe("3 L");
    expect(habitTarget({ ...h, targetValue: 7, unit: "h" })).toBe("7 h");
    expect(habitTarget({ ...h, targetValue: null })).toBeNull();
    expect(habitTarget({ ...h, targetValue: 1 })).toBeNull();
  });

  it("builds the Body numbers from the goal and the trend", () => {
    expect(bodyView(DETAIL.goal, [])).toEqual({
      weightKg: 82.4,
      weekChangeKg: null,
      weekChangeFrom: null,
      lastWeighIn: null,
      bodyFat: null,
      targetKg: 84,
      targetDate: "2027-01-31",
    });
    expect(bodyView(null, [])).toEqual({
      weightKg: null,
      weekChangeKg: null,
      weekChangeFrom: null,
      lastWeighIn: null,
      bodyFat: null,
      targetKg: null,
      targetDate: null,
    });
    // PER-203: a weekly weigh-in counts (a week to the day before).
    expect(
      bodyView(null, [
        { date: "2026-10-13", weightKg: 82, bodyFat: null },
        { date: "2026-10-20", weightKg: 82.4, bodyFat: null },
      ]).weekChangeKg,
    ).toBe(0.4);
    // Only readings within 7 days of the latest count for the change.
    expect(
      bodyView(null, [
        { date: "2026-10-01", weightKg: 70, bodyFat: null },
        { date: "2026-10-20", weightKg: 80, bodyFat: 12 },
      ]).weekChangeKg,
    ).toBeNull();
  });
});
