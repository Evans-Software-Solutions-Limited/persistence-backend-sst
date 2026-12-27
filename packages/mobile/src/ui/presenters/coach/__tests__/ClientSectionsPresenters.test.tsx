import {
  fireEvent,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { StyleSheet } from "react-native";
import type {
  CoachClientChanges,
  CoachClientTrainingWeek,
} from "@/domain/models/coachClientSections";
import type { PrHighlight } from "@/domain/models/clientDetail";
import {
  CoachChangesSection,
  OverviewCheckInSection,
  OverviewPhotosSection,
  OverviewTrainingSection,
  RecordsSection,
  TrainingWeekSection,
  type SectionState,
} from "../ClientSectionsPresenters";

/** PER-159: the iPhone C3 / C3.1 sections in every state. */

const WEEK: CoachClientTrainingWeek = {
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
      volumeKg: 800,
      sets: 1,
      record: false,
    },
  ],
  totals: { workouts: 2, durationSeconds: 6900, volumeKg: 6100, sets: 24 },
  prs: 1,
  sessionsTarget: 4,
  asOf: "2026-10-26T10:24:00.000Z",
};

const EMPTY_WEEK: CoachClientTrainingWeek = {
  ...WEEK,
  days: [],
  sessions: [],
  totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
  prs: 0,
  sessionsTarget: null,
};

function ready<T>(data: T, offline = false, asOf: string | null = null) {
  return { kind: "ready" as const, data, offline, asOf };
}

const LOADING = { kind: "loading" as const };
const OFF = { kind: "off" as const };
const OFFLINE = { kind: "error" as const, offline: true };
const FAILED = { kind: "error" as const, offline: false };

describe("OverviewTrainingSection", () => {
  it("shows the strip, record in gold, and the stat strip with the target", () => {
    const onOpen = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <OverviewTrainingSection
        state={ready(WEEK)}
        clientFirst="Sam"
        onOpenTraining={onOpen}
      />,
    );
    expect(getByText("Last 7 days · training")).toBeTruthy();
    expect(getByText("Tue")).toBeTruthy();
    expect(getByText("– Rest")).toBeTruthy();
    expect(getByText("Squat 142.5")).toBeTruthy();
    expect(getByText("6.1 t")).toBeTruthy();
    expect(getByText("1:55")).toBeTruthy();
    expect(getByText("/4")).toBeTruthy();
    expect(getByText("PR")).toBeTruthy();
    fireEvent.press(getByTestId("section-last-7-days-link"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("records in the coach's lb, PRs plural, no target", () => {
    const { getByText, queryByText } = renderWithTheme(
      <OverviewTrainingSection
        state={ready({ ...WEEK, prs: 3, sessionsTarget: null })}
        clientFirst="Sam"
        weightUnit="lb"
      />,
    );
    expect(getByText("Squat 314.2")).toBeTruthy();
    expect(getByText("PRs")).toBeTruthy();
    expect(queryByText("/4")).toBeNull();
  });

  it("empty, loading, offline (cached and not), failed", () => {
    const onRetry = jest.fn();
    const r = renderWithTheme(
      <OverviewTrainingSection state={ready(EMPTY_WEEK)} clientFirst="Sam" />,
    );
    expect(
      r.getByText("No workouts from Sam in the last 7 days."),
    ).toBeTruthy();
    r.rerender(<OverviewTrainingSection state={LOADING} clientFirst="Sam" />);
    expect(r.getByTestId("section-last-7-days-loading")).toBeTruthy();
    r.rerender(
      <OverviewTrainingSection
        state={ready(WEEK, true, WEEK.asOf)}
        clientFirst="Sam"
      />,
    );
    expect(r.getByTestId("section-last-7-days-offline").props.children).toMatch(
      /^Offline · as of \d\d:\d\d$/,
    );
    r.rerender(
      <OverviewTrainingSection
        state={OFFLINE}
        clientFirst="Sam"
        onRetry={onRetry}
      />,
    );
    expect(
      r.getByText(
        "You're offline. Sam's training will show when you're back online.",
      ),
    ).toBeTruthy();
    fireEvent.press(r.getByTestId("section-last-7-days-retry"));
    expect(onRetry).toHaveBeenCalled();
    r.rerender(<OverviewTrainingSection state={FAILED} clientFirst="Sam" />);
    expect(r.getByText("We couldn't load Sam's training.")).toBeTruthy();
    expect(r.queryByTestId("section-last-7-days-retry")).toBeNull();
  });
});

describe("OverviewCheckInSection", () => {
  const latest = {
    title: "Weekly check-in",
    day: "Sun",
    summary: "Energy 4/5 ↑ · sleep 6.5 h",
    isNew: true,
  };

  it("shows the latest check-in with New and Review", () => {
    const onReview = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <OverviewCheckInSection
        state={ready(latest)}
        clientFirst="Sam"
        onReview={onReview}
      />,
    );
    expect(getByText("Weekly check-in · Sun")).toBeTruthy();
    expect(getByTestId("section-check-in-new")).toBeTruthy();
    expect(getByText("Energy 4/5 ↑ · sleep 6.5 h")).toBeTruthy();
    expect(getByText("Review")).toBeTruthy();
    fireEvent.press(getByTestId("section-check-in-link"));
    expect(onReview).toHaveBeenCalled();
    // PER-190 (C3c): the `.eb` eyebrow and a violet Review button.
    expect(
      StyleSheet.flatten(getByTestId("section-check-in-title").props.style),
    ).toMatchObject({ textTransform: "uppercase", fontSize: 11 });
    expect(getByTestId("section-check-in-link").props.accessibilityLabel).toBe(
      "Review Weekly check-in",
    );
  });

  it("reviewed, empty, switched off, offline with a saved copy", () => {
    const onReview = jest.fn();
    const r = renderWithTheme(
      <OverviewCheckInSection
        state={ready({ ...latest, isNew: false })}
        clientFirst="Sam"
        onReview={onReview}
      />,
    );
    expect(r.queryByTestId("section-check-in-new")).toBeNull();
    r.rerender(
      <OverviewCheckInSection
        state={ready(null)}
        clientFirst="Sam"
        onReview={onReview}
      />,
    );
    expect(r.getByText("Latest check-in")).toBeTruthy();
    expect(r.getByText("Check-ins")).toBeTruthy();
    expect(r.getByTestId("section-check-in-empty")).toBeTruthy();
    r.rerender(
      <OverviewCheckInSection
        state={OFF}
        clientFirst="Sam"
        onReview={onReview}
      />,
    );
    expect(r.getByText("Check-ins are switched off for Sam.")).toBeTruthy();
    r.rerender(
      <OverviewCheckInSection
        state={ready(latest, true, null)}
        clientFirst="Sam"
        onReview={onReview}
      />,
    );
    expect(r.getByText("Offline · showing the last saved copy")).toBeTruthy();
  });
});

describe("OverviewPhotosSection", () => {
  const set = {
    id: "set-1",
    dateLabel: "26 Oct",
    photos: [
      { pose: "Front" as const, photo: { id: "p1", uri: "file:///p1" } },
      { pose: "Side" as const, photo: null },
      { pose: "Back" as const, photo: null },
    ],
  };

  it("shows the latest set and Compare", () => {
    const onCompare = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <OverviewPhotosSection
        state={ready(set)}
        refusal={null}
        clientFirst="Sam"
        onCompare={onCompare}
      />,
    );
    expect(getByText("Photos · 26 Oct")).toBeTruthy();
    expect(getByTestId("section-photos-front")).toBeTruthy();
    expect(getByTestId("section-photos-back")).toBeTruthy();
    // PER-190 (C3c): small 56 × 72 thumbs, each labelled underneath, under
    // the `.eb` eyebrow.
    expect(
      StyleSheet.flatten(getByTestId("section-photos-side").props.style),
    ).toMatchObject({ width: 56, height: 72 });
    expect(getByText("Side")).toBeTruthy();
    expect(
      StyleSheet.flatten(getByTestId("section-photos-title").props.style),
    ).toMatchObject({ textTransform: "uppercase", letterSpacing: 2.6 });
    fireEvent.press(getByTestId("section-photos-link"));
    expect(onCompare).toHaveBeenCalled();
  });

  it("empty, off, not shared, ended", () => {
    const props = { clientFirst: "Sam", onCompare: jest.fn() };
    const r = renderWithTheme(
      <OverviewPhotosSection {...props} state={ready(null)} refusal={null} />,
    );
    expect(r.getByTestId("section-photos-empty")).toBeTruthy();
    r.rerender(<OverviewPhotosSection {...props} state={OFF} refusal={null} />);
    expect(
      r.getByText("Progress photos are switched off for Sam."),
    ).toBeTruthy();
    r.rerender(
      <OverviewPhotosSection {...props} state={LOADING} refusal="not_shared" />,
    );
    expect(
      r.getByText("Sam hasn't shared progress photos with you."),
    ).toBeTruthy();
    r.rerender(
      <OverviewPhotosSection {...props} state={LOADING} refusal="ended" />,
    );
    expect(r.getByText("Coaching with Sam has ended.")).toBeTruthy();
  });
});

describe("TrainingWeekSection", () => {
  it("lists each finished workout with its day, and opens it (PER-262)", () => {
    const onOpenSession = jest.fn();
    const { getByText, getAllByText, queryByText, getByLabelText } =
      renderWithTheme(
        <TrainingWeekSection
          onOpenSession={onOpenSession}
          state={ready(WEEK)}
          clientFirst="Sam"
        />,
      );
    expect(getByText("Last 7 days")).toBeTruthy();
    expect(getByText("Finished")).toBeTruthy();
    expect(getByText("Wed 21 · 61 min · 5.3 t")).toBeTruthy();
    expect(getAllByText("Record")).toHaveLength(1);
    fireEvent.press(getByLabelText(/^Lower A, Wed 21 · 61 min/));
    expect(onOpenSession).toHaveBeenCalledWith(
      WEEK.sessions.find((s) => s.name === "Lower A")!.id,
    );
    expect(getAllByText("Sessions")).toHaveLength(1);
    // The Training tab's strip has no PR cell.
    expect(queryByText("PR")).toBeNull();
  });

  it("PER-191: the 6-wk Training cell reads done out of the target", () => {
    const r = renderWithTheme(
      <TrainingWeekSection
        onOpenSession={jest.fn()}
        state={ready(WEEK)}
        clientFirst="Sam"
        sixWeek={{ done: 22, target: 24 }}
      />,
    );
    const cell = r.getByTestId("week-stats-6wk");
    expect(r.getByText("6-wk")).toBeTruthy();
    expect(r.getByText("/24")).toBeTruthy();
    expect(cell).toBeTruthy();
    // No target: just the count. Not loaded: no cell.
    r.rerender(
      <TrainingWeekSection
        onOpenSession={jest.fn()}
        state={ready(WEEK)}
        clientFirst="Sam"
        sixWeek={{ done: 5, target: null }}
      />,
    );
    expect(r.getByTestId("week-stats-6wk")).toBeTruthy();
    expect(r.queryByText("/24")).toBeNull();
    r.rerender(
      <TrainingWeekSection
        onOpenSession={jest.fn()}
        state={ready(WEEK)}
        clientFirst="Sam"
        sixWeek={null}
      />,
    );
    expect(r.queryByTestId("week-stats-6wk")).toBeNull();
  });

  it("empty still shows the totals; errors say so", () => {
    const r = renderWithTheme(
      <TrainingWeekSection
        onOpenSession={jest.fn()}
        state={ready(EMPTY_WEEK)}
        clientFirst="Sam"
      />,
    );
    expect(r.getByTestId("section-training-last-7-days-empty")).toBeTruthy();
    expect(r.getByText("0 kg")).toBeTruthy();
    r.rerender(
      <TrainingWeekSection
        onOpenSession={jest.fn()}
        state={OFFLINE}
        clientFirst="Sam"
      />,
    );
    expect(r.getByTestId("section-training-last-7-days-error")).toBeTruthy();
  });
});

describe("RecordsSection", () => {
  const prs: PrHighlight[] = [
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
  ];

  it("lists records in gold with their dates", () => {
    const { getByText } = renderWithTheme(
      <RecordsSection state={ready(prs)} clientFirst="Sam" />,
    );
    expect(getByText("Records")).toBeTruthy();
    expect(getByText("142.5 kg")).toBeTruthy();
    expect(getByText("160 kg × 10")).toBeTruthy();
    expect(getByText("21 Oct")).toBeTruthy();
  });

  it("empty and loading", () => {
    const r = renderWithTheme(
      <RecordsSection state={ready([])} clientFirst="Sam" />,
    );
    expect(r.getByText("No records from Sam yet.")).toBeTruthy();
    r.rerender(<RecordsSection state={LOADING} clientFirst="Sam" />);
    expect(r.getByTestId("section-training-records-loading")).toBeTruthy();
  });
});

describe("CoachChangesSection", () => {
  const changes: CoachClientChanges = {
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

  it("lists this coach's changes with dates", () => {
    const { getByText } = renderWithTheme(
      <CoachChangesSection state={ready(changes)} clientFirst="Sam" />,
    );
    expect(getByText("Mobility programme added")).toBeTruthy();
    expect(getByText("Lunges → Split squats")).toBeTruthy();
    expect(getByText("13 Oct")).toBeTruthy();
  });

  it("PER-191: with a programme, each change reads Wk N and no date", () => {
    const { getByText, queryByText } = renderWithTheme(
      <CoachChangesSection
        state={ready(changes)}
        clientFirst="Sam"
        programmeStart="2026-10-01"
      />,
    );
    // 13 Oct is day 12 of the programme (week 2); 27 Oct is day 26 (week 4).
    expect(getByText("Wk 4 · Mobility programme added")).toBeTruthy();
    expect(getByText("Wk 2 · Lunges → Split squats")).toBeTruthy();
    expect(queryByText("13 Oct")).toBeNull();
  });

  it("PER-191: a change before the programme started keeps its date", () => {
    const { getByText } = renderWithTheme(
      <CoachChangesSection
        state={ready(changes)}
        clientFirst="Sam"
        programmeStart="2026-10-20"
      />,
    );
    expect(getByText("Wk 2 · Mobility programme added")).toBeTruthy();
    expect(getByText("Lunges → Split squats")).toBeTruthy();
    expect(getByText("13 Oct")).toBeTruthy();
  });

  it("empty and failed", () => {
    const empty: SectionState<CoachClientChanges> = ready({
      changes: [],
      asOf: "x",
    });
    const r = renderWithTheme(
      <CoachChangesSection state={empty} clientFirst="Sam" />,
    );
    expect(r.getByText("You haven't changed Sam's training yet.")).toBeTruthy();
    r.rerender(<CoachChangesSection state={FAILED} clientFirst="Sam" />);
    expect(r.getByText("We couldn't load Sam's coach changes.")).toBeTruthy();
  });
});
