import { fireEvent } from "@testing-library/react-native";
import { ScrollView, Text } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  ClientDetailPresenter,
  type ClientDetailProps,
} from "../ClientDetailPresenter";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { ActiveProgramme } from "@/domain/models/progress";

const PROGRAMME: ActiveProgramme = {
  assignmentId: "a-1",
  programId: "p-1",
  name: "Hypertrophy 8wk",
  week: 2,
  totalWeeks: 8,
  endDate: null,
  startDate: "2026-06-01",
};

function fullDetail(over: Partial<ClientDetail> = {}): ClientDetail {
  return {
    client: {
      id: "c-1",
      name: "Marcus Reid",
      initials: "MR",
      avatarUrl: null,
      status: "active",
      ageYears: 32,
      heightCm: 178,
      preferredUnits: null,
    },
    adherence: {
      overall: 64,
      band: "atRisk",
      categories: [
        {
          label: "Workouts completed",
          pct: 64,
          sub: "Last 28 days",
          available: true,
        },
        {
          label: "Calorie target",
          pct: 76,
          sub: "Days within ±10% this week",
          available: true,
        },
        {
          label: "Protein target",
          pct: null,
          sub: "Available with Fuel",
          available: false,
        },
        {
          label: "Check-ins",
          pct: null,
          sub: "Available with habits",
          available: false,
        },
        {
          label: "Sleep",
          pct: null,
          sub: "Available with Health",
          available: false,
        },
      ],
    },
    prs: [],
    volume: {
      weekKg: 14200,
      daily: [
        { date: "2026-07-06", volumeKg: 4000 },
        { date: "2026-07-07", volumeKg: 0 },
        { date: "2026-07-08", volumeKg: 6000 },
      ],
    },
    calorieHit: {
      targetKcal: 2400,
      daysHit: 5,
      daysLogged: 7,
      todayKcal: 1800,
      todayRemainingKcal: 600,
    },
    goal: {
      id: "g-1",
      title: "Add 4 kg lean mass",
      unit: "kg",
      targetDate: "2026-10-01",
      assignedByCoach: true,
      weight: { startKg: 76.1, nowKg: 78.2, targetKg: 80 },
      pct: 0.42,
    },
    habits: null,
    aiSummary: {
      summary: null,
      coversDate: null,
      generatedAt: null,
      canManualRefresh: false,
    },
    thisWeek: {
      workoutsCompleted: 4,
      workoutsPlanned: 5,
      volumeKg: 14200,
      prs: 1,
      checkIns: 6,
    },
    recentSessions: [],
    notes: [
      {
        id: "n-1",
        noteType: "general",
        title: "",
        content: "Knee felt off Tuesday — swap heavy squat for leg press.",
        createdAt: "2026-07-01T09:00:00.000Z",
      },
    ],
    ...over,
  };
}

function render(over: Partial<ClientDetailProps> = {}) {
  const props: ClientDetailProps = {
    detail: fullDetail(),
    clientName: "Marcus Reid",
    bodyTrend: {
      weight: { current: 78.2, delta: -0.8, series: [79, 78.2], unit: "kg" },
      bodyFat: { current: 20.4, delta: -0.6, series: [21, 20.4] },
    },
    activeProgramme: PROGRAMME,
    assignments: [],
    isLoading: false,
    isRefreshing: false,
    error: null,
    onRefresh: jest.fn(),
    onBack: jest.fn(),
    onLogWeight: jest.fn(),
    onManageHabits: jest.fn(),
    onAssignWorkout: jest.fn(),
    onEditTargets: jest.fn(),
    onAssignGoal: jest.fn(),
    onSendBrief: jest.fn(),
    onSwapWorkout: jest.fn(),
    onStartSession: jest.fn(),
    onEditGoal: jest.fn(),
    onOpenProgramme: jest.fn(),
    onAssignProgramme: jest.fn(),
    onAddNote: jest.fn(),
    onEditNote: jest.fn(),
    isGeneratingSummary: false,
    online: true,
    onRegenerateSummary: jest.fn(),
    onRemoveClient: jest.fn(),
    ...over,
  };
  return { props, ...renderWithTheme(<ClientDetailPresenter {...props} />) };
}

const EMPTY_TREND: ClientDetailProps["bodyTrend"] = {
  weight: { current: null, delta: 0, series: [], unit: "kg" },
  bodyFat: { current: null, delta: 0, series: [] },
};

describe("ClientDetailPresenter — loader / error", () => {
  it("shows the loader when loading with no data", () => {
    const { getByTestId } = render({ detail: null, isLoading: true });
    expect(getByTestId("client-detail-loader")).toBeTruthy();
  });

  it("shows the error state when errored with no data", () => {
    const { getByTestId, props } = render({
      detail: null,
      isLoading: false,
      error: { kind: "api", code: "server", message: "boom" },
    });
    const errorState = getByTestId("client-detail-error-state");
    expect(errorState).toBeTruthy();
    fireEvent(errorState, "layout");
    expect(props.onRefresh).toBeDefined();
  });
});

describe("ClientDetailPresenter — header", () => {
  it("renders name, meta (age · height · programme), and pills", () => {
    const { getByTestId, getByText } = render();
    expect(getByTestId("client-detail-name")).toBeTruthy();
    expect(getByText("Marcus Reid")).toBeTruthy();
    expect(getByText("Age 32 · 178 cm · Hypertrophy 8wk")).toBeTruthy();
    expect(getByTestId("client-detail-week-pill")).toBeTruthy();
    // 5 planned − 4 completed = 1 missed.
    expect(getByTestId("client-detail-missed-pill")).toBeTruthy();
  });

  it("hides null meta segments", () => {
    const detail = fullDetail();
    detail.client.ageYears = null;
    detail.client.heightCm = null;
    const { getByTestId, getAllByText } = render({
      detail,
      activeProgramme: PROGRAMME,
    });
    // Meta shows only the programme (age/height dropped); the name also
    // appears in the LiveSessionCTA + ProgrammeCard, so assert via the meta
    // node's text directly.
    expect(
      (getByTestId("client-detail-meta").children as string[]).join(""),
    ).toBe("Hypertrophy 8wk");
    expect(getAllByText("Hypertrophy 8wk").length).toBeGreaterThanOrEqual(1);
  });

  it("fires onBack", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("client-detail-back"));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  // Spec 25 coach↔client offboarding AC-4.1 — the "More" kebab was dead
  // (no onPress) before this slice; the container owns the confirm +
  // mutation, this presenter just needs to fire the callback on tap.
  it("fires onRemoveClient from the More kebab", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("client-detail-more"));
    expect(props.onRemoveClient).toHaveBeenCalledTimes(1);
  });

  // PER-144 part 2: the C4c header calendar button, only when wired.
  it("shows the Schedule button only when it can open the sheet", () => {
    const onSchedule = jest.fn();
    const { getByTestId } = render({ onSchedule });
    fireEvent.press(getByTestId("client-detail-schedule"));
    expect(onSchedule).toHaveBeenCalledTimes(1);
    expect(render().queryByTestId("client-detail-schedule")).toBeNull();
  });
});

describe("ClientDetailPresenter — LiveSessionCTA (display-only)", () => {
  it("shows the current programme + week when a programme is active", () => {
    const { getByTestId, getByText } = render();
    expect(getByTestId("client-detail-live-session-workout")).toBeTruthy();
    expect(getByText("Week 2 of 8")).toBeTruthy();
  });

  it("shows the empty state when no programme", () => {
    const { getByTestId } = render({ activeProgramme: null });
    expect(getByTestId("client-detail-live-session-empty")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — QuickActionsRow", () => {
  it("wires Assign / Macros / Goals / Brief (Schedule hidden)", () => {
    const { getByTestId, queryByTestId, props } = render();
    fireEvent.press(getByTestId("quick-action-assign"));
    fireEvent.press(getByTestId("quick-action-macros"));
    fireEvent.press(getByTestId("quick-action-goals"));
    fireEvent.press(getByTestId("quick-action-brief"));
    expect(props.onAssignWorkout).toHaveBeenCalled();
    expect(props.onEditTargets).toHaveBeenCalled();
    expect(props.onAssignGoal).toHaveBeenCalled();
    expect(props.onSendBrief).toHaveBeenCalled();
    expect(queryByTestId("quick-action-schedule")).toBeNull();
    // Create-and-assign was removed (Workout Authoring v2 revision) — no
    // fourth quick action remains for it.
    expect(queryByTestId("quick-action-create-assign")).toBeNull();
  });
});

describe("ClientDetailPresenter — UpcomingSessionsCard (M18)", () => {
  const ASSIGNMENTS = [
    {
      assignmentId: "wa-1",
      workoutId: "w-1",
      name: "Push Day",
      estimatedDurationMinutes: 45,
      dueDate: "2026-07-12",
      status: "assigned" as const,
      isProgrammeOccurrence: true,
      occurrenceIndex: 2,
      isSwapped: true,
    },
  ];

  it("is absent when there are no open assignments", () => {
    const { queryByTestId } = render({ assignments: [] });
    expect(queryByTestId("client-detail-upcoming-sessions")).toBeNull();
  });

  it("renders a row per assignment with a swapped pill + wires Swap", () => {
    const { getByTestId, props } = render({ assignments: ASSIGNMENTS });
    expect(getByTestId("client-detail-upcoming-sessions")).toBeTruthy();
    expect(getByTestId("upcoming-session-wa-1")).toBeTruthy();
    expect(getByTestId("upcoming-swapped-wa-1")).toBeTruthy();
    fireEvent.press(getByTestId("upcoming-swap-wa-1"));
    expect(props.onSwapWorkout).toHaveBeenCalledWith(ASSIGNMENTS[0]);
  });

  it("wires the per-row Start action (M18 Start-live)", () => {
    const { getByTestId, props } = render({ assignments: ASSIGNMENTS });
    fireEvent.press(getByTestId("upcoming-start-wa-1"));
    expect(props.onStartSession).toHaveBeenCalledWith(ASSIGNMENTS[0]);
  });
});

describe("ClientDetailPresenter — AISummaryCard", () => {
  const withSummary = (over: Partial<ClientDetail["aiSummary"]> = {}) =>
    fullDetail({
      aiSummary: {
        summary: "Solid week — hit calories 5/7 days. Focus: sleep.",
        coversDate: "2026-07-07",
        generatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
        canManualRefresh: true,
        ...over,
      },
    });

  it("empty state (no cached summary, online) — no Regenerate button yet", () => {
    const { getByTestId, queryByTestId } = render();
    expect(getByTestId("client-detail-ai-summary-empty")).toBeTruthy();
    // Nothing to regenerate until a summary exists.
    expect(queryByTestId("client-detail-ai-regenerate")).toBeNull();
  });

  it("offline empty state prompts to connect", () => {
    const { getByTestId } = render({ online: false });
    expect(
      getByTestId("client-detail-ai-summary-empty").props.children,
    ).toContain("Connect to the internet");
  });

  it("generating state shows the spinner copy", () => {
    const { getByTestId, queryByTestId } = render({
      isGeneratingSummary: true,
    });
    expect(getByTestId("client-detail-ai-summary-generating")).toBeTruthy();
    expect(queryByTestId("client-detail-ai-summary-empty")).toBeNull();
  });

  it("loaded state renders the summary text + 'Updated …' + an enabled Regenerate", () => {
    const { getByTestId, props } = render({ detail: withSummary() });
    expect(
      getByTestId("client-detail-ai-summary-text").props.children,
    ).toContain("Solid week");
    expect(getByTestId("client-detail-ai-summary-updated")).toBeTruthy();
    const btn = getByTestId("client-detail-ai-regenerate");
    expect(btn.props.accessibilityState).toMatchObject({ disabled: false });
    fireEvent.press(btn);
    expect(props.onRegenerateSummary).toHaveBeenCalledTimes(1);
  });

  it("loaded + refresh spent → Regenerate disabled, reads 'Next update tomorrow'", () => {
    const { getByTestId, getByText } = render({
      detail: withSummary({ canManualRefresh: false }),
    });
    expect(
      getByTestId("client-detail-ai-regenerate").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(getByText("Next update tomorrow")).toBeTruthy();
  });

  it("loaded but offline → Regenerate disabled even if the server would allow it", () => {
    const { getByTestId } = render({
      detail: withSummary({ canManualRefresh: true }),
      online: false,
    });
    expect(
      getByTestId("client-detail-ai-regenerate").props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });
});

describe("ClientDetailPresenter — GoalCard", () => {
  it("renders the goal with coach attribution + edit pencil when assignedByCoach", () => {
    const { getByTestId, getByText, props } = render();
    expect(getByText("Add 4 kg lean mass")).toBeTruthy();
    expect(getByTestId("client-detail-goal-attribution")).toBeTruthy();
    fireEvent.press(getByTestId("client-detail-goal-edit"));
    expect(props.onEditGoal).toHaveBeenCalledTimes(1);
  });

  it("shows the goal's start / now / target in the coach's lb preference (PER-98)", () => {
    const { getByText, queryByText } = render({ weightUnit: "lb" });
    // 76.1 / 78.2 / 80 kg.
    expect(getByText("167.8 lb")).toBeTruthy();
    expect(getByText("172.4 lb")).toBeTruthy();
    expect(getByText("176.4 lb")).toBeTruthy();
    expect(queryByText("80 kg")).toBeNull();
  });

  it("shows the goal in kg by default", () => {
    const { getByText } = render();
    expect(getByText("76.1 kg")).toBeTruthy();
    expect(getByText("80 kg")).toBeTruthy();
  });

  it("hides the edit pencil + attribution for a self-set goal", () => {
    const detail = fullDetail();
    detail.goal = { ...detail.goal!, assignedByCoach: false };
    const { queryByTestId } = render({ detail });
    expect(queryByTestId("client-detail-goal-edit")).toBeNull();
    expect(queryByTestId("client-detail-goal-attribution")).toBeNull();
  });

  it("is hidden entirely when there is no goal", () => {
    const { queryByTestId } = render({ detail: fullDetail({ goal: null }) });
    expect(queryByTestId("client-detail-goal")).toBeNull();
  });
});

describe("ClientDetailPresenter — Body trend (kept from #146)", () => {
  it("renders the trend + Log-weight CTA", () => {
    const { getByTestId, props } = render();
    expect(getByTestId("client-detail-body-trend")).toBeTruthy();
    fireEvent.press(getByTestId("client-detail-log-weight"));
    expect(props.onLogWeight).toHaveBeenCalledTimes(1);
  });

  it("shows the empty hint when no measurements", () => {
    const { getByTestId } = render({ bodyTrend: EMPTY_TREND });
    expect(getByTestId("client-detail-body-empty")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — TargetsCard", () => {
  it("renders the calorie target; 'Edit all' edits the habit set", () => {
    const { getByTestId, getByText, props } = render();
    expect(getByTestId("client-detail-targets")).toBeTruthy();
    expect(getByText("2400")).toBeTruthy();
    // "Edit all" aligns to the habit set (habits ARE the client's targets).
    fireEvent.press(getByTestId("client-detail-targets-edit"));
    expect(props.onManageHabits).toHaveBeenCalledTimes(1);
  });

  it("tapping the calorie row opens the calorie-target editor", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("client-detail-target-calories"));
    expect(props.onEditTargets).toHaveBeenCalledTimes(1);
  });

  it("shows '—' for calories when no target set", () => {
    const { getByTestId } = render({
      detail: fullDetail({ calorieHit: null }),
    });
    expect(getByTestId("client-detail-target-calories")).toBeTruthy();
  });

  it("renders the client's habits as their daily targets", () => {
    const { getByTestId, getByText } = render({
      detail: fullDetail({
        habits: {
          collectionStreak: 3,
          collectionSatisfied: false,
          habits: [
            {
              goalId: "h-water",
              label: "Water",
              category: "water",
              met: true,
              pct: 1,
              targetValue: 2,
              unit: "l",
            },
            {
              goalId: "h-steps",
              label: "Steps",
              category: "steps",
              met: false,
              pct: 0.6,
              targetValue: 8000,
              unit: "steps",
            },
          ],
        },
      }),
    });
    expect(getByTestId("client-detail-target-habit-h-water")).toBeTruthy();
    expect(getByTestId("client-detail-target-habit-h-steps")).toBeTruthy();
    // A not-yet-met habit shows its progress %.
    expect(getByText("60%")).toBeTruthy();
    // Target values are displayed alongside the label.
    expect(getByText("8000 steps")).toBeTruthy();
    expect(getByText("2 l")).toBeTruthy();
  });

  it("shows the empty-habits hint when no habits are configured", () => {
    const { getByTestId } = render({
      detail: fullDetail({ habits: null }),
    });
    expect(getByTestId("client-detail-targets-empty")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — AdherenceBreakdown", () => {
  it("renders overall + band + lit/available categories", () => {
    const { getByTestId } = render();
    expect(getByTestId("client-detail-adherence-overall")).toBeTruthy();
    expect(
      getByTestId("client-detail-adherence-cat-workouts-completed"),
    ).toBeTruthy();
    expect(
      getByTestId("client-detail-adherence-cat-calorie-target"),
    ).toBeTruthy();
  });

  it("shows the 'Not enough data yet' empty state for a brand-new client", () => {
    const { getByTestId } = render({
      detail: fullDetail({
        adherence: { overall: null, band: null, categories: [] },
      }),
    });
    expect(getByTestId("client-detail-adherence-empty")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — ProgrammeCard + habits entry", () => {
  it("renders the programme card + assign-workout when a programme is active", () => {
    const { getByTestId, props } = render();
    expect(getByTestId("client-detail-programme-card")).toBeTruthy();
    fireEvent.press(getByTestId("client-detail-programme-card-pressable"));
    expect(props.onOpenProgramme).toHaveBeenCalledTimes(1);
  });

  it("shows assign CTAs when no programme", () => {
    const { getByTestId, props } = render({ activeProgramme: null });
    fireEvent.press(getByTestId("client-detail-assign-programme"));
    expect(props.onAssignProgramme).toHaveBeenCalledTimes(1);
  });
});

describe("ClientDetailPresenter — CoachNotesCard", () => {
  it("renders the notes list + an ENABLED add button that fires onAddNote", () => {
    const { getByTestId, props } = render();
    expect(getByTestId("client-detail-note-n-1")).toBeTruthy();
    const add = getByTestId("client-detail-notes-add");
    expect(add.props.accessibilityState).toMatchObject({ disabled: false });
    fireEvent.press(add);
    expect(props.onAddNote).toHaveBeenCalledTimes(1);
  });

  it("tapping a note fires onEditNote with that note", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("client-detail-note-n-1"));
    expect(props.onEditNote).toHaveBeenCalledTimes(1);
    expect(props.onEditNote).toHaveBeenCalledWith(
      expect.objectContaining({ id: "n-1" }),
    );
  });

  it("shows the empty state with no notes", () => {
    const { getByTestId } = render({ detail: fullDetail({ notes: [] }) });
    expect(getByTestId("client-detail-notes-empty")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — helper edge cases", () => {
  it("falls back to route-param initials before the aggregate lands", () => {
    const { getByTestId } = render({ detail: null, clientName: "Sky" });
    // Loader shows when isLoading — but here isLoading=false + detail=null,
    // so the header renders with the fallback name.
    expect(getByTestId("client-detail-name")).toBeTruthy();
  });

  it("handles NaN note dates without crashing", () => {
    const detail = fullDetail({
      notes: [
        {
          id: "n-bad",
          noteType: "general",
          title: "Kept",
          content: "body",
          createdAt: "not-a-date",
        },
      ],
    });
    const { getByTestId } = render({ detail });
    expect(getByTestId("client-detail-note-n-bad")).toBeTruthy();
  });

  it("renders a single-word client name (initials fallback path)", () => {
    const { getByText } = render({ detail: null, clientName: "Cher" });
    expect(getByText("Cher")).toBeTruthy();
  });

  // QA-15 (device-QA batch, BRIEF-7): an empty name (onboarding hasn't set
  // one yet) must fall back to "New client", not render blank.
  it("falls back to 'New client' when the aggregate's name is empty", () => {
    const detail = fullDetail();
    detail.client.name = "";
    const { getByText } = render({ detail, clientName: "" });
    expect(getByText("New client")).toBeTruthy();
  });

  it("hides the missed pill when planned == completed (missed 0)", () => {
    const detail = fullDetail({
      thisWeek: {
        workoutsCompleted: 5,
        workoutsPlanned: 5,
        volumeKg: 14200,
        prs: 1,
        checkIns: 6,
      },
    });
    const { queryByTestId } = render({ detail });
    expect(queryByTestId("client-detail-missed-pill")).toBeNull();
  });

  it("hides the missed + week pills entirely when there's no programme / plan", () => {
    const detail = fullDetail({
      thisWeek: {
        workoutsCompleted: 2,
        workoutsPlanned: null,
        volumeKg: null,
        prs: 0,
        checkIns: null,
      },
    });
    const { queryByTestId } = render({ detail, activeProgramme: null });
    expect(queryByTestId("client-detail-missed-pill")).toBeNull();
    expect(queryByTestId("client-detail-week-pill")).toBeNull();
  });

  it("renders a goal weight axis with a null unit (defaults to kg) + no pct bar", () => {
    const detail = fullDetail({
      goal: {
        id: "g-2",
        title: "Maintain",
        unit: null,
        targetDate: null,
        assignedByCoach: false,
        weight: { startKg: null, nowKg: null, targetKg: null },
        pct: null,
      },
    });
    const { getByTestId, queryByTestId } = render({ detail });
    expect(getByTestId("client-detail-goal-title")).toBeTruthy();
    // pct null → no progress bar.
    expect(queryByTestId("client-detail-goal-bar")).toBeNull();
  });

  it("hides the header week pill + shows 'Week 2' in the CTA when totalWeeks is null", () => {
    const { queryByTestId, getByText } = render({
      activeProgramme: { ...PROGRAMME, totalWeeks: null },
    });
    // Week pill needs both week + totalWeeks; hidden here.
    expect(queryByTestId("client-detail-week-pill")).toBeNull();
    // LiveSessionCTA falls back to "Week N" without the total.
    expect(getByText("Week 2")).toBeTruthy();
  });
});

/** testIDs in render order (depth-first over the rendered tree). */
function testIdsInOrder(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    node.forEach((n) => testIdsInOrder(n, out));
  } else if (node && typeof node === "object") {
    const n = node as { props?: { testID?: string }; children?: unknown };
    if (n.props?.testID) out.push(n.props.testID);
    testIdsInOrder(n.children, out);
  }
  return out;
}

describe("ClientDetailPresenter — C3 Overview frame (PER-151)", () => {
  const SECTIONS = [
    "client-detail-live-session",
    "client-detail-quick-actions",
    "slot-this-week",
    "client-detail-ai-summary",
    "slot-last-7-days",
    "slot-muscles",
    "client-detail-programme",
    "client-detail-goal",
    "client-detail-body",
    "client-detail-targets",
    "client-detail-adherence",
    "slot-check-in",
    "slot-photos",
    "client-detail-notes",
  ];

  it("lays the Overview out in the canvas order, with today's data in place", () => {
    const { toJSON, getByText } = render();
    const ids = testIdsInOrder(toJSON()).filter((id) => SECTIONS.includes(id));
    expect(ids).toEqual(SECTIONS);
    expect(
      getByText("In development (PER-127). Not in this build yet."),
    ).toBeTruthy();
    expect(
      getByText("In development (PER-142). Not in this build yet."),
    ).toBeTruthy();
    // Existing data still shows (goal, notes).
    expect(getByText("Add 4 kg lean mass")).toBeTruthy();
    expect(
      getByText("Knee felt off Tuesday — swap heavy squat for leg press."),
    ).toBeTruthy();
  });

  it("filled slots replace their placeholders, the AI summary card included", () => {
    const { getByText, queryByTestId } = render({
      overviewSlots: {
        thisWeek: <Text>band from PER-127</Text>,
        aiSummary: <Text>grid from PER-128</Text>,
        lastSevenDays: <Text>week strip</Text>,
        muscles: <Text>map from PER-142</Text>,
        checkIn: <Text>latest check-in</Text>,
        photos: <Text>latest photos</Text>,
      },
    });
    for (const t of [
      "band from PER-127",
      "grid from PER-128",
      "week strip",
      "map from PER-142",
      "latest check-in",
      "latest photos",
    ]) {
      expect(getByText(t)).toBeTruthy();
    }
    for (const id of [
      "slot-this-week",
      "client-detail-ai-summary",
      "slot-last-7-days",
      "slot-muscles",
      "slot-check-in",
      "slot-photos",
    ]) {
      expect(queryByTestId(id)).toBeNull();
    }
  });

  it("the check-in and photos sections link to their tabs", () => {
    const onOpenTab = jest.fn();
    const { getByTestId } = render({ onOpenTab });
    fireEvent.press(getByTestId("slot-check-in-link"));
    expect(onOpenTab).toHaveBeenLastCalledWith("check-ins");
    fireEvent.press(getByTestId("slot-photos-link"));
    expect(onOpenTab).toHaveBeenLastCalledWith("photos");
  });

  it("a section link scrolls the page back to the top", () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const { getByTestId } = render({ onOpenTab: jest.fn() });
      // Other scrollers on the page settle on mount; only the press counts.
      scrollTo.mockClear();
      fireEvent.press(getByTestId("slot-check-in-link"));
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
      scrollTo.mockClear();
      fireEvent.press(getByTestId("slot-photos-link"));
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("without a tab handler the sections have no link", () => {
    const { queryByTestId } = render();
    expect(queryByTestId("slot-check-in-link")).toBeNull();
    expect(queryByTestId("slot-photos-link")).toBeNull();
  });

  it("offline, the frame still renders from the cached detail", () => {
    const { getByTestId } = render({ online: false });
    expect(getByTestId("client-overview")).toBeTruthy();
    expect(getByTestId("slot-muscles")).toBeTruthy();
    expect(getByTestId("client-detail-ai-summary")).toBeTruthy();
  });

  it("another tab's body replaces the Overview frame", () => {
    const { queryByTestId, getByText } = render({
      tabBody: <Text>training tab</Text>,
    });
    expect(getByText("training tab")).toBeTruthy();
    expect(queryByTestId("client-overview")).toBeNull();
  });
});
