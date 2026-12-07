import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import type { BodyHeroView } from "@/domain/services/coachClientBody.service";
import type { CoachNoteEntry } from "@/domain/models/coachClientNotes";
import {
  ClientBodyTabPresenter,
  type ClientBodyTabProps,
} from "../ClientBodyTabPresenter";
import {
  ClientNotesActions,
  ClientNotesTabPresenter,
  type ClientNotesTabProps,
} from "../ClientNotesTabPresenter";

/** The text a rendered node shows, all its strings joined. */
type Node = ReturnType<ReturnType<typeof renderWithTheme>["getByTestId"]>;
function textOf(node: Node | string): string {
  if (typeof node === "string") return node;
  return node.children.map((c) => textOf(c as Node | string)).join("");
}

/** PER-213: the coach's iPhone client Body (C3.5b) and Notes (C3.8b) tabs. */

const HERO: BodyHeroView = {
  weight: "82.4",
  unit: "kg",
  pill: { text: "+0.4 · on pace", tone: "ok" },
  chart: {
    path: "M4.0 73.6 L358.0 38.2",
    last: { x: 358, y: 38.2 },
    targetY: 12.4,
    targetLabel: "Target 84",
    from: "16 Sep",
    to: "27 Oct",
    label: "Weight from 80.2 kg on 16 Sep to 82.4 kg on 27 Oct, target 84 kg",
  },
};

const ROWS = [
  {
    key: "weight",
    label: "Weight",
    now: "82.4 kg",
    week: "+0.4",
    weekTone: "up" as const,
    start: "80.2",
  },
  {
    key: "bodyFat",
    label: "Body fat",
    now: "14.5 %",
    week: "−0.1",
    weekTone: "muted" as const,
    start: "15.2",
  },
];

function body(over: Partial<ClientBodyTabProps> = {}) {
  const props: ClientBodyTabProps = {
    clientFirst: "Sam",
    hero: { kind: "ready", data: HERO },
    rows: { kind: "ready", data: ROWS },
    refused: false,
    onLogWeight: jest.fn(),
    ...over,
  };
  return { props, r: renderWithTheme(<ClientBodyTabPresenter {...props} />) };
}

describe("ClientBodyTabPresenter (C3.5b)", () => {
  it("shows the hero weight, its pill, the line and target", () => {
    const { r } = body();
    expect(textOf(r.getByTestId("body-hero-weight"))).toBe("82.4");
    expect(r.getByTestId("body-hero-weight").props.accessibilityLabel).toBe(
      "82.4 kg",
    );
    expect(textOf(r.getByTestId("body-hero-unit"))).toBe("kg");
    expect(textOf(r.getByTestId("body-hero-pill-ok"))).toBe("+0.4 · on pace");
    expect(r.getByTestId("body-chart").props.accessibilityLabel).toBe(
      HERO.chart!.label,
    );
    expect(r.getByTestId("body-chart-target")).toBeTruthy();
  });

  it("lists the table with its headers; a rise is green, the rest muted", () => {
    const { r } = body();
    for (const h of ["Measure", "Now", "Week", "Start"])
      expect(r.getByText(h)).toBeTruthy();
    expect(textOf(r.getByTestId("body-row-weight-now"))).toBe("82.4 kg");
    expect(textOf(r.getByTestId("body-row-weight-week-up"))).toBe("+0.4");
    expect(textOf(r.getByTestId("body-row-bodyFat-week-muted"))).toBe("−0.1");
    expect(textOf(r.getByTestId("body-row-bodyFat-start"))).toBe("15.2");
    expect(r.getByTestId("body-row-weight").props.accessibilityLabel).toBe(
      "Weight: now 82.4 kg, week +0.4, start 80.2",
    );
  });

  it("'Log weight for Sam' logs for the client", () => {
    const { r, props } = body();
    expect(r.getByText("Log weight for Sam")).toBeTruthy();
    fireEvent.press(r.getByTestId("body-log-weight"));
    expect(props.onLogWeight).toHaveBeenCalledTimes(1);
  });

  it("behind pace is amber; no change, no pill; one weigh-in, no line", () => {
    let { r } = body({
      hero: {
        kind: "ready",
        data: { ...HERO, pill: { text: "−0.2 · behind pace", tone: "warn" } },
      },
    });
    expect(r.getByTestId("body-hero-pill-warn")).toBeTruthy();
    ({ r } = body({
      hero: { kind: "ready", data: { ...HERO, pill: null, chart: null } },
    }));
    expect(r.queryByTestId("body-hero-pill-ok")).toBeNull();
    expect(r.queryByTestId("body-chart")).toBeNull();
    ({ r } = body({
      hero: {
        kind: "ready",
        data: {
          ...HERO,
          chart: { ...HERO.chart!, targetY: null, targetLabel: null },
        },
      },
    }));
    expect(r.queryByTestId("body-chart-target")).toBeNull();
  });

  it("empty: no weigh-ins and no measurements, Log weight still there", () => {
    const { r } = body({
      hero: { kind: "ready", data: null },
      rows: { kind: "ready", data: [] },
    });
    expect(textOf(r.getByTestId("body-hero-empty"))).toBe(
      "No weigh-ins from Sam in the last 90 days.",
    );
    expect(textOf(r.getByTestId("body-table-empty"))).toBe(
      "No measurements from Sam yet.",
    );
    expect(r.getByTestId("body-log-weight")).toBeTruthy();
  });

  it("loading shows one line; errors offer Retry", () => {
    let { r } = body({
      hero: { kind: "loading" },
      rows: { kind: "loading" },
    });
    expect(r.getAllByText("Loading…")).toHaveLength(1);
    ({ r } = body({ rows: { kind: "loading" } }));
    expect(r.getByTestId("body-table-loading")).toBeTruthy();

    const retryHero = jest.fn();
    const retryRows = jest.fn();
    ({ r } = body({
      hero: { kind: "error", onRetry: retryHero },
      rows: { kind: "error", onRetry: retryRows },
    }));
    expect(r.getByText("Couldn't load the weight line.")).toBeTruthy();
    expect(r.getByText("Couldn't load measurements.")).toBeTruthy();
    fireEvent.press(r.getByTestId("body-hero-error-retry"));
    fireEvent.press(r.getByTestId("body-table-error-retry"));
    expect(retryHero).toHaveBeenCalledTimes(1);
    expect(retryRows).toHaveBeenCalledTimes(1);
  });

  it("refused: no body data and no Log weight", () => {
    const { r } = body({ refused: true });
    expect(textOf(r.getByTestId("body-refused"))).toBe(
      "You can't see Sam's body data. Only their current coaches can.",
    );
    expect(r.queryByTestId("body-hero")).toBeNull();
    expect(r.queryByTestId("body-table")).toBeNull();
    expect(r.queryByTestId("body-log-weight")).toBeNull();
  });

  it("PER-193: Weight and body not shared says so, with no body data", () => {
    const { r } = body({ notShared: true });
    expect(textOf(r.getByTestId("body-not-shared"))).toBe(
      "Not shared. Only Sam can change this, from their Coach tab.",
    );
    expect(r.queryByTestId("body-hero")).toBeNull();
    expect(r.queryByTestId("body-table")).toBeNull();
    expect(r.queryByTestId("body-log-weight")).toBeNull();
    expect(r.queryByTestId("body-refused")).toBeNull();
  });
});

const ENTRIES: CoachNoteEntry[] = [
  {
    id: "n1",
    kind: "private",
    at: "2026-10-14T09:00:00.000Z",
    text: "Left knee: no deep lunges.",
  },
  {
    id: "b1",
    kind: "brief",
    at: "2026-10-20T09:00:00.000Z",
    text: "Week 6 focus.",
  },
  {
    id: "s1",
    kind: "session",
    at: "2026-10-21T07:00:00.000Z",
    text: "Studio A · Lower A",
  },
];

function notes(over: Partial<ClientNotesTabProps> = {}) {
  const props: ClientNotesTabProps = {
    clientFirst: "Sam",
    entries: ENTRIES,
    counts: { all: 3, private: 1, brief: 1 },
    filter: "all",
    onFilter: jest.fn(),
    partial: null,
    error: null,
    refused: false,
    onEditPrivate: jest.fn(),
    ...over,
  };
  return { props, r: renderWithTheme(<ClientNotesTabPresenter {...props} />) };
}

describe("ClientNotesTabPresenter (C3.8b)", () => {
  it("shows the three chips with counts; the open one is selected", () => {
    const { r, props } = notes();
    expect(textOf(r.getByTestId("notes-chip-all-count"))).toBe("3");
    expect(textOf(r.getByTestId("notes-chip-private-count"))).toBe("1");
    expect(textOf(r.getByTestId("notes-chip-brief-count"))).toBe("1");
    expect(r.queryByTestId("notes-chip-session")).toBeNull();
    expect(
      r.getByTestId("notes-chip-all").props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(r.getByTestId("notes-chip-brief").props.accessibilityLabel).toBe(
      "Briefs, 1",
    );
    fireEvent.press(r.getByTestId("notes-chip-brief"));
    expect(props.onFilter).toHaveBeenCalledWith("brief");
  });

  it("lists each entry with its pill, day and text", () => {
    const { r } = notes();
    expect(textOf(r.getByTestId("notes-entry-n1-pill-private"))).toBe(
      "Private",
    );
    expect(textOf(r.getByTestId("notes-entry-b1-pill-brief"))).toBe(
      "Brief sent",
    );
    expect(textOf(r.getByTestId("notes-entry-s1-pill-session"))).toBe(
      "Session",
    );
    expect(r.getByText("14 Oct")).toBeTruthy();
    expect(r.getByText("Studio A · Lower A")).toBeTruthy();
  });

  it("a private note opens to edit; a brief or session doesn't", () => {
    const { r, props } = notes();
    fireEvent.press(r.getByTestId("notes-entry-n1"));
    expect(props.onEditPrivate).toHaveBeenCalledWith(ENTRIES[0]);
    expect(r.getByTestId("notes-entry-n1").props.accessibilityLabel).toBe(
      "Private note, 14 Oct. Left knee: no deep lunges.",
    );
    fireEvent.press(r.getByTestId("notes-entry-b1"));
    expect(props.onEditPrivate).toHaveBeenCalledTimes(1);
    expect(r.getByTestId("notes-entry-b1").props.accessibilityLabel).toBe(
      "Brief sent, 20 Oct. Week 6 focus.",
    );
  });

  it("says when only private notes could be read, with Retry", () => {
    const onRetry = jest.fn();
    const { r } = notes({ partial: { onRetry } });
    expect(r.getByTestId("notes-partial")).toBeTruthy();
    fireEvent.press(r.getByTestId("notes-partial-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("loading, error with Retry, and each chip's empty line", () => {
    let { r } = notes({ entries: null });
    expect(r.getByTestId("notes-loading")).toBeTruthy();
    const onRetry = jest.fn();
    ({ r } = notes({ entries: null, error: { onRetry } }));
    fireEvent.press(r.getByTestId("notes-error-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    ({ r } = notes({ entries: [] }));
    expect(textOf(r.getByTestId("notes-empty-all"))).toBe(
      "No notes yet. Private notes are only for you; a brief goes to Sam.",
    );
    ({ r } = notes({ entries: [], filter: "private" }));
    expect(textOf(r.getByTestId("notes-empty-private"))).toBe(
      "No private notes yet. Only you can see them.",
    );
    ({ r } = notes({ entries: [], filter: "brief" }));
    expect(textOf(r.getByTestId("notes-empty-brief"))).toBe(
      "No briefs sent yet.",
    );
  });

  it("refused: no notes", () => {
    const { r } = notes({ refused: true });
    expect(r.getByTestId("notes-refused")).toBeTruthy();
    expect(r.queryByTestId("notes-chips")).toBeNull();
  });
});

describe("ClientNotesActions (C3.8b)", () => {
  it("Add note and Send brief", () => {
    const onAddNote = jest.fn();
    const onSendBrief = jest.fn();
    const r = renderWithTheme(
      <ClientNotesActions onAddNote={onAddNote} onSendBrief={onSendBrief} />,
    );
    expect(r.getByText("Add note")).toBeTruthy();
    fireEvent.press(r.getByTestId("notes-add"));
    fireEvent.press(r.getByTestId("notes-send-brief"));
    expect(onAddNote).toHaveBeenCalledTimes(1);
    expect(onSendBrief).toHaveBeenCalledTimes(1);
  });
});
