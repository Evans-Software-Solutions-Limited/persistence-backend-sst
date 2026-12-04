import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { CoachApiError } from "../api/coachApi";
import { ClientPage } from "../clients/ClientPage";
import { ClientsListContainer } from "../clients/ClientsListContainer";
import {
  AiSummaryContainer,
  GENERATING_REREAD_MS,
} from "../clients/aiSummary/AiSummaryContainer";
import {
  AiSummaryView,
  type AiSummaryPlace,
  type AiSummaryState,
} from "../clients/aiSummary/AiSummaryView";
import {
  firstSummaryDay,
  summaryAge,
  summaryLines,
  summaryRange,
  summaryWeek,
} from "../clients/aiSummary/lib";
import type { WeeklySummary } from "../clients/aiSummary/types";
import {
  CLIENT_ID,
  fakeAiSummaryApi,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";

/** PER-128: the coach's AI weekly summary on the web (C3a, C8a, C10f, C10n). */

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => setOnline(true));

const NOW = new Date("2026-10-28T09:00:00.000Z").getTime();

const READY: WeeklySummary = {
  state: "ready",
  summary: "Legacy paragraph.",
  coversDate: "2026-10-27",
  generatedAt: "2026-10-28T06:00:00.000Z",
  canManualRefresh: false,
  headline:
    "Great training week and steady weight gain, but evening meals slipped twice.",
  areas: [
    { area: "checkIns", status: "info", text: "Weekly check-in in" },
    { area: "training", status: "good", text: "4 of 4 sessions · 3 PRs" },
    {
      area: "calories",
      status: "check",
      text: "Within 10% of the day’s target on 6 of 7 days",
    },
  ],
  ask: "ask about evening meals on busy work days.",
  weekOfProgramme: { week: 6, of: 12 },
  refreshing: false,
};

function show(
  state: AiSummaryState,
  place: AiSummaryPlace = "overview",
  onRetry = vi.fn(),
) {
  return render(
    <div className="persistence-coach">
      <AiSummaryView
        place={place}
        state={state}
        clientFirst="Sam"
        now={NOW}
        onRetry={onRetry}
      />
    </div>,
  );
}

describe("lib", () => {
  it("words the range, week, age, first day and area lines", () => {
    expect(summaryRange("2026-10-27")).toBe("21–27 Oct");
    expect(summaryRange("2026-11-03")).toBe("28 Oct–3 Nov");
    expect(summaryRange(null)).toBeNull();
    expect(summaryRange("nope")).toBeNull();
    expect(summaryWeek({ week: 6, of: 12 })).toBe("Week 6 of 12");
    expect(summaryWeek({ week: 2, of: null })).toBe("Week 2");
    expect(summaryWeek(null)).toBeNull();
    expect(summaryAge("2026-10-28T09:00:00.000Z", NOW)).toBe("just now");
    expect(summaryAge("2026-10-28T08:20:00.000Z", NOW)).toBe("40m ago");
    expect(summaryAge("2026-10-28T06:00:00.000Z", NOW)).toBe("3h ago");
    expect(summaryAge("2026-10-25T06:00:00.000Z", NOW)).toBe("3d ago");
    expect(summaryAge(null, NOW)).toBeNull();
    expect(summaryAge("x", NOW)).toBeNull();
    expect(firstSummaryDay("2026-11-09")).toBe("Mon 9 Nov");
    expect(firstSummaryDay(undefined)).toBeNull();
    expect(
      summaryLines([
        { area: "mealPlan", status: "check", text: "m" },
        { area: "checkIns", status: "info", text: "c" },
        { area: "training", status: "good", text: " " },
        { area: "body" as never, status: "good", text: "b" },
        { area: "calories", status: "odd" as never, text: "n" },
      ]).map((l) => [l.label, l.status]),
    ).toEqual([
      ["Nutrition", "info"],
      ["Meal plan", "check"],
      ["Check-in", "info"],
    ]);
  });
});

describe("AiSummaryView (presenter)", () => {
  it("Overview ready: C10f header, headline, area grid in canvas order, ask", () => {
    show({ kind: "ready", summary: READY, offlineAsOf: null });
    expect(
      screen.getByRole("heading", { name: "AI weekly summary · 21–27 Oct" }),
    ).toBeTruthy();
    // PER-203 (K2a): a violet title and "Updated 3h ago" alone.
    expect(
      screen.getByRole("heading", { name: "AI weekly summary · 21–27 Oct" })
        .className,
    ).toBe("ai-sum-title");
    expect(screen.getByText("Updated 3h ago")).toBeTruthy();
    expect(screen.getByText(READY.headline!)).toBeTruthy();
    const list = screen.getByRole("list", { name: "How Sam did, by area" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((i) => i.getAttribute("data-area"))).toEqual([
      "training",
      "calories",
      "checkIns",
    ]);
    // The dot's colour is said in words too.
    expect(items[1]!.textContent).toBe(
      "Nutritionworth a look: Within 10% of the day’s target on 6 of 7 days",
    );
    expect(
      items[0]!.querySelector(".ai-sum-dot")!.getAttribute("data-status"),
    ).toBe("good");
    expect(screen.getByText("Worth a check-in:")).toBeTruthy();
    expect(
      screen.getByText("ask about evening meals on busy work days."),
    ).toBeTruthy();
    // No Generate or Regenerate button (Brad, 29 Nov).
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("Overview: 'Ask Sam' opens the message thread, beside the ask (K2a)", () => {
    render(
      <MemoryRouter>
        <div className="persistence-coach">
          <AiSummaryView
            place="overview"
            state={{ kind: "ready", summary: READY, offlineAsOf: null }}
            clientFirst="Sam"
            now={NOW}
            onRetry={vi.fn()}
            askHref="/coach/clients/c1/messages"
          />
        </div>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("link", { name: "Ask Sam" }).getAttribute("href"),
    ).toBe("/coach/clients/c1/messages");
    expect(screen.getByText("Worth a check-in:")).toBeTruthy();
    // Still no Generate or Regenerate button (PER-156).
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("the C8a row never shows Ask, even with a link", () => {
    render(
      <MemoryRouter>
        <AiSummaryView
          place="row"
          state={{ kind: "ready", summary: READY, offlineAsOf: null }}
          clientFirst="Sam"
          now={NOW}
          onRetry={vi.fn()}
          askHref="/coach/clients/c1/messages"
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link", { name: "Ask Sam" })).toBeNull();
    expect(screen.getByText("Worth a check-in:")).toBeTruthy();
  });

  it("Overview ready without a programme says 'Updated'", () => {
    show({
      kind: "ready",
      summary: { ...READY, weekOfProgramme: null },
      offlineAsOf: null,
    });
    expect(screen.getByText("Updated 3h ago")).toBeTruthy();
  });

  it("Overview ready with neither week nor time has no meta line", () => {
    const { container } = show({
      kind: "ready",
      summary: { ...READY, weekOfProgramme: null, generatedAt: null },
      offlineAsOf: null,
    });
    expect(container.querySelector(".ai-sum-meta")).toBeNull();
  });

  it("a summary cached before PER-115 shows its paragraph alone", () => {
    show({
      kind: "ready",
      summary: { ...READY, headline: null },
      offlineAsOf: null,
    });
    expect(screen.getByText("Legacy paragraph.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText("Worth a check-in:")).toBeNull();
  });

  it("ready with no summary in it (no evidence) says so", () => {
    show({
      kind: "ready",
      summary: { ...READY, headline: null, summary: null },
      offlineAsOf: null,
    });
    expect(
      screen.getByRole("heading", { name: "AI weekly summary" }),
    ).toBeTruthy();
    expect(screen.getByText(/No summary yet/)).toBeTruthy();
  });

  it("offline: the last answer with its 'as of' time", () => {
    show({ kind: "ready", summary: READY, offlineAsOf: "09:14" });
    expect(
      screen.getByText("Offline · showing Sam's summary as of 09:14"),
    ).toBeTruthy();
    expect(screen.getByText(READY.headline!)).toBeTruthy();
  });

  it("C8 row: the violet eyebrow with the sparkle and 'Updated'", () => {
    const { container } = show(
      { kind: "ready", summary: READY, offlineAsOf: null },
      "row",
    );
    const h = screen.getByRole("heading", {
      name: "AI weekly summary · 21–27 Oct",
    });
    expect(h.className).toContain("eb");
    expect(container.querySelector('[data-icon="sparkle"]')).not.toBeNull();
    expect(screen.getByText("Updated 3h ago")).toBeTruthy();
    expect(screen.getByText("Worth a check-in:")).toBeTruthy();
    expect(
      container.querySelector('[data-slot="row-ai-summary"]'),
    ).not.toBeNull();
  });

  it("C8 row without a time has no 'Updated'", () => {
    show(
      {
        kind: "ready",
        summary: { ...READY, generatedAt: null },
        offlineAsOf: null,
      },
      "row",
    );
    expect(screen.queryByText(/Updated/)).toBeNull();
  });

  it("loading and generating", () => {
    const { container } = show({ kind: "loading" });
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByText("Loading…")).toBeTruthy();
    cleanup();
    show({ kind: "generating" });
    expect(screen.getByText("Generating today's summary…")).toBeTruthy();
  });

  it("first week, with and without its date", () => {
    show({ kind: "firstWeek", firstSummaryOn: "2026-11-09" });
    expect(screen.getByText(/First week, too early to say\./)).toBeTruthy();
    expect(screen.getByText("Mon 9 Nov")).toBeTruthy();
    cleanup();
    show({ kind: "firstWeek", firstSummaryOn: null });
    expect(screen.queryByText(/The first one comes on/)).toBeNull();
  });

  it("empty, unavailable, denied and errors", () => {
    show({ kind: "empty" });
    expect(screen.getByText(/No summary yet/)).toBeTruthy();
    cleanup();
    const onRetry = vi.fn();
    show({ kind: "unavailable" }, "overview", onRetry);
    expect(
      screen.getByText(/The AI summary isn't available right now\./),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    cleanup();
    show({ kind: "denied" });
    expect(
      screen.getByText("You no longer have access to Sam's AI summary."),
    ).toBeTruthy();
    cleanup();
    show({ kind: "error", offline: true });
    expect(
      screen.getByText(
        /You're offline\. Sam's AI summary will show when you're back online\./,
      ),
    ).toBeTruthy();
    cleanup();
    show({ kind: "error", offline: false });
    expect(
      screen.getByText(/We couldn't load Sam's AI summary\./),
    ).toBeTruthy();
  });
});

describe("AiSummaryContainer", () => {
  const PATH = "/coach/clients/:clientId/:tab?";
  const client = () =>
    new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const openOverview = (aiSummary = fakeAiSummaryApi(), qc = client()) =>
    renderCoach(<ClientPage />, {
      route: `/coach/clients/${CLIENT_ID}/overview`,
      path: PATH,
      api: fakeApi(),
      aiSummary,
      queryClient: qc,
    });

  it("loads, then fills the Overview's AI summary slot", async () => {
    const aiSummary = fakeAiSummaryApi({
      summary: vi.fn().mockResolvedValue(READY),
    });
    openOverview(aiSummary);
    expect(await screen.findByText(READY.headline!)).toBeTruthy();
    expect(aiSummary.summary).toHaveBeenCalledWith(CLIENT_ID);
    expect(screen.getByText("Worth a check-in:")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Ask Sam" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/messages`);
  });

  it("shows loading while the first read is out", async () => {
    let resolve: (v: WeeklySummary) => void = () => {};
    const aiSummary = fakeAiSummaryApi({
      summary: vi.fn(() => new Promise<WeeklySummary>((r) => (resolve = r))),
    });
    const { container } = openOverview(aiSummary);
    await waitFor(() =>
      expect(
        container.querySelector('[data-slot="ai-summary"] [aria-busy="true"]'),
      ).not.toBeNull(),
    );
    await act(async () => resolve(READY));
    expect(await screen.findByText(READY.headline!)).toBeTruthy();
  });

  it("offline keeps the last answer with its 'as of' time", async () => {
    const aiSummary = fakeAiSummaryApi({
      summary: vi.fn().mockResolvedValue(READY),
    });
    openOverview(aiSummary);
    await screen.findByText(READY.headline!);
    act(() => setOnline(false));
    expect(
      await screen.findByText(
        /Offline · showing Sam's summary as of \d\d:\d\d/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(READY.headline!)).toBeTruthy();
  });

  it("offline with nothing loaded says so; Try again reads again", async () => {
    const summary = vi
      .fn()
      .mockRejectedValueOnce(new CoachApiError(0, null, true))
      .mockResolvedValue(READY);
    openOverview(fakeAiSummaryApi({ summary }));
    expect(
      await screen.findByText(
        /You're offline\. Sam's AI summary will show when you're back online\./,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(READY.headline!)).toBeTruthy();
  });

  it("a refusal replaces a loaded summary and survives later failures", async () => {
    const summary = vi.fn().mockResolvedValue(READY);
    const qc = client();
    openOverview(fakeAiSummaryApi({ summary }), qc);
    await screen.findByText(READY.headline!);
    summary.mockRejectedValueOnce(new CoachApiError(403, { error: "x" }));
    await act(() => qc.refetchQueries({ queryKey: ["coach", "ai-summary"] }));
    expect(
      await screen.findByText("You no longer have access to Sam's AI summary."),
    ).toBeTruthy();
    expect(screen.queryByText(READY.headline!)).toBeNull();
    summary.mockRejectedValueOnce(new CoachApiError(0, null, true));
    await act(() => qc.refetchQueries({ queryKey: ["coach", "ai-summary"] }));
    expect(
      screen.getByText("You no longer have access to Sam's AI summary."),
    ).toBeTruthy();
  });

  it("the AI failing (503) is unavailable and isn't retried", async () => {
    const summary = vi
      .fn()
      .mockRejectedValue(new CoachApiError(503, { error: "ai_unavailable" }));
    // The container's own retry rule, not the test client's.
    const qc = new QueryClient();
    renderCoach(
      <AiSummaryContainer
        clientId={CLIENT_ID}
        clientName="Sam Patel"
        place="overview"
      />,
      {
        route: "/x",
        path: "/x",
        api: fakeApi(),
        aiSummary: fakeAiSummaryApi({ summary }),
        queryClient: qc,
      },
    );
    expect(
      await screen.findByText(/The AI summary isn't available right now\./),
    ).toBeTruthy();
    expect(summary).toHaveBeenCalledTimes(1);
  });

  it("a server error is tried twice more, then says so", async () => {
    const summary = vi
      .fn()
      .mockRejectedValue(new CoachApiError(500, { error: "boom" }));
    const qc = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    });
    renderCoach(
      <AiSummaryContainer
        clientId={CLIENT_ID}
        clientName="Sam Patel"
        place="overview"
      />,
      {
        route: "/x",
        path: "/x",
        api: fakeApi(),
        aiSummary: fakeAiSummaryApi({ summary }),
        queryClient: qc,
      },
    );
    expect(
      await screen.findByText(/We couldn't load Sam's AI summary\./),
    ).toBeTruthy();
    expect(summary).toHaveBeenCalledTimes(3);
  });

  it("while another request generates, it reads again shortly", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const summary = vi
      .fn()
      .mockResolvedValueOnce({ ...READY, state: "generating", headline: null })
      .mockResolvedValue(READY);
    openOverview(fakeAiSummaryApi({ summary }));
    expect(await screen.findByText("Generating today's summary…")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(GENERATING_REREAD_MS + 50);
    });
    expect(await screen.findByText(READY.headline!)).toBeTruthy();
    expect(summary).toHaveBeenCalledTimes(2);
  });

  it("generating, then a failed re-read (503): polling stops and it's unavailable", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const summary = vi
      .fn()
      .mockResolvedValueOnce({ ...READY, state: "generating", headline: null })
      .mockRejectedValue(new CoachApiError(503, { error: "ai_unavailable" }));
    openOverview(fakeAiSummaryApi({ summary }));
    expect(await screen.findByText("Generating today's summary…")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(GENERATING_REREAD_MS + 50);
    });
    expect(
      await screen.findByText(/The AI summary isn't available right now\./),
    ).toBeTruthy();
    expect(screen.queryByText("Generating today's summary…")).toBeNull();
    expect(summary).toHaveBeenCalledTimes(2);
    // No more polls: each one could call the AI.
    await act(async () => {
      vi.advanceTimersByTime(GENERATING_REREAD_MS * 4);
    });
    expect(summary).toHaveBeenCalledTimes(2);
    // Try again reads once more.
    summary.mockResolvedValueOnce(READY);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(READY.headline!)).toBeTruthy();
  });

  it("generating, then an offline re-read: the offline line with Try again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const summary = vi
      .fn()
      .mockResolvedValueOnce({ ...READY, state: "generating", headline: null })
      .mockRejectedValue(new CoachApiError(0, null, true));
    openOverview(fakeAiSummaryApi({ summary }));
    await screen.findByText("Generating today's summary…");
    await act(async () => {
      vi.advanceTimersByTime(GENERATING_REREAD_MS + 50);
    });
    expect(
      await screen.findByText(
        /You're offline\. Sam's AI summary will show when you're back online\./,
      ),
    ).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(GENERATING_REREAD_MS * 4);
    });
    expect(summary).toHaveBeenCalledTimes(2);
  });

  it("the C8 row reads the summary when it opens, and Overview reuses it", async () => {
    const summary = vi.fn().mockResolvedValue(READY);
    const qc = client();
    renderCoach(<ClientsListContainer />, {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi(),
      aiSummary: fakeAiSummaryApi({ summary }),
      queryClient: qc,
    });
    const toggle = await screen.findByRole("button", {
      name: "Show more for Sam Patel",
    });
    expect(summary).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    const hide = screen.getByRole("button", {
      name: "Hide more for Sam Patel",
    });
    const area = document.getElementById(hide.getAttribute("aria-controls")!)!;
    expect(await within(area).findByText(READY.headline!)).toBeTruthy();
    expect(
      within(area).getByRole("heading", {
        name: "AI weekly summary · 21–27 Oct",
      }),
    ).toBeTruthy();
    expect(summary).toHaveBeenCalledTimes(1);
    expect(qc.getQueryData(["coach", "ai-summary", CLIENT_ID])).toEqual(READY);
  });
});
