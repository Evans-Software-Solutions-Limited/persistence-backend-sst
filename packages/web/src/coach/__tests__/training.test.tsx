import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { CoachApiError } from "../api/coachApi";
import { saveSession } from "../api/coachAuth";
import { ClientPage } from "../clients/ClientPage";
import { ClientsListContainer } from "../clients/ClientsListContainer";
import { MusclesView, type MusclesState } from "../training/MusclesView";
import { trainingApi, trainingKey } from "../training/api";
import {
  bodyPathsLoader,
  resetBodyPathsForTest,
} from "../training/useBodyPaths";
import { QueryClient } from "@tanstack/react-query";
import {
  changeText,
  liftText,
  liftedText,
  musclesText,
  prCards,
  prDate,
  recordResult,
  setsText,
  strengthFills,
  strengthLabel,
  strengthTone,
  topRows,
  workedFills,
  workedLabel,
  MAP_COLORS,
} from "../training/review";
import {
  CLIENT_ID,
  fakeApi,
  fakeSectionsApi,
  renderCoach,
  setOnline,
} from "./helpers";
import { EMPTY_REVIEW, REVIEW, fakeTrainingApi } from "./trainingFixtures";

/** PER-142: the client's muscle map on C3, C3.1 and the C8 row (web). */

const PATH = "/coach/clients/:clientId/:tab?";
const ready = (
  review = REVIEW,
  offlineAsOf: string | null = null,
): MusclesState => ({ kind: "ready", review, offlineAsOf });

afterEach(() => {
  cleanup();
  setOnline(true);
});

function view(
  state: MusclesState,
  place: "overview" | "training" | "row" = "training",
  onRetry = vi.fn(),
) {
  const utils = render(
    <MemoryRouter>
      <div className="persistence-coach">
        <MusclesView
          place={place}
          state={state}
          clientFirst="Sam"
          onRetry={onRetry}
        />
      </div>
    </MemoryRouter>,
  );
  return { ...utils, onRetry };
}

const rowNames = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(".tr-list > .tr-row")].map(
    (r) => r.dataset.muscle,
  );

describe("review rules", () => {
  it("top rows and the rest", () => {
    const { shown, more } = topRows(REVIEW.worked, 5);
    expect(shown.map((r) => r.muscle)).toEqual([
      "quads",
      "back",
      "chest",
      "glutes",
      "hamstrings",
    ]);
    expect(more).toHaveLength(4);
  });

  it("weight lifted, sets", () => {
    expect(liftedText(6400)).toBe("6.4 t");
    expect(liftedText(850.4)).toBe("850 kg");
    expect(liftedText(0)).toBe("bodyweight");
    expect(setsText(1)).toBe("1 set");
    expect(setsText(14)).toBe("14 sets");
  });

  it("worked fills: gold for a PR, violet by level, untrained left idle", () => {
    const fills = workedFills([
      ...REVIEW.worked,
      { ...REVIEW.worked[1]!, muscle: "forearms", level: 0, pr: false },
    ]);
    expect(fills.quadriceps).toBe(MAP_COLORS.gold);
    expect(fills.gluteal).toBe(MAP_COLORS.gold);
    expect(fills.chest).toBe("rgba(167,139,250,1)");
    expect(fills.calves).toBe("rgba(167,139,250,0.75)");
    expect(fills.forearm).toBeUndefined();
    expect(
      workedFills([{ ...REVIEW.worked[0]!, level: 0, pr: true }]).quadriceps,
    ).toBe(MAP_COLORS.gold);
  });

  it("strength tones: record gold, +1.5 % green, −1.5 % red, else grey", () => {
    const [squat, bench, ohp, row] = REVIEW.strength;
    expect(strengthTone(squat!)).toBe("record");
    expect(strengthTone(bench!)).toBe("up");
    expect(strengthTone(ohp!)).toBe("down");
    expect(strengthTone(row!)).toBe("flat");
    expect(strengthTone({ ...bench!, change1RmPct: 1.4 })).toBe("flat");
    expect(strengthTone({ ...bench!, change1RmPct: -1.4 })).toBe("flat");
    const fills = strengthFills(REVIEW.strength);
    expect(fills.quadriceps).toBe(MAP_COLORS.gold);
    expect(fills.chest).toBe(MAP_COLORS.green);
    expect(fills.deltoids).toBe(MAP_COLORS.red);
    expect(fills["upper-back"]).toBe(MAP_COLORS.flat);
  });

  it("change and lift text", () => {
    expect(changeText(4.2)).toBe("+4.2%");
    expect(changeText(-2)).toBe("−2.0%");
    expect(changeText(0)).toBe("0.0%");
    expect(changeText(null)).toBe("–");
    expect(liftText(REVIEW.strength[0]!)).toBe("Barbell back squat · 160.3 kg");
    expect(liftText(REVIEW.strength[3]!)).toBe("Barbell row");
  });

  it("one PR card per lift, strongest record, newest lift first", () => {
    const cards = prCards(REVIEW.prsHit);
    expect(cards.map((c) => `${c.exerciseId}:${c.recordType}`)).toEqual([
      "hip:max_weight",
      "squat:3rm",
      "rdl:max_weight",
    ]);
    expect(
      prCards([
        { ...REVIEW.prsHit[0]!, recordType: "odd" },
        { ...REVIEW.prsHit[0]!, recordType: "max_reps" },
      ])[0]!.recordType,
    ).toBe("max_reps");
  });

  it("record results by type", () => {
    expect(recordResult("3rm", 142.5)).toBe("142.5 kg × 3");
    expect(recordResult("1rm", 150)).toBe("150 kg");
    expect(recordResult("max_weight", 160)).toBe("160 kg");
    expect(recordResult("max_volume", 4820)).toBe("4,820 kg");
    expect(recordResult("max_reps", 15.2)).toBe("15 reps");
    expect(recordResult("best_time", 65)).toBe("1:05");
    expect(recordResult("longest_distance", 2000)).toBe("2,000 m");
  });

  it("dates on the client's calendar, muscles in a line", () => {
    expect(prDate("2026-10-21T08:00:00.000Z", "Europe/London")).toBe(
      "Wed 21 Oct",
    );
    // Late on Wednesday in New York is already Thursday in London.
    expect(prDate("2026-10-22T02:00:00.000Z", "America/New_York")).toBe(
      "Wed 21 Oct",
    );
    expect(prDate("2026-10-22T02:00:00.000Z", "Europe/London")).toBe(
      "Thu 22 Oct",
    );
    // An unknown zone falls back to the browser's.
    expect(prDate("2026-10-21T12:00:00.000Z", "Not/AZone")).toMatch(/21 Oct/);
    expect(musclesText(["quads", "glutes"])).toBe("Quads · glutes");
  });

  it("map labels", () => {
    expect(workedLabel(REVIEW)).toBe(
      "Muscles hit in the last 7 days. Most: quads 14 sets, back 13, chest 12. Gold: PRs on Hip thrust, Barbell back squat and Romanian deadlift.",
    );
    expect(workedLabel({ ...REVIEW, prsHit: [] })).toBe(
      "Muscles hit in the last 7 days. Most: quads 14 sets, back 13, chest 12.",
    );
    expect(
      workedLabel({
        ...REVIEW,
        prsHit: [REVIEW.prsHit[0]!],
      }),
    ).toMatch(/Gold: PRs on Hip thrust\.$/);
    expect(workedLabel(EMPTY_REVIEW)).toBe(
      "No muscles worked in the last 7 days.",
    );
    expect(strengthLabel(REVIEW.strength)).toBe(
      "Strength over 4 weeks. Quads +4.2%, record; Chest +1.6%; Shoulders −2.0%; Back –.",
    );
    expect(strengthLabel([])).toBe(
      "No lifts to compare over the last 4 weeks.",
    );
  });
});

describe("Muscles section (C3 Overview, C3.1 Training)", () => {
  it("Worked: the map, the top five muscles with sets and weight lifted", async () => {
    const { container } = view(ready());
    expect(screen.getByRole("heading", { name: "Muscles" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Training" })).toBeNull();
    expect(
      screen.getByRole("tab", { name: "Worked" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(rowNames(container)).toEqual([
      "quads",
      "back",
      "chest",
      "glutes",
      "hamstrings",
    ]);
    const quads = container.querySelector<HTMLElement>(
      '.tr-list > [data-muscle="quads"]',
    )!;
    expect(within(quads).getByText("14 sets")).toBeTruthy();
    expect(within(quads).getByText("6.4 t")).toBeTruthy();
    expect(within(quads).getByText("(PR this week)")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: workedLabel(REVIEW) }).dataset.gender,
    ).toBe("male");
    // The art loads on first use; PR muscles are gold.
    await waitFor(() =>
      expect(
        container.querySelector('path[data-slug="quadriceps"]'),
      ).not.toBeNull(),
    );
    expect(
      container
        .querySelector('path[data-slug="quadriceps"]')!
        .getAttribute("fill"),
    ).toBe(MAP_COLORS.gold);
    expect(
      container.querySelector('path[data-slug="head"]')!.getAttribute("fill"),
    ).toBe(MAP_COLORS.head);
    expect(
      container.querySelector('path[data-slug="feet"]')!.getAttribute("fill"),
    ).toBe(MAP_COLORS.idle);
  });

  it('"+N more" is a plain link that shows the rest in a hover list', () => {
    const { container } = view(ready());
    const more = screen.getByRole("button", { name: "+4 more" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.mouseEnter(more.parentElement!);
    const list = screen.getByRole("group", { name: "More muscles" });
    expect(
      [...list.querySelectorAll<HTMLElement>(".tr-row")].map(
        (r) => r.dataset.muscle,
      ),
    ).toEqual(["shoulders", "arms", "core", "calves"]);
    expect(within(list).getByText("bodyweight")).toBeTruthy();
    fireEvent.mouseLeave(more.parentElement!);
    expect(screen.queryByRole("group", { name: "More muscles" })).toBeNull();
    // Keyboard and touch: focus or a click shows it; Escape and blur hide it.
    fireEvent.focus(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(more, { key: "Enter" });
    expect(more.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(more, { key: "Escape" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    fireEvent.blur(more);
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(".tr-pop")).toBeNull();
  });

  it("PRs hit: one card per lift, swipeable, in gold", () => {
    view(ready());
    expect(screen.getByText("PRs hit · 3")).toBeTruthy();
    expect(screen.getByText("Swipe")).toBeTruthy();
    const list = screen.getByRole("list", {
      name: "3 personal records in the last 7 days",
    });
    const cards = within(list).getAllByRole("listitem");
    expect(cards).toHaveLength(3);
    expect(within(cards[1]!).getByText("Barbell back squat")).toBeTruthy();
    expect(within(cards[1]!).getByText("142.5 kg × 3")).toBeTruthy();
    expect(
      within(cards[1]!).getByText("Wed 21 Oct · Quads · glutes"),
    ).toBeTruthy();
    expect(within(cards[0]!).getByText("Sat 24 Oct · Glutes")).toBeTruthy();
  });

  it("one PR reads in the singular", () => {
    view(ready({ ...REVIEW, prsHit: [REVIEW.prsHit[0]!] }));
    expect(
      screen.getByRole("list", {
        name: "1 personal record in the last 7 days",
      }),
    ).toBeTruthy();
  });

  it("Strength · 4 weeks: each muscle's lift and its change, coloured", async () => {
    const { container } = view(ready(), "training");
    expect(screen.getByRole("heading", { name: "Muscles" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Training" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Strength" }));
    expect(
      screen
        .getByRole("tab", { name: "Strength" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Strength · 4 weeks")).toBeTruthy();
    const rows = [
      ...container.querySelectorAll<HTMLElement>(".tr-strength"),
    ].map((r) => [r.dataset.muscle, r.dataset.tone]);
    expect(rows).toEqual([
      ["quads", "record"],
      ["chest", "up"],
      ["shoulders", "down"],
      ["back", "flat"],
    ]);
    const quads = container.querySelector<HTMLElement>(
      '.tr-strength[data-muscle="quads"]',
    )!;
    expect(within(quads).getByText("+4.2%").getAttribute("style")).toMatch(
      /245, 197, 24|#f5c518/i,
    );
    expect(within(quads).getByText(/· record/)).toBeTruthy();
    const back = container.querySelector<HTMLElement>(
      '.tr-strength[data-muscle="back"]',
    )!;
    expect(within(back).getByText("–").getAttribute("style")).toBeNull();
    // No PR carousel on the Strength tab.
    expect(screen.queryByText("PRs hit · 3")).toBeNull();
    expect(
      screen.getByRole("img", { name: strengthLabel(REVIEW.strength) }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        container.querySelector('path[data-slug="deltoids"]'),
      ).not.toBeNull(),
    );
    expect(
      container
        .querySelector('path[data-slug="deltoids"]')!
        .getAttribute("fill"),
    ).toBe(MAP_COLORS.red);
    fireEvent.click(screen.getByRole("tab", { name: "Worked" }));
    expect(screen.getByText("PRs hit · 3")).toBeTruthy();
  });

  it("an empty week: idle map, a plain line, no PRs; Strength says so too", () => {
    view(ready(EMPTY_REVIEW));
    expect(
      screen.getByText("No training logged in the last 7 days."),
    ).toBeTruthy();
    expect(screen.queryByText(/PRs hit/)).toBeNull();
    expect(screen.queryByRole("button", { name: /more/ })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Strength" }));
    expect(
      screen.getByText("No lifts to compare over the last 4 weeks."),
    ).toBeTruthy();
  });

  it("the figure follows the client's profile sex", async () => {
    const { container } = view(ready({ ...REVIEW, bodyType: "female" }));
    expect(
      screen.getByRole("img", { name: /Muscles hit/ }).dataset.gender,
    ).toBe("female");
    await waitFor(() =>
      expect(
        container
          .querySelector('svg[data-side="front"]')!
          .getAttribute("viewBox"),
      ).toBe("-50 -40 734 1538"),
    );
  });

  it("offline: the last answer with its time", () => {
    view(ready(REVIEW, "09:14"));
    expect(
      screen.getByText("Offline · showing Sam's training as of 09:14"),
    ).toBeTruthy();
  });

  it("loading, then failure with a retry (online and offline)", () => {
    const { unmount } = view({ kind: "loading" });
    expect(screen.getByText("Loading…")).toBeTruthy();
    unmount();
    const { onRetry, unmount: u2 } = view({ kind: "error", offline: false });
    expect(screen.getByText(/We couldn't load Sam's training\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
    u2();
    view({ kind: "error", offline: true }, "row");
    expect(
      screen.getByText(
        /You're offline\. Sam's training loads when you're back online\./,
      ),
    ).toBeTruthy();
  });
});

describe("C3 Overview, inside Training · last 7 days (PER-203, K2a)", () => {
  it("the small map, the top three muscles with sets, and the gold PR line", () => {
    const { container } = view(ready(), "overview");
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    const list = screen.getByRole("list", { name: "Most worked muscles" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((r) => r.dataset.muscle)).toEqual([
      "quads",
      "back",
      "chest",
    ]);
    expect(within(rows[0]!).getByText("14 sets")).toBeTruthy();
    expect(within(rows[0]!).getByText("(PR this week)")).toBeTruthy();
    expect(screen.queryByText(/more$/)).toBeNull();
    expect(screen.queryByText("Swipe")).toBeNull();
    expect(screen.getByText("3 PRs").className).toBe("gold");
    expect(container.querySelector(".tr-prline")!.textContent).toBe(
      "3 PRs · Hip thrust 160 kg, Barbell back squat, Romanian deadlift",
    );
    expect(
      container.querySelector('svg[data-side="front"]')!.getAttribute("height"),
    ).toBe("96");
  });

  it("one PR reads in the singular; none shows no line", () => {
    const { unmount } = view(
      ready({ ...REVIEW, prsHit: [REVIEW.prsHit[0]!] }),
      "overview",
    );
    expect(screen.getByText("1 PR")).toBeTruthy();
    unmount();
    view(ready({ ...REVIEW, worked: [], prsHit: [] }), "overview");
    expect(screen.queryByText(/PRs?$/)).toBeNull();
    expect(
      screen.getByText("No training logged in the last 7 days."),
    ).toBeTruthy();
  });

  it("offline: the last answer with its time", () => {
    view({ kind: "ready", review: REVIEW, offlineAsOf: "09:14" }, "overview");
    expect(
      screen.getByText("Offline · showing Sam's training as of 09:14"),
    ).toBeTruthy();
  });
});

describe("C8 expanded row", () => {
  it("the small Worked map and the top four, with no tabs or PRs", () => {
    const { container } = view(ready(), "row");
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Muscles hit · last 7 days")).toBeTruthy();
    expect(rowNames(container)).toEqual(["quads", "back", "chest", "glutes"]);
    expect(screen.getByRole("button", { name: "+5 more" })).toBeTruthy();
    expect(screen.queryByText(/PRs hit/)).toBeNull();
    expect(
      container.querySelector('svg[data-side="front"]')!.getAttribute("height"),
    ).toBe("110");
  });

  it("reads the review when a row opens", async () => {
    const training = fakeTrainingApi(REVIEW);
    renderCoach(<ClientsListContainer />, {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi(),
      training,
    });
    expect(training.review).not.toHaveBeenCalled();
    fireEvent.click(
      await screen.findByRole("button", { name: "Show more for Sam Patel" }),
    );
    expect(await screen.findByText("+5 more")).toBeTruthy();
    expect(training.review).toHaveBeenCalledWith(CLIENT_ID);
  });
});

/**
 * PER-203: the Overview draws the map inside Training · last 7 days, which
 * shows it unless the week is known to be empty.
 */
const weekWithWork = () => {
  const sections = fakeSectionsApi();
  sections.trainingWeek.mockResolvedValue({
    timezone: "Europe/London",
    from: "2026-10-22",
    to: "2026-10-28",
    days: [],
    sessions: [],
    totals: { workouts: 2, durationSeconds: 6900, volumeKg: 9100, sets: 30 },
    prs: 1,
    sessionsTarget: 4,
    asOf: "2026-10-28T12:00:00.000Z",
  });
  return sections;
};

/** The section sets its own `retry`; keep retries instant in tests. */
const fastRetries = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });

describe("on the client page", () => {
  it("Overview shows the client's week from the training review", async () => {
    const training = fakeTrainingApi(REVIEW);
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
    });
    expect(await screen.findByText("3 PRs")).toBeTruthy();
    expect(training.review).toHaveBeenCalledWith(CLIENT_ID);
  });

  it("the Training tab shares the same read", async () => {
    const training = fakeTrainingApi(REVIEW);
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/training`,
      path: PATH,
      api: fakeApi(),
      training,
    });
    expect(await screen.findByRole("tab", { name: "Strength" })).toBeTruthy();
    expect(await screen.findByText("+4 more")).toBeTruthy();
  });

  it("a failed read says so and tries again", async () => {
    const training = {
      review: vi
        .fn()
        // The first read fails (retries are off in this client).
        .mockRejectedValueOnce(new CoachApiError(500, { message: "boom" }))
        .mockResolvedValue(REVIEW),
    };
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
      queryClient: fastRetries(),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("3 PRs")).toBeTruthy();
  });

  it("offline with nothing loaded, then the last answer with its time", async () => {
    const training = {
      review: vi.fn().mockRejectedValue(new CoachApiError(0, null, true)),
    };
    const { queryClient, unmount } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
      queryClient: fastRetries(),
    });
    expect(
      await screen.findByText(/Sam's training loads when you're back online/),
    ).toBeTruthy();
    unmount();
    // A week loaded earlier stays on screen offline, with its time.
    const seeded = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
      queryClient,
    });
    queryClient.setQueryData(trainingKey(CLIENT_ID), REVIEW);
    setOnline(false);
    expect(
      await seeded.findByText(
        /Offline · showing Sam's training as of \d\d:\d\d/,
      ),
    ).toBeTruthy();
  });
});

describe("Inspector Brad leads (#594)", () => {
  const refused = () =>
    new CoachApiError(403, { code: "not_your_client", message: "No" });

  it("a refusal on first load shows at once and isn't retried", async () => {
    const training = { review: vi.fn().mockRejectedValue(refused()) };
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
      queryClient: new QueryClient({
        defaultOptions: { queries: { retry: 3, retryDelay: 0 } },
      }),
    });
    expect(
      await screen.findByText("Sam's training isn't shared with you any more."),
    ).toBeTruthy();
    expect(training.review).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("PER-225: a not_shared refusal says Not shared, not 'any more'", async () => {
    const training = {
      review: vi.fn().mockRejectedValue(
        new CoachApiError(403, {
          code: "not_shared",
          area: "workouts",
          message: "Not shared",
        }),
      ),
    };
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
    });
    expect(
      await screen.findByText(
        "Not shared. Only Sam can change this, from their Coach tab.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText("Sam's training isn't shared with you any more."),
    ).toBeNull();
    expect(training.review).toHaveBeenCalledTimes(1);
  });

  it("a refusal after a loaded week replaces it", async () => {
    const training = {
      review: vi
        .fn()
        .mockResolvedValueOnce(REVIEW)
        .mockRejectedValue(
          new CoachApiError(404, { code: "not_found", message: "No" }),
        ),
    };
    const { queryClient } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
    });
    expect(await screen.findByText("3 PRs")).toBeTruthy();
    await queryClient.refetchQueries({ queryKey: trainingKey(CLIENT_ID) });
    expect(
      await screen.findByText("Sam's training isn't shared with you any more."),
    ).toBeTruthy();
    expect(screen.queryByText("3 PRs")).toBeNull();
  });

  it("a refusal survives a later failure that isn't one (round 2)", async () => {
    const training = {
      review: vi
        .fn()
        .mockResolvedValueOnce(REVIEW)
        .mockRejectedValueOnce(
          new CoachApiError(404, { code: "not_found", message: "No" }),
        )
        .mockRejectedValue(new CoachApiError(0, null, true)),
    };
    const { queryClient } = renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      training,
      sections: weekWithWork(),
      queryClient: new QueryClient({
        defaultOptions: { queries: { retry: false, retryDelay: 0 } },
      }),
    });
    expect(await screen.findByText("3 PRs")).toBeTruthy();
    await queryClient.refetchQueries({ queryKey: trainingKey(CLIENT_ID) });
    expect(
      await screen.findByText("Sam's training isn't shared with you any more."),
    ).toBeTruthy();
    // Offline now: the next read fails, but the old week must not come back.
    setOnline(false);
    await queryClient.refetchQueries({ queryKey: trainingKey(CLIENT_ID) });
    await waitFor(() =>
      expect(training.review.mock.calls.length).toBeGreaterThan(2),
    );
    expect(
      screen.getByText("Sam's training isn't shared with you any more."),
    ).toBeTruthy();
    expect(screen.queryByText("3 PRs")).toBeNull();
    expect(screen.queryByText(/Offline · showing Sam's training/)).toBeNull();
  });

  it('a real click on "+N more" (enter, focus, click) leaves the list open', () => {
    view(ready());
    const more = screen.getByRole("button", { name: "+4 more" });
    fireEvent.mouseEnter(more.parentElement!);
    fireEvent.focus(more);
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("group", { name: "More muscles" })).toBeTruthy();
  });

  it("the map's art loads again after a failed chunk fetch, once back online", async () => {
    resetBodyPathsForTest();
    const real = bodyPathsLoader.load;
    const load = vi
      .spyOn(bodyPathsLoader, "load")
      .mockRejectedValueOnce(new Error("chunk failed"))
      .mockImplementation(real);
    const { container } = view(ready());
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(container.querySelector("path[data-slug]")).toBeNull();
    window.dispatchEvent(new Event("online"));
    await waitFor(() =>
      expect(
        container.querySelector('path[data-slug="quadriceps"]'),
      ).not.toBeNull(),
    );
    expect(load).toHaveBeenCalledTimes(2);
    load.mockRestore();
  });
});

describe("api", () => {
  it("reads the 7-day review for the client", async () => {
    vi.stubEnv("VITE_CORE_API_URL", "https://api.test/");
    const future = Math.floor(Date.now() / 1000) + 3600;
    const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
    saveSession({
      accessToken: `${b64({ alg: "HS256" })}.${b64({ exp: future })}.sig`,
      refreshToken: null,
      expiresAt: future,
      email: null,
    });
    const fetchSpy = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: REVIEW }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchSpy);
    await expect(trainingApi.review("a b")).resolves.toEqual(REVIEW);
    expect(String(fetchSpy.mock.calls[0]![0])).toMatch(
      /\/trainers\/me\/clients\/a%20b\/training-review\?window=7d$/,
    );
    saveSession(null);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
