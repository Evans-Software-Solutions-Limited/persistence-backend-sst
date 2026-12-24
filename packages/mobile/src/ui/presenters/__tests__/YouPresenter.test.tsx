import { fireEvent, within } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { muscleCredit } from "@persistence/training-metrics";
import { bodyMapShading } from "@/domain/services/youPage";
import { color } from "@/ui/theme/tokens";
import { YouPresenter, type YouPresenterProps } from "../YouPresenter";

const handlers = () => ({
  onRefresh: jest.fn(),
  onOpenDrawer: jest.fn(),
  onOpenSettings: jest.fn(),
  onOpenAcceptInvite: jest.fn(),
  onOpenBadges: jest.fn(),
  onOpenPRHistory: jest.fn(),
  onOpenWeight: jest.fn(),
  onOpenBodyFat: jest.fn(),
  onOpenSteps: jest.fn(),
  onOpenHistory: jest.fn(),
  onOpenRecap: jest.fn(),
});

/** A trained athlete with a week of data (canvas Y1 → Y1c values). */
function trainedProps(): YouPresenterProps {
  const rows = muscleCredit([
    {
      primary: ["chest", "back", "shoulders"],
      secondary: [],
      completedSets: 12,
    },
    { primary: ["hamstrings"], secondary: [], completedSets: 3 },
  ]);
  return {
    ...handlers(),
    coaches: [
      {
        id: "r1",
        initials: "EH",
        name: "Ellie Hart",
        subtitle: "Personal Trainer · since Mar 2026",
      },
      { id: "r2", initials: "ML", name: "Marcus Lee", subtitle: "Trainer" },
    ],
    gallery: null,
    recentPRs: [],
    weightUnit: "kg",
    badges: [
      { label: "1w", earned: true, icon: "flame" },
      { label: "2w", earned: false, icon: "bolt" },
      { label: "4w", earned: false, icon: "dumbbell" },
      { label: "2mo", earned: false, icon: "medal" },
      { label: "3mo", earned: false, icon: "crown" },
    ],
    muscles: {
      shading: bodyMapShading(rows, "Last 7 days."),
      gender: "male",
      trainNext: {
        text: "Hamstrings, calves, core",
        hint: "Short of their week · a lower day sorts it",
      },
      rest: {
        text: "Chest, back, shoulders",
        hint: "Hit their week · nice work",
      },
    },
    lastSevenDays: { workouts: "4", volume: "24.1 t", time: "4h 05m" },
    weight: {
      value: "82.4",
      unit: "kg",
      detail: "Today",
      change: { text: "▲ 0.4 kg · 30 days", direction: "up", tone: "neutral" },
      series: [
        { t: Date.UTC(2026, 9, 1), value: 82 },
        { t: Date.UTC(2026, 9, 15), value: 82.2 },
        { t: Date.UTC(2026, 9, 29), value: 82.4 },
      ],
    },
    bodyFat: {
      value: "14.8",
      unit: "%",
      detail: "22 Oct",
      change: { text: "▼ 0.3 % · 30 days", direction: "down", tone: "good" },
      series: [
        { t: Date.UTC(2026, 9, 1), value: 15.1 },
        { t: Date.UTC(2026, 9, 22), value: 14.8 },
      ],
    },
    steps: {
      today: "8,240",
      detail: "Avg 7,840 · last 7 days",
      average: 7840,
      days: [6900, 9800, null, 5400, 10100, 7240, 8240],
      accessibilityLabel: "Steps last 7 days",
    },
    topLifts: [
      {
        key: "squat",
        rank: "1",
        name: "Back squat",
        detail: "120 kg × 7 · Mon",
        value: "148.0 kg",
        gold: true,
      },
      {
        key: "bench",
        rank: "2",
        name: "Bench press",
        detail: "95 kg × 5 · Thu",
        value: "111.0 kg",
        gold: false,
      },
    ],
    hasData: true,
    isLoading: false,
    isRefreshing: false,
    error: null,
  };
}

/** A brand-new athlete: nothing logged, no coach, no readings. */
function newUserProps(): YouPresenterProps {
  const rows = muscleCredit([]);
  return {
    ...trainedProps(),
    coaches: [],
    badges: trainedProps().badges.map((b) => ({ ...b, earned: false })),
    muscles: {
      shading: bodyMapShading(rows, "Last 7 days."),
      gender: "female",
      trainNext: { text: "Back, quads, chest", hint: "Short of their week" },
      rest: null,
    },
    lastSevenDays: { workouts: "0", volume: "0.0 t", time: "0h 00m" },
    weight: { value: null, unit: "kg", detail: null, change: null, series: [] },
    bodyFat: { value: null, unit: "%", detail: null, change: null, series: [] },
    steps: {
      today: null,
      detail: null,
      average: null,
      days: Array(7).fill(null),
      accessibilityLabel: "Steps last 7 days: none",
    },
    topLifts: [],
  };
}

const render = (props: YouPresenterProps) =>
  renderWithTheme(<YouPresenter {...props} />);

describe("YouPresenter — trained athlete (canvas Y1–Y1c)", () => {
  it("shows the header, coaches, badges, muscles, strip, tiles, history and lifts", () => {
    const p = trainedProps();
    const s = render(p);
    expect(s.getByText("You")).toBeTruthy();
    expect(s.getByText("COACHES")).toBeTruthy();
    expect(s.getByText("Ellie Hart")).toBeTruthy();
    expect(s.getByText("Personal Trainer · since Mar 2026")).toBeTruthy();
    expect(s.getByText("Have a coach's code?")).toBeTruthy();
    expect(s.getByText("1 of 5 · See all")).toBeTruthy();
    expect(s.getByTestId("you-badge-1w-earned")).toBeTruthy();
    expect(s.getByTestId("you-badge-2w")).toBeTruthy();
    expect(s.getByText("Muscles · last 7 days")).toBeTruthy();
    expect(s.getByText("Hamstrings, calves, core")).toBeTruthy();
    expect(
      s.getByText("Short of their week · a lower day sorts it"),
    ).toBeTruthy();
    expect(s.getByText("Chest, back, shoulders")).toBeTruthy();
    expect(s.getByText("Hit their week · nice work")).toBeTruthy();
    expect(s.getByText("24.1 t")).toBeTruthy();
    expect(s.getByText("4h 05m")).toBeTruthy();
    expect(s.getByText("▲ 0.4 kg · 30 days")).toBeTruthy();
    expect(s.getByText("▼ 0.3 % · 30 days")).toBeTruthy();
    expect(s.getByText("Avg 7,840 · last 7 days")).toBeTruthy();
    expect(
      s.getAllByTestId("you-sparkline", { includeHiddenElements: true }),
    ).toHaveLength(2);
    expect(s.getByText("History")).toBeTruthy();
    expect(s.getByText("Top lifts · last 7 days")).toBeTruthy();
    expect(s.getByText("120 kg × 7 · Mon")).toBeTruthy();
    expect(s.getByText("See a recap")).toBeTruthy();
    expect(
      s.getByText("This week, this month or 3 months · shareable"),
    ).toBeTruthy();
    // The gallery row waits for APP-F1.
    expect(s.queryByTestId("you-gallery")).toBeNull();
  });

  it("wires every action", () => {
    const p = { ...trainedProps(), onOpenCoach: jest.fn() };
    const s = render(p);
    fireEvent.press(s.getByTestId("you-settings"));
    fireEvent.press(s.getByTestId("you-coach-r1"));
    // Coaches no longer show a QR: the code comes by email or message.
    expect(
      s.getByText("Enter the code from their email or message"),
    ).toBeTruthy();
    expect(s.queryByText(/scan/i)).toBeNull();
    fireEvent.press(s.getByTestId("you-accept-invite-button"));
    fireEvent.press(s.getByTestId("you-badges-all"));
    fireEvent.press(s.getByTestId("you-weight"));
    fireEvent.press(s.getByTestId("you-bodyfat"));
    expect(s.getByRole("button", { name: "Steps history" })).toBe(
      s.getByTestId("you-steps"),
    );
    fireEvent.press(s.getByTestId("you-steps"));
    fireEvent.press(s.getByTestId("you-history"));
    fireEvent.press(s.getByTestId("you-recap"));
    expect(p.onOpenSettings).toHaveBeenCalled();
    expect(p.onOpenCoach).toHaveBeenCalledWith("r1");
    expect(p.onOpenAcceptInvite).toHaveBeenCalled();
    expect(p.onOpenBadges).toHaveBeenCalled();
    expect(p.onOpenWeight).toHaveBeenCalled();
    expect(p.onOpenBodyFat).toHaveBeenCalled();
    expect(p.onOpenSteps).toHaveBeenCalled();
    expect(p.onOpenHistory).toHaveBeenCalled();
    expect(p.onOpenRecap).toHaveBeenCalled();
  });

  it("PER-247 Y1: recent PRs follow the badges, with the way to the history", () => {
    const props = {
      ...trainedProps(),
      weightUnit: "lb" as const,
      recentPRs: [
        {
          id: "pr1",
          userId: "u1",
          exerciseId: "e1",
          exerciseName: "Bench Press",
          recordType: "1rm" as const,
          value: 85,
          achievedAt: "2026-12-08T00:00:00.000Z",
          sessionId: null,
          setId: null,
        },
      ],
    };
    const { getByText } = renderWithTheme(<YouPresenter {...props} />);
    expect(getByText("Recent PRs")).toBeTruthy();
    expect(getByText("187.4")).toBeTruthy();
    fireEvent.press(getByText("PR history"));
    expect(props.onOpenPRHistory).toHaveBeenCalledTimes(1);
  });

  it("PER-247 Y1: says so when there are no PRs yet", () => {
    const { getByText, queryByText } = renderWithTheme(
      <YouPresenter {...trainedProps()} />,
    );
    expect(
      getByText("No PRs yet. Finish a session to set your first."),
    ).toBeTruthy();
    expect(queryByText("PR history")).toBeNull();
  });

  it("PER-183 Y1: coaches, then the code row, with no request rows", () => {
    const s = render(trainedProps());
    const coaches = s.getByTestId("you-coaches");
    expect(within(coaches).getByTestId("you-accept-invite-entry")).toBeTruthy();
    expect(within(coaches).queryByText(/pending request/)).toBeNull();
    expect(within(coaches).queryByText(/awaiting acceptance/)).toBeNull();
    expect(s.queryByTestId("you-trainer-review")).toBeNull();
  });

  it("PER-183 Y1c: top lifts list the lifts under the heading", () => {
    const s = render(trainedProps());
    expect(s.getByText("Top lifts · last 7 days")).toBeTruthy();
    expect(s.getByTestId("you-top-lifts")).toBeTruthy();
  });

  it("PER-137: an empty gallery shows grey blocks and an add button", () => {
    const onAddPhotos = jest.fn();
    const s = render({
      ...trainedProps(),
      gallery: { setId: null, dateLabel: null, photos: [] },
      onAddPhotos,
    });
    expect(s.getByText("Gallery")).toBeTruthy();
    expect(s.getByTestId("you-gallery-empty")).toBeTruthy();
    expect(s.getByText("Add photos")).toBeTruthy();
    fireEvent.press(s.getByTestId("you-gallery-add"));
    expect(onAddPhotos).toHaveBeenCalled();
    // Without a handler the link isn't drawn.
    s.rerender(
      <YouPresenter
        {...trainedProps()}
        gallery={{ setId: null, dateLabel: null, photos: [] }}
      />,
    );
    expect(s.queryByTestId("you-gallery-add")).toBeNull();
  });

  it("PER-137: the latest set's three photos open the gallery and viewer", () => {
    const onOpenGallery = jest.fn();
    const onOpenGalleryPhoto = jest.fn();
    const photos = (["Front", "Side", "Back"] as const).map((pose) => ({
      pose,
      uri: `https://view.test/${pose}.jpg`,
      cacheKey: `s1-${pose}`,
    }));
    const s = render({
      ...trainedProps(),
      gallery: { setId: "s1", dateLabel: "25 Oct", photos },
      onOpenGallery,
      onOpenGalleryPhoto,
    });
    expect(s.getByText("Gallery · 25 Oct")).toBeTruthy();
    expect(s.getByLabelText("Side photo, 25 Oct. Open")).toBeTruthy();
    fireEvent.press(s.getByTestId("you-gallery-all"));
    expect(onOpenGallery).toHaveBeenCalled();
    fireEvent.press(s.getByTestId("you-gallery-tiles-Back"));
    expect(onOpenGalleryPhoto).toHaveBeenCalledWith("s1", "Back");
    // No handlers: no link, and a tile press is harmless.
    s.rerender(
      <YouPresenter
        {...trainedProps()}
        gallery={{ setId: "s1", dateLabel: "25 Oct", photos }}
      />,
    );
    expect(s.queryByTestId("you-gallery-all")).toBeNull();
    fireEvent.press(s.getByTestId("you-gallery-tiles-Front"));
  });
});

describe("YouPresenter — new user", () => {
  it("shows empty tiles, no Rest group, no lifts and only the code row", () => {
    const s = render(newUserProps());
    expect(s.queryByTestId("you-coach-r1")).toBeNull();
    expect(s.getByText("Have a coach's code?")).toBeTruthy();
    expect(s.getByText("0 of 5 · See all")).toBeTruthy();
    expect(s.getByTestId("you-train-next")).toBeTruthy();
    expect(s.queryByTestId("you-rest")).toBeNull();
    expect(s.getByText("0h 00m")).toBeTruthy();
    expect(s.getAllByText("—").length).toBeGreaterThanOrEqual(3);
    expect(
      s.queryByTestId("you-sparkline", { includeHiddenElements: true }),
    ).toBeNull();
    // The canvas draws no empty state: no lifts, no section (PER-183).
    expect(s.queryByText("Top lifts · last 7 days")).toBeNull();
    expect(s.queryByTestId("you-top-lifts")).toBeNull();
    expect(s.queryByText(/No lifts/)).toBeNull();
    // Coach rows without a destination aren't buttons.
  });

  it("draws the figure for the profile's sex", () => {
    const s = render(newUserProps());
    expect(s.getByTestId("you-muscle-map")).toBeTruthy();
  });

  it("hides Train next when there's nothing to train", () => {
    const p = newUserProps();
    const s = render({ ...p, muscles: { ...p.muscles, trainNext: null } });
    expect(s.queryByTestId("you-train-next")).toBeNull();
  });
});

describe("YouPresenter — offline and loading", () => {
  it("offline with a cache: renders the cached page, never the error", () => {
    const s = render({
      ...trainedProps(),
      error: { kind: "network", message: "offline" } as never,
    });
    expect(s.queryByTestId("you-error-state")).toBeNull();
    expect(s.getByText("Ellie Hart")).toBeTruthy();
    expect(s.getByText("24.1 t")).toBeTruthy();
  });

  it("offline with nothing cached: shows the error with a retry", () => {
    const p = {
      ...trainedProps(),
      hasData: false,
      error: { kind: "network", message: "offline" } as never,
    };
    const s = render(p);
    expect(s.getByTestId("you-error-state")).toBeTruthy();
  });

  it("shows the loader before anything is cached", () => {
    const s = render({ ...trainedProps(), hasData: false, isLoading: true });
    expect(s.getByTestId("you-loader")).toBeTruthy();
  });
});

describe("YouPresenter — tiles that say something (Brad, 15 Dec)", () => {
  it("shows when, the 30-day change in its tone, and the latest marked", () => {
    const s = render(trainedProps());
    const weight = s.getByTestId("you-weight");
    expect(within(weight).getByText("Today")).toBeTruthy();
    expect(s.getByTestId("you-weight-change").props.style.color).toBe(
      color.$text2,
    );
    expect(s.getByTestId("you-bodyfat-change").props.style.color).toBe(
      color.$success,
    );
    expect(
      s.getAllByTestId("you-sparkline-latest", { includeHiddenElements: true }),
    ).toHaveLength(2);
    expect(weight.props.accessibilityLabel).toBe(
      "Weight, 82.4 kg, Today, up 0.4 kg · 30 days",
    );
    expect(
      s.getByTestId("you-steps-average-line", { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it("says there's nothing to compare with one reading", () => {
    const p = trainedProps();
    const s = render({
      ...p,
      weight: { ...p.weight, change: null, series: [] },
    });
    expect(s.getByText("Nothing to compare · 30 days")).toBeTruthy();
    expect(s.getByTestId("you-weight-change").props.style.color).toBe(
      color.$text3,
    );
  });
});
