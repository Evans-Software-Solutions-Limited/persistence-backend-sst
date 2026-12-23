import { act, fireEvent } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import {
  ClientDetailPresenter,
  initialsOf,
  type ClientDetailProps,
} from "../ClientDetailPresenter";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { NutritionPlan } from "@/domain/models/nutritionPlans";
import { FormPickerSheetPresenter } from "@/ui/presenters/coachForms/ClientSetupSheetPresenter";
import { PlanOpenedSheetPresenter } from "@/ui/presenters/coachMealPlans/PlanOpenedSheetPresenter";
import { AddResourcesSheetPresenter } from "@/ui/presenters/coachResources/AddResourcesSheetPresenter";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { Last7Days } from "@/domain/models/adherence";
import type {
  PlanLineView,
  WeightView,
} from "@/domain/services/coachClientOverview.service";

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

const PLAN_FIXTURE: NutritionPlan = {
  id: "plan-1",
  ownerId: "coach-1",
  name: "Lean bulk",
  notes: null,
  source: "coach",
  sourcePlanId: null,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
  totals: { kcal: 2400, proteinG: 180, carbsG: 260, fatG: 70 },
  meals: [],
};

const PLAN: PlanLineView = {
  name: "Hypertrophy 8wk",
  sub: "Week 2 of 8 · + Mobility",
  count: 2,
};

const WEIGHT: WeightView = {
  heading: "Weight · 78.2 kg, −0.8",
  spark: {
    path: "M4.0 60.0 L358.0 11.0",
    last: { x: 358, y: 11 },
    targetY: 30,
    targetLabel: "Target 80",
    from: "1 Jul",
    to: "8 Jul",
    label: "Weight from 79 kg on 1 Jul to 78.2 kg on 8 Jul, target 80 kg",
  },
};

const CALORIES: NonNullable<Last7Days["calories"]> = {
  from: "2026-07-02",
  to: "2026-07-08",
  daysOnTarget: 1,
  daysCounted: 2,
  daysNotLogged: 1,
  perDay: [
    { date: "2026-07-06", kcal: 2400, targetKcal: 2400, result: "on" },
    { date: "2026-07-07", kcal: 1700, targetKcal: 2400, result: "under" },
    { date: "2026-07-08", kcal: null, targetKcal: 2400, result: "notLogged" },
  ],
};

function render(over: Partial<ClientDetailProps> = {}) {
  const props: ClientDetailProps = {
    detail: fullDetail({
      last7Days: { training: null, calories: CALORIES },
    }),
    clientName: "Marcus Reid",
    activeProgramme: PROGRAMME,
    planLine: PLAN,
    weight: WEIGHT,
    isLoading: false,
    isRefreshing: false,
    error: null,
    onRefresh: jest.fn(),
    onBack: jest.fn(),
    onAssignWorkout: jest.fn(),
    onEditTargets: jest.fn(),
    onAssignGoal: jest.fn(),
    onSendBrief: jest.fn(),
    onAssignProgramme: jest.fn(),
    onRemoveClient: jest.fn(),
    ...over,
  };
  return { props, ...renderWithTheme(<ClientDetailPresenter {...props} />) };
}

/** Every rendered string, so a stray figure can't hide anywhere. */
function allText(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string") out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => allText(n, out));
  else if (node && typeof node === "object") {
    allText((node as { children?: unknown }).children, out);
  }
  return out;
}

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

describe("ClientDetailPresenter — loader / error", () => {
  it("shows the loader when loading with no data", () => {
    const view = render({ detail: null, isLoading: true });
    expect(view.getByTestId("client-detail-loader")).toBeTruthy();
    expect(rawTextOutsideText(view)).toEqual([]);
  });

  it("shows the error state when errored with no data", () => {
    const { getByTestId } = render({
      detail: null,
      isLoading: false,
      error: { kind: "api", code: "server", message: "boom" },
    });
    expect(getByTestId("client-detail-error-state")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — header", () => {
  it("C3b: meta '32 · 178 cm', the Training pill and WK, from the page alone", () => {
    const { getByTestId, getByText, queryByTestId } = render();
    expect(getByText("Marcus Reid")).toBeTruthy();
    expect(getByTestId("client-header-full")).toBeTruthy();
    // No trend or roster row here: the goal's "now" weight is the weight.
    expect(getByTestId("client-detail-meta").props.children).toBe(
      "32 · 178 cm · 78.2 kg",
    );
    // Training this week only: 4 of 5 planned, not yet met (grey).
    expect(getByTestId("client-detail-pill-training")).toBeTruthy();
    expect(getByText("4 of 5")).toBeTruthy();
    expect(getByText("WK 2/8")).toBeTruthy();
    expect(queryByTestId("client-detail-pill-delivery")).toBeNull();
    // The old "N missed" pill is gone.
    expect(queryByTestId("client-detail-missed-pill")).toBeNull();
  });

  it("C3b: the container's header view is shown as given", () => {
    const { getByTestId, getByText } = render({
      header: {
        meta: "27 · 181 cm · 82.4 kg · active 2h ago",
        compact: "Lean bulk · wk 6/12 · 82.4 kg",
        pills: [
          { key: "training", text: "4 of 4", tone: "success" },
          { key: "week", text: "WK 6/12", tone: "trainer" },
          { key: "delivery", text: "In person", tone: "info" },
        ],
      },
    });
    expect(getByTestId("client-detail-meta").props.children).toBe(
      "27 · 181 cm · 82.4 kg · active 2h ago",
    );
    expect(getByText("4 of 4")).toBeTruthy();
    expect(getByText("In person")).toBeTruthy();
    expect(
      StyleSheet.flatten(getByTestId("client-detail-pill-training").props.style)
        .backgroundColor,
    ).toBe("rgba(52,211,153,0.12)");
  });

  it("C3b: Schedule, Message and a chevron-down More on Overview", () => {
    const onMessage = jest.fn();
    const onSchedule = jest.fn();
    const { getByTestId, getByLabelText, props } = render({
      onMessage,
      onSchedule,
    });
    expect(getByLabelText("More: remove client")).toBeTruthy();
    expect(getByLabelText("Message Marcus")).toBeTruthy();
    fireEvent.press(getByTestId("client-detail-message"));
    fireEvent.press(getByTestId("client-detail-schedule"));
    fireEvent.press(getByTestId("client-detail-more"));
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onSchedule).toHaveBeenCalledTimes(1);
    expect(props.onRemoveClient).toHaveBeenCalledTimes(1);
  });

  it("C3.xb: another tab shows the compact header with Message only", () => {
    const onSchedule = jest.fn();
    const { getByTestId, queryByTestId } = render({
      onSchedule,
      tabBody: <Text>Training body</Text>,
      header: {
        meta: "27 · 181 cm",
        compact: "Lean bulk · wk 6/12 · 82.4 kg",
        pills: [{ key: "week", text: "WK 6/12", tone: "trainer" }],
      },
    });
    expect(getByTestId("client-header-compact")).toBeTruthy();
    expect(getByTestId("client-detail-compact-line").props.children).toBe(
      "Lean bulk · wk 6/12 · 82.4 kg",
    );
    expect(getByTestId("client-detail-message")).toBeTruthy();
    expect(queryByTestId("client-detail-schedule")).toBeNull();
    expect(queryByTestId("client-detail-more")).toBeNull();
    expect(queryByTestId("client-detail-meta")).toBeNull();
    expect(queryByTestId("client-detail-pills")).toBeNull();
  });

  it("C3.xb: an empty compact line and an empty meta are left out", () => {
    const empty = { meta: "", compact: "", pills: [] };
    const compact = render({ tabBody: <Text>x</Text>, header: empty });
    expect(compact.queryByTestId("client-detail-compact-line")).toBeNull();
    compact.unmount();
    const full = render({ header: empty });
    expect(full.queryByTestId("client-detail-meta")).toBeNull();
    expect(full.queryByTestId("client-detail-pills")).toBeNull();
  });

  it("fires onBack and onRemoveClient", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("client-detail-back"));
    fireEvent.press(getByTestId("client-detail-more"));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    expect(props.onRemoveClient).toHaveBeenCalledTimes(1);
  });

  it("shows the Schedule button only when it can open the sheet", () => {
    const onSchedule = jest.fn();
    const { getByTestId } = render({ onSchedule });
    fireEvent.press(getByTestId("client-detail-schedule"));
    expect(onSchedule).toHaveBeenCalledTimes(1);
    expect(render().queryByTestId("client-detail-schedule")).toBeNull();
  });

  it("hides the WK pill when totalWeeks is null, and Training with no plan", () => {
    const noPlan = fullDetail({
      thisWeek: {
        workoutsCompleted: 2,
        workoutsPlanned: null,
        volumeKg: null,
        prs: 0,
        checkIns: null,
      },
    });
    const r = render({
      detail: noPlan,
      activeProgramme: { ...PROGRAMME, totalWeeks: null },
    });
    expect(r.queryByTestId("client-detail-pill-week")).toBeNull();
    expect(r.queryByTestId("client-detail-pill-training")).toBeNull();
  });

  it("falls back to the roster name, then 'New client'", () => {
    const blank = fullDetail();
    blank.client = { ...blank.client, name: "", initials: "" };
    const named = render({ detail: blank, clientName: "Sam Patel" });
    expect(named.getByTestId("client-detail-name").props.children).toBe(
      "Sam Patel",
    );
    expect(named.getByText("SP")).toBeTruthy();
    named.unmount();
    const nameless = render({ detail: blank, clientName: "" });
    expect(nameless.getByText("New client")).toBeTruthy();
    expect(nameless.getByText("?")).toBeTruthy();
    nameless.unmount();
    const single = render({ detail: null, clientName: "Cher" });
    expect(single.getByText("Cher")).toBeTruthy();
  });

  it("initialsOf: two names, one name, none", () => {
    expect(initialsOf("Marcus Reid")).toBe("MR");
    expect(initialsOf("Cher")).toBe("CH");
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("ClientDetailPresenter — C3b plan line (PER-190)", () => {
  it("shows the live programme, its week and other plans, with 'N plans'", () => {
    const onOpenTab = jest.fn();
    const { getByTestId, getByText } = render({ onOpenTab });
    expect(getByTestId("client-plan-line-name").props.children).toBe(
      "Hypertrophy 8wk",
    );
    expect(getByText("Week 2 of 8 · + Mobility")).toBeTruthy();
    expect(getByText("2 plans")).toBeTruthy();
    fireEvent.press(getByTestId("client-plan-line-plans"));
    expect(onOpenTab).toHaveBeenCalledWith("training");
  });

  it("with no programme, the pill assigns one", () => {
    const { getByTestId, queryByTestId, getByText, props } = render({
      activeProgramme: null,
      planLine: { name: null, sub: "No programme yet", count: 0 },
    });
    expect(queryByTestId("client-plan-line-name")).toBeNull();
    expect(getByText("No programme yet")).toBeTruthy();
    expect(getByText("Assign plan")).toBeTruthy();
    fireEvent.press(getByTestId("client-plan-line-assign"));
    expect(props.onAssignProgramme).toHaveBeenCalledTimes(1);
  });

  it("'1 plan' for a single programme; nothing happens without a tab handler", () => {
    const { getByText, getByTestId } = render({
      planLine: { ...PLAN, count: 1 },
    });
    expect(getByText("1 plan")).toBeTruthy();
    fireEvent.press(getByTestId("client-plan-line-plans"));
  });
});

describe("ClientDetailPresenter — C3b quick actions (PER-190)", () => {
  it("wires Assign / Macros / Goals / Brief", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("quick-action-assign"));
    fireEvent.press(getByTestId("quick-action-macros"));
    fireEvent.press(getByTestId("quick-action-goals"));
    fireEvent.press(getByTestId("quick-action-brief"));
    expect(props.onAssignWorkout).toHaveBeenCalled();
    expect(props.onEditTargets).toHaveBeenCalled();
    expect(props.onAssignGoal).toHaveBeenCalled();
    expect(props.onSendBrief).toHaveBeenCalled();
  });

  it("each action has its own icon colour (cyan, gold, violet, ember)", () => {
    const { getByTestId } = render();
    const colours = ["assign", "macros", "goals", "brief"].map((k) => {
      const svg = getByTestId(`quick-action-${k}-tile`).findAll(
        (n) => typeof n.props.stroke === "string",
      )[0];
      return String(svg?.props.stroke).toUpperCase();
    });
    expect(colours).toEqual(["#22D3EE", "#F5C518", "#A78BFA", "#FB923C"]);
  });

  it("tiles are the canvas 48pt, radius 14, label beside the icon", () => {
    const { getByTestId } = render();
    const tile = getByTestId("quick-action-goals-tile");
    expect(StyleSheet.flatten(tile.props.style)).toMatchObject({
      height: 48,
      borderTopLeftRadius: 14,
      flexDirection: "row",
    });
  });
});

describe("ClientDetailPresenter — C3b/C3c Overview order (PER-190)", () => {
  const SECTIONS = [
    "client-plan-line",
    "client-detail-quick-actions",
    "slot-this-week",
    "slot-ai-summary",
    "slot-last-7-days",
    "slot-muscles",
    "section-nutrition",
    "section-weight",
    "slot-check-in",
    "slot-photos",
  ];

  it("lays the Overview out in the canvas order", () => {
    const { toJSON } = render();
    const ids = testIdsInOrder(toJSON()).filter((id) => SECTIONS.includes(id));
    expect(ids).toEqual(SECTIONS);
  });

  it("the old cards are gone", () => {
    const { queryByTestId, queryByText } = render();
    for (const id of [
      "client-detail-live-session",
      "client-detail-programme",
      "client-detail-assign-workout",
      "client-detail-upcoming-sessions",
      "client-detail-goal",
      "client-detail-body",
      "client-detail-log-weight",
      "client-detail-targets",
      "client-detail-notes",
    ]) {
      expect(queryByTestId(id)).toBeNull();
    }
    expect(queryByText("Current programme")).toBeNull();
    expect(queryByText("Training plan")).toBeNull();
    expect(queryByText("Private")).toBeNull();
  });

  it("filled slots replace their placeholders", () => {
    const { getByText, queryByTestId } = render({
      overviewSlots: {
        thisWeek: <Text>band</Text>,
        aiSummary: <Text>grid</Text>,
        lastSevenDays: <Text>week strip</Text>,
        muscles: <Text>map</Text>,
        checkIn: <Text>check-in</Text>,
        photos: <Text>photos</Text>,
        soFar: <Text>so far</Text>,
      },
    });
    for (const t of ["band", "grid", "week strip", "map", "check-in", "photos"])
      expect(getByText(t)).toBeTruthy();
    // So far is the first week's only.
    expect(queryByTestId("slot-ai-summary")).toBeNull();
    expect(() => getByText("so far")).toThrow();
  });

  it("another tab's body replaces the Overview", () => {
    const { queryByTestId, getByText } = render({
      tabBody: <Text>training tab</Text>,
    });
    expect(getByText("training tab")).toBeTruthy();
    expect(queryByTestId("client-overview")).toBeNull();
    expect(queryByTestId("client-detail-tab-footer")).toBeNull();
  });

  it("PER-213: a tab's footer is pinned under the scroll, with room left", () => {
    const { getByTestId, getByText, UNSAFE_getByType } = render({
      tabBody: <Text>notes tab</Text>,
      tabFooter: <Text>notes actions</Text>,
    });
    expect(getByText("notes actions")).toBeTruthy();
    const footer = StyleSheet.flatten(
      getByTestId("client-detail-tab-footer").props.style,
    );
    expect(footer).toMatchObject({ position: "absolute", left: 20, right: 20 });
    const scroll = UNSAFE_getByType(ScrollView);
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom,
    ).toBe(172);
  });
});

describe("ClientDetailPresenter — coach tab bar (C3b, C3.xb, PER-185)", () => {
  const bar = <Text testID="bar">tab bar</Text>;

  it("pins the bar after the scroll, and the scroll ends clear of it", () => {
    const { getByTestId, toJSON, UNSAFE_getByType } = render({
      bottomBar: bar,
    });
    expect(getByTestId("bar")).toBeTruthy();
    // Drawn after the scroll, so it sits over the content behind it.
    const ids = testIdsInOrder(toJSON());
    expect(ids.indexOf("bar")).toBeGreaterThan(
      ids.indexOf("client-detail-scroll"),
    );
    // Bar 66 + 28 under it on a 34pt inset = 94, plus 40 to clear P (PER-242).
    const scroll = UNSAFE_getByType(ScrollView);
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom,
    ).toBe(134);
  });

  it("lifts a tab's footer above the bar (C3.8b)", () => {
    const { getByTestId, UNSAFE_getByType } = render({
      tabBody: <Text>notes tab</Text>,
      tabFooter: <Text>notes actions</Text>,
      bottomBar: bar,
    });
    const footer = StyleSheet.flatten(
      getByTestId("client-detail-tab-footer").props.style,
    );
    // 40 above the 94pt bar, clear of P (PER-242); without it, 34 + 12.
    expect(footer.bottom).toBe(134);
    const scroll = UNSAFE_getByType(ScrollView);
    expect(
      StyleSheet.flatten(scroll.props.contentContainerStyle).paddingBottom,
    ).toBe(206);
  });

  it("keeps the footer over the home indicator without the bar", () => {
    const { getByTestId } = render({
      tabBody: <Text>notes tab</Text>,
      tabFooter: <Text>notes actions</Text>,
    });
    const footer = StyleSheet.flatten(
      getByTestId("client-detail-tab-footer").props.style,
    );
    expect(footer.bottom).toBe(46);
  });

  it("shows the bar while the client loads", () => {
    const { getByTestId } = render({
      detail: null,
      isLoading: true,
      bottomBar: bar,
    });
    expect(getByTestId("client-detail-loader")).toBeTruthy();
    expect(getByTestId("bar")).toBeTruthy();
  });

  it("shows the bar when the client can't load", () => {
    const { getByTestId } = render({
      detail: null,
      error: { kind: "api", code: "server", message: "boom" },
      bottomBar: bar,
    });
    expect(getByTestId("client-detail-error-state")).toBeTruthy();
    expect(getByTestId("bar")).toBeTruthy();
  });
});

/**
 * PER-185 round 2: the tabs mount their sheets in place, inside the scroll.
 * The bar is drawn after the scroll, so while a sheet is open it stands down
 * (not drawn, so it can't paint over the sheet's footer or take a tap), and
 * comes back when the sheet closes.
 */
describe("ClientDetailPresenter — tab sheets over the tab bar (PER-185)", () => {
  function TabWithSheet({
    kind,
  }: {
    kind: "checkins" | "nutrition" | "resources";
  }) {
    const [open, setOpen] = useState(false);
    const close = () => setOpen(false);
    return (
      <>
        <Pressable testID="open-sheet" onPress={() => setOpen(true)} />
        <Pressable testID="close-sheet" onPress={close} />
        {kind === "checkins" ? (
          <FormPickerSheetPresenter
            visible={open}
            onClose={close}
            firstName="Marcus"
            forms={[
              { id: "f-1", title: "Weekly check-in", subtitle: "12 questions" },
            ]}
            onPick={jest.fn()}
            onNewForm={jest.fn()}
          />
        ) : kind === "nutrition" ? (
          <PlanOpenedSheetPresenter
            visible={open}
            plan={PLAN_FIXTURE}
            target={null}
            clientFirst="Marcus"
            online
            onEdit={jest.fn()}
            onClose={close}
          />
        ) : (
          <AddResourcesSheetPresenter
            visible={open}
            onClose={close}
            firstName="Marcus"
            candidates={[]}
            libraryCount={0}
            query=""
            onQuery={jest.fn()}
            selected={[]}
            onToggle={jest.fn()}
            busy={false}
            offline={false}
            error={null}
            onUpload={jest.fn()}
            onLink={jest.fn()}
            onAdd={jest.fn()}
          />
        )}
      </>
    );
  }

  it.each([
    ["Check-ins", "checkins", "form-picker-sheet"],
    ["Nutrition", "nutrition", "plan-opened-sheet"],
    ["Resources", "resources", "add-resources-sheet"],
  ] as const)(
    "%s: the bar stands down while its sheet is open, and works once it closes",
    (_tab, kind, sheetId) => {
      const onBar = jest.fn();
      const { getByTestId, queryByTestId } = render({
        tabBody: <TabWithSheet kind={kind} />,
        bottomBar: <Pressable testID="bar" onPress={onBar} />,
      });
      expect(getByTestId("bar")).toBeTruthy();

      fireEvent.press(getByTestId("open-sheet"));
      expect(getByTestId(sheetId)).toBeTruthy();
      // Not drawn over the sheet, so nothing there to take a tap.
      expect(queryByTestId("bar")).toBeNull();

      fireEvent.press(getByTestId("close-sheet"));
      // Round 3: still hidden while the sheet slides down…
      expect(queryByTestId("bar")).toBeNull();
      // …and back once gorhom settles closed (the mock surfaces onChange).
      act(() => {
        getByTestId("gorhom-bottom-sheet").props.onChange(-1);
      });
      fireEvent.press(getByTestId("bar"));
      expect(onBar).toHaveBeenCalledTimes(1);
    },
  );
});

describe("ClientDetailPresenter — first week (C10n, PER-190)", () => {
  it("shows This week, the summary and So far; no week sections or rows", () => {
    const { getByText, queryByTestId, getByTestId } = render({
      firstWeek: true,
      overviewSlots: {
        aiSummary: <Text>first-week line</Text>,
        lastSevenDays: <Text>week strip</Text>,
        soFar: <Text>so far list</Text>,
      },
    });
    expect(getByTestId("slot-this-week")).toBeTruthy();
    expect(getByText("first-week line")).toBeTruthy();
    expect(getByText("so far list")).toBeTruthy();
    expect(() => getByText("week strip")).toThrow();
    for (const id of [
      "slot-muscles",
      "section-nutrition",
      "section-weight",
      "slot-check-in",
      "slot-photos",
    ])
      expect(queryByTestId(id)).toBeNull();
  });
});

describe("ClientDetailPresenter — Nutrition row (C3c, PER-190)", () => {
  it("heads with calories on target only and draws a bar per logged day", () => {
    const onOpenTab = jest.fn();
    const { getByTestId, queryByTestId } = render({ onOpenTab });
    expect(getByTestId("section-nutrition-title").props.children).toBe(
      "Nutrition · 1 of 2 days on target",
    );
    expect(getByTestId("nutrition-bar-2026-07-06-on")).toBeTruthy();
    expect(getByTestId("nutrition-bar-2026-07-07-off")).toBeTruthy();
    // Not logged: no bar.
    expect(queryByTestId("nutrition-bar-2026-07-08-none")).toBeNull();
    expect(
      getByTestId("section-nutrition-chart").props.accessibilityLabel,
    ).toContain("Tue, 1,700 of 2,400 kcal, under");
    fireEvent.press(getByTestId("section-nutrition-link"));
    expect(onOpenTab).toHaveBeenCalledWith("nutrition");
  });

  it("says when calories aren't tracked, or nothing was logged", () => {
    const untracked = render({
      detail: fullDetail({ last7Days: { training: null, calories: null } }),
    });
    expect(
      untracked.getByText("Calories aren't tracked for Marcus."),
    ).toBeTruthy();
    untracked.unmount();
    const none = render({
      detail: fullDetail({
        last7Days: {
          training: null,
          calories: { ...CALORIES, daysCounted: 0, perDay: [] },
        },
      }),
    });
    expect(none.getByTestId("section-nutrition-title").props.children).toBe(
      "Nutrition",
    );
    expect(
      none.getByText("No calories from Marcus in the last 7 days."),
    ).toBeTruthy();
  });
});

describe("ClientDetailPresenter — Weight row (C3c, PER-190)", () => {
  it("heads with the weigh-in and change, draws the line and dashed target", () => {
    const onOpenTab = jest.fn();
    const { getByTestId } = render({ onOpenTab });
    expect(getByTestId("section-weight-title").props.children).toBe(
      "Weight · 78.2 kg, −0.8",
    );
    expect(getByTestId("section-weight-target")).toBeTruthy();
    const chart = allText(getByTestId("section-weight-chart").children);
    expect(chart).toEqual(
      expect.arrayContaining(["Target 80", "1 Jul", "8 Jul"]),
    );
    fireEvent.press(getByTestId("section-weight-link"));
    expect(onOpenTab).toHaveBeenCalledWith("body");
  });

  it("no goal weight: no target line", () => {
    const { queryByTestId } = render({
      weight: {
        ...WEIGHT,
        spark: { ...WEIGHT.spark!, targetY: null, targetLabel: null },
      },
    });
    expect(queryByTestId("section-weight-target")).toBeNull();
  });

  it("no weigh-ins, or just one, says so", () => {
    const none = render({ weight: { heading: "Weight", spark: null } });
    expect(
      none.getByText("No weigh-ins from Marcus in the last 30 days."),
    ).toBeTruthy();
    none.unmount();
    const one = render({ weight: { heading: "Weight · 78 kg", spark: null } });
    expect(
      one.getByText(
        "One weigh-in so far. The line shows from Marcus's second.",
      ),
    ).toBeTruthy();
  });
});

describe("ClientDetailPresenter — actions that keep a way in (PER-190)", () => {
  const NOTE = {
    id: "n-1",
    noteType: "general",
    title: "Knee",
    content: "Left knee sore on deep squats.",
    createdAt: "2026-07-01T09:00:00Z",
  };

  it("the Weight row's Log logs a weigh-in", () => {
    const onLogWeight = jest.fn();
    const { getByTestId } = render({ onLogWeight });
    const log = getByTestId("section-weight-log");
    expect(log.props.accessibilityLabel).toBe("Log a weigh-in for Marcus");
    fireEvent.press(log);
    expect(onLogWeight).toHaveBeenCalledTimes(1);
  });

  it("no Log without the action", () => {
    expect(render().queryByTestId("section-weight-log")).toBeNull();
  });

  it("the Notes row comes last: Add, and the latest note opens to edit", () => {
    const onAddNote = jest.fn();
    const onEditNote = jest.fn();
    const { getByTestId, getByText, toJSON } = render({
      detail: fullDetail({ notes: [NOTE, { ...NOTE, id: "n-0" }] }),
      onAddNote,
      onEditNote,
    });
    const ids = testIdsInOrder(toJSON()).filter((id) =>
      ["slot-photos", "section-notes"].includes(id),
    );
    expect(ids).toEqual(["slot-photos", "section-notes"]);
    expect(getByTestId("section-notes-title").props.children).toBe("Notes · 2");
    expect(getByText("1 older note")).toBeTruthy();
    fireEvent.press(getByTestId("section-notes-link"));
    expect(onAddNote).toHaveBeenCalledTimes(1);
    fireEvent.press(getByTestId("section-notes-n-1"));
    expect(onEditNote).toHaveBeenCalledWith(NOTE);
  });

  it("the Notes row stays in the client's first week", () => {
    const { getByTestId } = render({
      detail: fullDetail({ notes: [] }),
      firstWeek: true,
      onAddNote: jest.fn(),
      onEditNote: jest.fn(),
    });
    expect(getByTestId("section-notes-empty").props.children).toBe(
      "No notes yet. Only you can see them.",
    );
    expect(getByTestId("section-notes-title").props.children).toBe("Notes");
  });

  it("no detail yet: the Notes row is empty", () => {
    const { getByTestId } = render({
      detail: null,
      clientName: "Marcus Reid",
      onAddNote: jest.fn(),
      onEditNote: jest.fn(),
    });
    expect(getByTestId("section-notes-empty")).toBeTruthy();
  });
});

describe("ClientDetailPresenter — links scroll to the top", () => {
  it("a row link scrolls the page back to the top", () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const { getByTestId } = render({ onOpenTab: jest.fn() });
      scrollTo.mockClear();
      fireEvent.press(getByTestId("section-weight-link"));
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
    } finally {
      scrollTo.mockRestore();
    }
  });
});

describe("ClientDetailPresenter — no blended adherence (PER-171)", () => {
  it("the payload's blended score (64% At risk) shows nowhere on Overview", () => {
    const { toJSON, queryByText } = render();
    expect(queryByText("Adherence")).toBeNull();
    expect(queryByText("At risk")).toBeNull();
    const text = allText(toJSON()).join(" ");
    expect(text).not.toMatch(/64\s*%/);
    expect(text).not.toMatch(/76\s*%/);
  });
});
