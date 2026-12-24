import type { ReactNode } from "react";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import type { ApiError } from "@/shared/errors";
import type { CoachWeeklySummary } from "@/domain/models/coachWeeklySummary";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  ClientWeeklySummaryContainer,
  GENERATING_REREAD_MS,
} from "../ClientWeeklySummaryContainer";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

const mockOnline = { value: true };
jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => mockOnline.value,
}));

/** PER-128: the iPhone AI weekly summary container, cache first. */

const CLIENT = "client-1";
const COACH = "trainer-1";

const NETWORK = {
  kind: "api",
  code: "network",
  status: 0,
  message: "Network",
} as ApiError;
const REFUSED = {
  kind: "api",
  code: "unknown",
  status: 403,
  message: "Forbidden",
} as ApiError;
const AI_DOWN = {
  kind: "api",
  code: "unknown",
  status: 503,
  message: "ai_unavailable",
} as ApiError;

const READY: CoachWeeklySummary = {
  state: "ready",
  summary: "Legacy text.",
  coversDate: "2026-10-27",
  generatedAt: "2026-10-28T06:00:00.000Z",
  canManualRefresh: false,
  headline:
    "Great training week and steady weight gain, but evening meals slipped twice.",
  areas: [
    { area: "training", status: "good", text: "4 of 4 sessions" },
    { area: "calories", status: "check", text: "Within 10% on 6 of 7 days" },
  ],
  ask: "ask about evening meals on busy work days.",
  weekOfProgramme: { week: 6, of: 12 },
  refreshing: false,
  readAt: "2026-10-28T09:14:00",
};

const GENERATING: CoachWeeklySummary = {
  ...READY,
  state: "generating",
  summary: null,
  headline: null,
  areas: [],
  ask: null,
  generatedAt: null,
};

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: COACH,
    email: "coach@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const storage = new InMemoryStorageAdapter();
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  return { adapters, api, storage };
}

function renderIn(adapters: Adapters, ui: ReactNode) {
  return renderWithTheme(
    <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>,
  );
}

const overview = (refreshKey = 0) => (
  <ClientWeeklySummaryContainer
    clientId={CLIENT}
    clientName="Sam Patel"
    place="overview"
    refreshKey={refreshKey}
  />
);

beforeEach(() => {
  mockOnline.value = true;
});

/**
 * First-load waits: RTL's own 1s `asyncUtilTimeout` (not jest's testTimeout)
 * governs `findBy*`, and on a busy two-core CI runner the cache read plus the
 * server read can miss it. It failed exactly that way on CI. Widened per call,
 * not globally (see AppleSignInButton.test.tsx); the poll still exits as soon
 * as the element appears.
 */
const LOAD = { timeout: 5000 };

describe("ClientWeeklySummaryContainer", () => {
  it("shows loading, then the summary read from the server, and saves it", async () => {
    const { adapters, api, storage } = makeAdapters();
    api.weeklySummaries.set(CLIENT, READY);
    const r = renderIn(adapters, overview());
    expect(r.getByTestId("section-ai-summary-loading")).toBeTruthy();
    expect(
      await r.findByText(
        "Great training week and steady weight gain, but evening meals slipped twice.",
        {},
        LOAD,
      ),
    ).toBeTruthy();
    expect(r.getByText("AI weekly summary · 21–27 Oct")).toBeTruthy();
    expect(api.weeklySummaryCalls).toEqual([CLIENT]);
    // The phone keeps the read, stamped with when it was read.
    const saved = storage.getCachedCoachClientWeeklySummary(COACH, CLIENT);
    expect(saved?.headline).toBe(READY.headline);
  });

  it("PER-190: 'Ask Sam' opens the thread through onAsk", async () => {
    const { adapters, api } = makeAdapters();
    api.weeklySummaries.set(CLIENT, READY);
    const onAsk = jest.fn();
    const r = renderIn(
      adapters,
      <ClientWeeklySummaryContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="overview"
        onAsk={onAsk}
      />,
    );
    fireEvent.press(
      await r.findByTestId("section-ai-summary-ask-button", {}, LOAD),
    );
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it("the first week shows its date", async () => {
    const { adapters } = makeAdapters();
    const r = renderIn(adapters, overview());
    expect(
      await r.findByTestId("section-ai-summary-first-week", {}, LOAD),
    ).toBeTruthy();
    expect(r.getByText("Fri 4 Dec")).toBeTruthy();
  });

  it("offline: shows the saved summary with its 'as of' time", async () => {
    mockOnline.value = false;
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientWeeklySummary(COACH, CLIENT, READY);
    api.weeklySummaryFailures.push(NETWORK);
    const r = renderIn(adapters, overview());
    expect(
      await r.findByTestId("section-ai-summary-headline", {}, LOAD),
    ).toBeTruthy();
    expect(r.getByText("Offline · as of 09:14")).toBeTruthy();
  });

  it("offline with nothing saved says so, and Try again reads again", async () => {
    mockOnline.value = false;
    const { adapters, api } = makeAdapters();
    // Every cold-start retry fails too.
    api.weeklySummaryFailures.push(NETWORK, NETWORK, NETWORK);
    const r = renderIn(adapters, overview());
    expect(
      await r.findByText(
        "You're offline. Sam's AI summary will show when you're back online.",
        {},
        { timeout: 8000 },
      ),
    ).toBeTruthy();
    mockOnline.value = true;
    api.weeklySummaries.set(CLIENT, READY);
    fireEvent.press(r.getByTestId("section-ai-summary-retry"));
    expect(
      await r.findByTestId("section-ai-summary-headline", {}, LOAD),
    ).toBeTruthy();
  }, 15000);

  it("a refusal drops the saved summary and never shows it again", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientWeeklySummary(COACH, CLIENT, READY);
    api.weeklySummaryFailures.push(REFUSED);
    const r = renderIn(adapters, overview());
    expect(
      await r.findByText(
        "You no longer have access to Sam's AI summary.",
        {},
        LOAD,
      ),
    ).toBeTruthy();
    expect(r.queryByTestId("section-ai-summary-headline")).toBeNull();
    await waitFor(
      () =>
        expect(
          storage.getCachedCoachClientWeeklySummary(COACH, CLIENT),
        ).toBeNull(),
      LOAD,
    );
  });

  it("the AI failing with nothing saved is unavailable, with no retry storm", async () => {
    const { adapters, api } = makeAdapters();
    api.weeklySummaryFailures.push(AI_DOWN);
    const r = renderIn(adapters, overview());
    expect(
      await r.findByText("The AI summary isn't available right now.", {}, LOAD),
    ).toBeTruthy();
    expect(api.weeklySummaryCalls).toHaveLength(1);
  });

  it("a refresh-key bump reads again; the first render doesn't read twice", async () => {
    const { adapters, api } = makeAdapters();
    api.weeklySummaries.set(CLIENT, READY);
    const r = renderIn(adapters, overview(0));
    await r.findByTestId("section-ai-summary-headline", {}, LOAD);
    expect(api.weeklySummaryCalls).toHaveLength(1);
    api.weeklySummaries.set(CLIENT, {
      ...READY,
      headline: "A newer summary.",
    });
    r.rerender(
      <AdapterProvider adapters={adapters}>{overview(1)}</AdapterProvider>,
    );
    expect(await r.findByText("A newer summary.", {}, LOAD)).toBeTruthy();
    expect(api.weeklySummaryCalls).toHaveLength(2);
  });

  it("while another device generates, it reads again shortly", async () => {
    jest.useFakeTimers();
    try {
      const { adapters, api } = makeAdapters();
      api.weeklySummaries.set(CLIENT, GENERATING);
      const r = renderIn(adapters, overview());
      await waitFor(() =>
        expect(r.getByTestId("section-ai-summary-generating")).toBeTruthy(),
      );
      expect(r.getByText("Generating today's summary…")).toBeTruthy();
      api.weeklySummaries.set(CLIENT, READY);
      await act(async () => {
        jest.advanceTimersByTime(GENERATING_REREAD_MS);
      });
      // A render that lands after the advance (a slow runner) restarts the
      // re-read timer; waitFor moves the fake clock on, so give it a full
      // re-read interval rather than its default second.
      await waitFor(
        () => expect(r.getByTestId("section-ai-summary-headline")).toBeTruthy(),
        { timeout: GENERATING_REREAD_MS * 2 },
      );
      expect(api.weeklySummaryCalls).toHaveLength(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("a 'generating' answer is never saved for offline", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientWeeklySummary(COACH, CLIENT, READY);
    api.weeklySummaries.set(CLIENT, GENERATING);
    const r = renderIn(adapters, overview());
    await r.findByTestId("section-ai-summary-generating", {}, LOAD);
    // The earlier saved summary stays; "generating" isn't written over it.
    expect(
      storage.getCachedCoachClientWeeklySummary(COACH, CLIENT)?.state,
    ).toBe("ready");
    r.unmount();
    // A generating row saved by an older build isn't shown offline.
    const second = makeAdapters();
    mockOnline.value = false;
    second.storage.cacheCoachClientWeeklySummary(COACH, CLIENT, GENERATING);
    second.api.weeklySummaryFailures.push(NETWORK, NETWORK, NETWORK);
    const offline = renderIn(second.adapters, overview());
    expect(
      await offline.findByText(
        "You're offline. Sam's AI summary will show when you're back online.",
        {},
        { timeout: 8000 },
      ),
    ).toBeTruthy();
    expect(offline.queryByTestId("section-ai-summary-generating")).toBeNull();
  }, 15000);

  it("generating, then a failed re-read: unavailable with Try again, no more reads", async () => {
    jest.useFakeTimers();
    try {
      const { adapters, api } = makeAdapters();
      api.weeklySummaries.set(CLIENT, GENERATING);
      const r = renderIn(adapters, overview());
      await waitFor(() =>
        expect(r.getByTestId("section-ai-summary-generating")).toBeTruthy(),
      );
      api.weeklySummaryFailures.push(AI_DOWN);
      await act(async () => {
        jest.advanceTimersByTime(GENERATING_REREAD_MS);
      });
      await waitFor(() =>
        expect(r.getByTestId("section-ai-summary-unavailable")).toBeTruthy(),
      );
      expect(r.queryByTestId("section-ai-summary-generating")).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(GENERATING_REREAD_MS * 4);
      });
      expect(api.weeklySummaryCalls).toHaveLength(2);
      api.weeklySummaries.set(CLIENT, READY);
      fireEvent.press(r.getByTestId("section-ai-summary-retry"));
      await waitFor(() =>
        expect(r.getByTestId("section-ai-summary-headline")).toBeTruthy(),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("in a C8 row: the headline and area lines, no ask", async () => {
    const { adapters, api } = makeAdapters();
    api.weeklySummaries.set(CLIENT, READY);
    const r = renderIn(
      adapters,
      <ClientWeeklySummaryContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="row"
      />,
    );
    expect(
      await r.findByTestId("section-row-ai-summary-headline", {}, LOAD),
    ).toBeTruthy();
    expect(r.getByTestId("section-row-ai-summary-area-training")).toBeTruthy();
    expect(r.queryByText("Worth a check-in:")).toBeNull();
  });
});

describe("ClientWeeklySummaryContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the first week's date sits inside the sentence, with one full stop", async () => {
    const { adapters } = makeAdapters();
    const r = renderIn(adapters, overview());
    await r.findByTestId("section-ai-summary-first-week", {}, LOAD);
    expect(leftAfterGerman(r)).toEqual([]);
    expect(r.getByText("Fr, 4. Dez.")).toBeTruthy();
    expect(
      r.getByText(
        "In der ersten Woche von Sam gibt es keine Übersicht. Die erste kommt nach einer vollen Woche, am Fr, 4. Dez.",
      ),
    ).toBeTruthy();
  });

  it("the headings around the server's own words", async () => {
    const { adapters, api } = makeAdapters();
    api.weeklySummaries.set(CLIENT, READY);
    const r = renderIn(adapters, overview());
    await r.findByTestId("section-ai-summary-headline", {}, LOAD);
    const server = new RegExp(
      [READY.headline!, ...READY.areas!.map((a) => a.text)].join("|"),
    );
    expect(leftAfterGerman(r).filter((text) => !server.test(text))).toEqual([]);
    expect(r.getByText("KI-Wochenübersicht · 21.–27. Okt.")).toBeTruthy();
  });

  it("offline with nothing saved", async () => {
    mockOnline.value = false;
    const { adapters, api } = makeAdapters();
    api.weeklySummaryFailures.push(NETWORK, NETWORK, NETWORK);
    const r = renderIn(adapters, overview());
    await r.findByTestId("section-ai-summary-error", {}, { timeout: 8000 });
    expect(leftAfterGerman(r)).toEqual([]);
  });
});
