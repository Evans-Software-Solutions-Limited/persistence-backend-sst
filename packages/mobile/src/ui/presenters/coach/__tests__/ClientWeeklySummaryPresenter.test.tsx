import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import type { WeeklySummaryView } from "@/domain/services/coachWeeklySummary.service";
import {
  ClientWeeklySummaryPresenter,
  type WeeklySummaryPlace,
} from "../ClientWeeklySummaryPresenter";

/** PER-128: each state of the iPhone AI weekly summary (C3b, C8c, C10n). */

const READY: WeeklySummaryView = {
  kind: "ready",
  range: "21–27 Oct",
  week: "week 6 of 12",
  updated: "Updated 3h ago",
  headline:
    "Great training week and steady weight gain, but evening meals slipped twice.",
  lines: [
    {
      area: "training",
      label: "Training",
      status: "good",
      text: "4 of 4 sessions · 3 PRs",
    },
    {
      area: "calories",
      label: "Nutrition",
      status: "check",
      text: "Within 10% of the day’s target on 6 of 7 days",
    },
    {
      area: "checkIns",
      label: "Check-in",
      status: "info",
      text: "Weekly check-in in: energy 4/5",
    },
  ],
  ask: "ask about evening meals on busy work days.",
  offlineAsOf: null,
};

function show(
  view: WeeklySummaryView,
  place: WeeklySummaryPlace = "overview",
  onRetry = jest.fn(),
) {
  return renderWithTheme(
    <ClientWeeklySummaryPresenter
      place={place}
      view={view}
      clientFirst="Sam"
      onRetry={onRetry}
    />,
  );
}

describe("ClientWeeklySummaryPresenter — Overview", () => {
  it("ready: title, updated, range and week, headline, area grid and ask", () => {
    const r = show(READY);
    expect(r.getByText("AI weekly summary")).toBeTruthy();
    expect(r.getByText("Updated 3h ago")).toBeTruthy();
    expect(r.getByText("21–27 Oct · week 6 of 12")).toBeTruthy();
    expect(
      r.getByText(READY.kind === "ready" ? READY.headline : ""),
    ).toBeTruthy();
    expect(r.getByText("Training")).toBeTruthy();
    expect(r.getByText("Nutrition")).toBeTruthy();
    expect(r.getByText("Check-in")).toBeTruthy();
    // One dot per area, coloured by status.
    expect(r.getByTestId("section-ai-summary-dot-training-good")).toBeTruthy();
    expect(r.getByTestId("section-ai-summary-dot-calories-check")).toBeTruthy();
    expect(r.getByTestId("section-ai-summary-dot-checkIns-info")).toBeTruthy();
    // The status is spoken, not colour alone.
    expect(
      r.getByTestId("section-ai-summary-area-calories").props
        .accessibilityLabel,
    ).toBe(
      "Nutrition, worth a look: Within 10% of the day’s target on 6 of 7 days",
    );
    expect(r.getByText("Worth a check-in:")).toBeTruthy();
    expect(r.queryByTestId("section-ai-summary-offline")).toBeNull();
    // No Generate or Regenerate button (Brad, 29 Nov).
    expect(r.queryByText(/Regenerate/)).toBeNull();
  });

  it("ready with no week, no areas, no ask and no time", () => {
    const r = show({
      ...READY,
      week: null,
      updated: null,
      lines: [],
      ask: null,
    } as WeeklySummaryView);
    expect(r.getByText("21–27 Oct")).toBeTruthy();
    expect(r.queryByTestId("section-ai-summary-updated")).toBeNull();
    expect(r.queryByText("Worth a check-in:")).toBeNull();
    expect(r.queryByText("Training")).toBeNull();
  });

  it("ready with nothing for the meta line leaves it out", () => {
    const r = show({ ...READY, range: null, week: null } as WeeklySummaryView);
    expect(r.queryByTestId("section-ai-summary-meta")).toBeNull();
  });

  it("offline: the saved summary with its 'as of' time", () => {
    const r = show({ ...READY, offlineAsOf: "09:14" } as WeeklySummaryView);
    expect(r.getByText("Offline · as of 09:14")).toBeTruthy();
    expect(r.getByTestId("section-ai-summary-headline")).toBeTruthy();
  });

  it("loading: skeleton bars", () => {
    const r = show({ kind: "loading" });
    expect(r.getByTestId("section-ai-summary-loading")).toBeTruthy();
  });

  it("generating: the canvas line and bars", () => {
    const r = show({ kind: "generating" });
    expect(r.getByText("Generating today's summary…")).toBeTruthy();
  });

  it("first week, with and without the first summary's date", () => {
    const r = show({ kind: "firstWeek", firstOn: "Sun 9 Nov" });
    expect(r.getByTestId("section-ai-summary-first-week")).toBeTruthy();
    expect(r.getByText(/First week, too early to say\./)).toBeTruthy();
    expect(r.getByText("Sun 9 Nov")).toBeTruthy();
    r.unmount();
    const bare = show({ kind: "firstWeek", firstOn: null });
    expect(bare.queryByText(/The first one comes on/)).toBeNull();
  });

  it("no evidence: the C1 empty line", () => {
    const r = show({ kind: "empty" });
    expect(
      r.getByText(
        "No summary yet — one will be generated from this client’s recent training and nutrition.",
      ),
    ).toBeTruthy();
  });

  it("unavailable, with Try again", () => {
    const onRetry = jest.fn();
    const r = show({ kind: "unavailable" }, "overview", onRetry);
    expect(
      r.getByText("The AI summary isn't available right now."),
    ).toBeTruthy();
    fireEvent.press(r.getByTestId("section-ai-summary-retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("refused: nothing saved shows", () => {
    const r = show({ kind: "refused" });
    expect(
      r.getByText("You no longer have access to Sam's AI summary."),
    ).toBeTruthy();
  });

  it("errors: offline and server, each with Try again", () => {
    const onRetry = jest.fn();
    const r = show({ kind: "error", offline: true }, "overview", onRetry);
    expect(
      r.getByText(
        "You're offline. Sam's AI summary will show when you're back online.",
      ),
    ).toBeTruthy();
    fireEvent.press(r.getByTestId("section-ai-summary-retry"));
    expect(onRetry).toHaveBeenCalled();
    r.unmount();
    const s = show({ kind: "error", offline: false });
    expect(s.getByText("We couldn't load Sam's AI summary.")).toBeTruthy();
  });
});

describe("ClientWeeklySummaryPresenter — C8 row", () => {
  it("ready: headline and compact area lines, without the ask or a title", () => {
    const r = show(READY, "row");
    expect(r.getByTestId("section-row-ai-summary-headline")).toBeTruthy();
    expect(
      r.getByTestId("section-row-ai-summary-dot-training-good"),
    ).toBeTruthy();
    expect(r.getByText("Nutrition")).toBeTruthy();
    expect(r.queryByText("Worth a check-in:")).toBeNull();
    expect(r.queryByText("AI weekly summary")).toBeNull();
  });

  it("offline row shows the 'as of' time", () => {
    const r = show(
      { ...READY, offlineAsOf: "09:14" } as WeeklySummaryView,
      "row",
    );
    expect(r.getByText("Offline · as of 09:14")).toBeTruthy();
  });

  it("first week and generating in a row", () => {
    const r = show({ kind: "firstWeek", firstOn: "Sun 9 Nov" }, "row");
    expect(r.getByTestId("section-row-ai-summary-first-week")).toBeTruthy();
    r.unmount();
    const g = show({ kind: "generating" }, "row");
    expect(g.getByTestId("section-row-ai-summary-generating")).toBeTruthy();
  });
});
