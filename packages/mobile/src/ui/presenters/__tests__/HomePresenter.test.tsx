import { Text } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import {
  expectOneVisibleGlow,
  inScreenLayout,
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { HomePresenter, type HomePresenterProps } from "../HomePresenter";
import type { HomePayload } from "@/domain/models/progress";
import type { HomeCoachSection } from "@/domain/services/homeCoach.service";

function makeHome(overrides: Partial<HomePayload> = {}): HomePayload {
  return {
    rings: {
      move: { current: 7420, target: 10000, pct: 0.74, unit: "steps" },
      train: { current: 371, target: 500, pct: 0.742, unit: "kcal" },
      fuel: "gated",
      todayPct: 58,
    },
    micro: { streak: 23, water: "6/8", strain: null, sleep: null },
    weeklyVolume: {
      days: [
        { date: "2026-06-08", volumeKg: 600, isToday: false, isRest: false },
        { date: "2026-06-09", volumeKg: 0, isToday: false, isRest: true },
        { date: "2026-06-10", volumeKg: 900, isToday: true, isRest: false },
      ],
      totalKg: 14820,
      deltaPct: 12,
      workouts: { completed: 4, target: 5 },
    },
    recentPRs: [
      {
        id: "pr1",
        userId: "u1",
        exerciseId: "e1",
        exerciseName: "Bench Press",
        recordType: "1rm",
        value: 85,
        achievedAt: "2026-06-08T00:00:00.000Z",
        sessionId: null,
        setId: null,
      },
    ],
    habits: [],
    todayWorkout: [],
    activeProgramme: null,
    todaysTraining: [],
    ...overrides,
  };
}

function render(overrides: Partial<HomePresenterProps> = {}) {
  const props: HomePresenterProps = {
    user: { name: "Alex" },
    greeting: "Morning",
    dateLabel: "Wed 16 Dec",
    home: makeHome(),
    coachSections: [],
    onLogHabit: {},
    workouts: [
      { id: "w1", title: "Push Day", mins: 45, sub: "Chest + tris", chips: [] },
    ],
    workoutsLoading: false,
    habits: [
      {
        id: "g1",
        label: "Workout",
        tone: "primary",
        days: [true, true, false, true, false, true, false],
      },
    ],
    weekDates: [
      "2026-06-04",
      "2026-06-05",
      "2026-06-06",
      "2026-06-07",
      "2026-06-08",
      "2026-06-09",
      "2026-06-10",
    ],
    recentPRs: makeHome().recentPRs,
    isLoading: false,
    isRefreshing: false,
    onRefresh: jest.fn(),
    onSignOut: jest.fn(),
    onOpenWorkout: jest.fn(),
    onOpenWorkoutsList: jest.fn(),
    onOpenTab: jest.fn(),
    onManageHabits: jest.fn(),
    onOpenPlan: jest.fn(),
    onFillInForm: jest.fn(),
    onAnswerSession: jest.fn(),
    ...overrides,
  };
  return { ...renderWithTheme(<HomePresenter {...props} />), props };
}

describe("HomePresenter (V2)", () => {
  it("shows the shared cyan screen glow once, with nothing painted over it (PER-167)", () => {
    const { props } = render();
    const view = renderWithTheme(inScreenLayout(<HomePresenter {...props} />));
    expectOneVisibleGlow(view, "athlete");
  });

  it("orders the page: date, rings, workouts, habits, PRs, and nothing else", () => {
    const view = render();
    expect(view.getByText("Wed 16 Dec · today")).toBeTruthy();
    const order: string[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== "object") return;
      const el = node as { props?: { testID?: string }; children?: unknown };
      if (el.props?.testID) order.push(el.props.testID);
      walk(el.children);
    };
    walk(view.toJSON());
    const sections = [
      "home-date",
      "home-hero",
      "home-workouts",
      "home-habits",
      "home-prs",
    ];
    expect(order.filter((id) => sections.includes(id))).toEqual(sections);
    for (const gone of [
      "home-quicklog",
      "home-volume",
      "home-active-programme",
      "home-todays-training",
      "home-coach",
    ])
      expect(view.queryByTestId(gone)).toBeNull();
    expect(rawTextOutsideText(view)).toEqual([]);
  });

  it("renders the time-of-day greeting + first name as the title", () => {
    const { getByText } = render({
      greeting: "Morning",
      user: { name: "Alex" },
    });
    expect(getByText(/Morning/)).toBeTruthy();
    expect(getByText("Alex")).toBeTruthy(); // colored-name node
  });

  it("falls back to just the greeting when the name isn't loaded", () => {
    const { getByText, queryByText } = render({
      greeting: "Evening",
      user: { name: null },
    });
    expect(getByText("Evening")).toBeTruthy();
    expect(queryByText(/,\s*$/)).toBeNull(); // no dangling "greeting, "
  });

  it("shows the blocking loader only when there is no cache", () => {
    const { getByTestId } = render({ home: null, isLoading: true });
    expect(getByTestId("home-loader")).toBeTruthy();
  });

  it("renders the error state when no cache + error", () => {
    const { getByTestId } = render({
      home: null,
      error: { kind: "api", code: "server", message: "boom" },
    });
    expect(getByTestId("home-error-state")).toBeTruthy();
  });

  it("offers a Sign out escape hatch in the error state and fires onSignOut", () => {
    // A hard load failure hides the header (and its drawer avatar), so without
    // this the user is stranded on Retry with no way back to login.
    const { getByTestId, props } = render({
      home: null,
      error: { kind: "api", code: "server", message: "boom" },
    });
    fireEvent.press(getByTestId("home-error-secondary"));
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
  });

  it("keeps the PR section but shows an empty state when there are no recent PRs", () => {
    const { getByTestId, queryByTestId } = render({ recentPRs: [] });
    expect(getByTestId("home-prs")).toBeTruthy();
    expect(getByTestId("home-prs-empty")).toBeTruthy();
    expect(queryByTestId("pr-carousel")).toBeNull();
  });

  it("says there are no PRs yet, with no link to follow", () => {
    const { getByText, queryByText } = render({ recentPRs: [] });
    expect(
      getByText("No PRs yet. Finish a session to set your first."),
    ).toBeTruthy();
    expect(queryByText("All")).toBeNull();
  });

  it("opens You from the PR carousel's All, in the person's weight unit", () => {
    const { getByText, props } = render({ weightUnit: "lb" });
    // 85 kg (1rm) reads as 187.4 lb.
    expect(getByText("187.4")).toBeTruthy();
    fireEvent.press(getByText("All"));
    expect(props.onOpenTab).toHaveBeenCalledWith("you");
  });

  it("Manage opens the habit setup", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("home-habits-manage"));
    expect(props.onManageHabits).toHaveBeenCalledTimes(1);
  });

  it("renders the workouts carousel + fires onOpenWorkout on a card press", () => {
    const onOpenWorkout = jest.fn();
    const { getByTestId } = render({ onOpenWorkout });
    expect(getByTestId("home-workouts")).toBeTruthy();
    fireEvent.press(getByTestId("workout-carousel-card-0"));
    expect(onOpenWorkout).toHaveBeenCalledWith("w1");
  });

  it("shows the workouts empty state when the user has none", () => {
    const { getByTestId } = render({ workouts: [] });
    expect(getByTestId("workout-carousel-empty")).toBeTruthy();
  });

  it("workouts 'View all' fires onOpenWorkoutsList (pins the Workouts segment)", () => {
    const onOpenWorkoutsList = jest.fn();
    const { getByText } = render({ onOpenWorkoutsList });
    fireEvent.press(getByText("View all"));
    expect(onOpenWorkoutsList).toHaveBeenCalledTimes(1);
  });

  // -- PER-247: "From <coach>" (canvas H1, H3) --

  const jordan: HomeCoachSection = {
    relationshipId: "rel-1",
    coachName: "Jordan Reed",
    title: "From Jordan",
    due: "2 due today",
    items: [
      {
        kind: "form",
        id: "f1",
        title: "Weekly check-in",
        detail: "Due today · 6 questions",
        late: false,
      },
      {
        kind: "session",
        id: "s1",
        title: "Session today · 17:30",
        detail: "In person · Lower Body B",
        answer: "invited",
        cancelled: false,
        canAnswer: true,
      },
    ],
    next: null,
  };
  const withSession = (over: object): HomeCoachSection => ({
    ...jordan,
    items: [{ ...jordan.items[1]!, ...over } as (typeof jordan.items)[number]],
  });

  it("PER-254: keeps Waiting for you above the coach (canvas HW2)", () => {
    const view = render({
      waitingForYou: <Text testID="waiting">waiting-section</Text>,
      coachSections: [jordan],
    });
    const order = view.UNSAFE_root.findAll(
      (n) => typeof n.type === "string" && !!n.props.testID,
    )
      .map((n) => n.props.testID as string)
      .filter((id) => ["home-hero", "waiting", "home-coach"].includes(id));
    expect([...new Set(order)]).toEqual(["home-hero", "waiting", "home-coach"]);
  });

  it("lists what a coach has due, each with its action", () => {
    const view = render({ coachSections: [jordan] });
    expect(view.getByText(/From Jordan/)).toBeTruthy();
    expect(view.getByText(/2 due today/)).toBeTruthy();
    expect(view.getByText("Due today · 6 questions")).toBeTruthy();
    fireEvent.press(view.getByLabelText("Fill in Weekly check-in"));
    expect(view.props.onFillInForm).toHaveBeenCalledWith("f1");
    fireEvent.press(view.getByText("Accept"));
    expect(view.props.onAnswerSession).toHaveBeenLastCalledWith(
      "s1",
      "accepted",
    );
    fireEvent.press(view.getByText("Decline"));
    expect(view.props.onAnswerSession).toHaveBeenLastCalledWith(
      "s1",
      "declined",
    );
    fireEvent.press(view.getByText("Your plan ›"));
    expect(view.props.onOpenPlan).toHaveBeenCalledWith("rel-1");
    expect(rawTextOutsideText(view)).toEqual([]);
  });

  it("shows the answer given, and offers only the other one", () => {
    const accepted = render({
      coachSections: [withSession({ answer: "accepted" })],
    });
    expect(
      accepted.getByText("Accepted · In person · Lower Body B"),
    ).toBeTruthy();
    expect(accepted.queryByText("Accept")).toBeNull();
    fireEvent.press(accepted.getByText("Can't make it"));
    expect(accepted.props.onAnswerSession).toHaveBeenCalledWith(
      "s1",
      "declined",
    );
    accepted.unmount();

    const declined = render({
      coachSections: [withSession({ answer: "declined" })],
    });
    expect(declined.queryByText("Decline")).toBeNull();
    expect(declined.getByText("Accept")).toBeTruthy();
  });

  it("offers no answer once a session is cancelled or has started", () => {
    const cancelled = render({
      coachSections: [withSession({ cancelled: true })],
    });
    expect(
      cancelled.getByText("Cancelled · In person · Lower Body B"),
    ).toBeTruthy();
    expect(cancelled.queryByText("Accept")).toBeNull();
    cancelled.unmount();
    const started = render({
      coachSections: [withSession({ canAnswer: false })],
    });
    expect(started.queryByText("Accept")).toBeNull();
    expect(started.queryByText("Decline")).toBeNull();
  });

  it("shows one row that opens the plan when nothing is due", () => {
    const view = render({
      coachSections: [
        {
          ...jordan,
          due: null,
          items: [],
          next: "Next in your plan: Lower Body B",
        },
      ],
    });
    expect(view.getByText("Nothing due today")).toBeTruthy();
    expect(view.getByText("Next in your plan: Lower Body B")).toBeTruthy();
    expect(view.getByText("JR")).toBeTruthy();
    // One link, in the row; the heading has none.
    expect(view.getAllByText("Your plan ›")).toHaveLength(1);
    fireEvent.press(view.getByText("Your plan ›"));
    expect(view.props.onOpenPlan).toHaveBeenCalledWith("rel-1");
  });

  it("marks a coach's workouts with the violet pill, never the others", () => {
    const { getAllByText } = render({
      workouts: [
        {
          id: "w1",
          title: "Lower Body B",
          mins: 50,
          sub: "Next in Strength block · 3 exercises",
          chips: [],
          coachAssigned: true,
        },
        { id: "w2", title: "Push A", mins: 55, sub: "", chips: ["Most used"] },
      ],
    });
    expect(getAllByText("Coach assigned")).toHaveLength(1);
    expect(getAllByText("Most used")).toHaveLength(1);
  });
});

it("PER-254: draws Waiting for you under the rings and above Workouts", () => {
  const r = render({ waitingForYou: <Text>waiting-section</Text> });
  const drawn = r.UNSAFE_root.findAll((n) => typeof n.type === "string");
  const at = (text: string) =>
    drawn.findIndex(
      (n) => n.props.testID === text || n.props.children === text,
    );
  expect(at("waiting-section")).toBeGreaterThan(at("home-hero"));
  expect(at("waiting-section")).toBeLessThan(at("home-workouts"));
});
