/**
 * PER-247: a coach's answered check-ins from before this week, from the cached
 * history so the list opens offline.
 */
import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { AthleteFormHistory } from "@/domain/models/athleteForms";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { PastCheckInsContainer } from "../PastCheckInsContainer";

const mockParams: { coachId?: string } = {};
const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));

const USER = "athlete-1";

const HISTORY: AthleteFormHistory = {
  items: [
    {
      requestId: "done-1",
      formId: "f1",
      title: "Weekly check-in",
      coach: { id: "ellie", name: "Ellie Hart" },
      trigger: "weekly",
      periodKey: "2026-W47",
      sentAt: "2026-11-22T09:00:00Z",
      dueAt: "2026-11-23T12:00:00Z",
      status: "completed",
      replaced: false,
      response: {
        id: "resp-1",
        submittedAt: "2026-11-22T10:14:00Z",
        late: false,
        answers: { energy: 4, front: { mediaId: "m1" } },
        reviewedAt: "2026-11-23T08:00:00Z",
        replyText: "Great week. Add 2.5 kg on Lower A.",
        version: {
          id: "v",
          version: 1,
          questions: [
            { id: "energy", type: "scale", prompt: "Energy", required: true },
            { id: "win", type: "short_text", prompt: "Win", required: false },
            { id: "front", type: "photo", prompt: "Front", required: false },
          ],
        },
      },
    },
  ],
  paused: [],
  nextCursor: null,
  asOf: "2026-11-29T09:00:00Z",
};

function setup(opts: {
  cached?: AthleteFormHistory | null;
  server?: AthleteFormHistory;
  online?: boolean;
  fail?: boolean;
}) {
  const api = new InMemoryApiAdapter();
  api.formHistory = opts.server ?? HISTORY;
  api.shouldFail = opts.fail ?? false;
  const storage = new InMemoryStorageAdapter();
  if (opts.cached) storage.cacheFormHistory(USER, opts.cached);
  const netInfo = new InMemoryNetInfoAdapter(opts.online ?? true);
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo,
  };
  const utils = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <PastCheckInsContainer />
    </AdapterProvider>,
  );
  return { api, ...utils };
}

// The list draws its rows on a timer, which could fire between two steps.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

beforeEach(() => {
  mockParams.coachId = "ellie";
  for (const fn of Object.values(mockRouter)) fn.mockClear();
  mockRouter.canGoBack.mockReturnValue(true);
});

describe("PastCheckInsContainer", () => {
  it("offline: lists that coach's answers with the reply, and opens one", async () => {
    const other = {
      ...HISTORY.items[0]!,
      requestId: "marcus-1",
      coach: { id: "marcus", name: "Marcus" },
    };
    const utils = setup({
      cached: { ...HISTORY, items: [...HISTORY.items, other] },
      online: false,
      fail: true,
    });
    await act(async () => {});
    expect(utils.getByText("Past check-ins")).toBeTruthy();
    expect(utils.getByText(/Ellie replied$/)).toBeTruthy();
    expect(utils.queryByTestId("coach-form-open-marcus-1")).toBeNull();
    fireEvent.press(utils.getByTestId("coach-form-open-done-1"));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/(app)/forms/past/[id]",
      params: { id: "done-1" },
    });
  });

  it("nothing is said until the first read lands, then that there are none", async () => {
    mockParams.coachId = undefined;
    const utils = setup({});
    expect(utils.queryByText("No check-ins yet.")).toBeNull();
    await act(async () => {});
    expect(utils.getByText("No check-ins yet.")).toBeTruthy();
  });

  it("follows the language", async () => {
    const utils = setup({ cached: HISTORY });
    await act(async () => {});
    try {
      await act(async () => setCurrentLanguage("de"));
      expect(utils.getByText("Frühere Check-ins")).toBeTruthy();
      expect(utils.getByText(/Ellie hat geantwortet$/)).toBeTruthy();
    } finally {
      await act(async () => setCurrentLanguage("en"));
    }
  });

  it("Back goes back, or to Plan when there's nowhere to go back to", async () => {
    const utils = setup({ cached: HISTORY });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("past-check-ins-back"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValue(false);
    fireEvent.press(utils.getByTestId("past-check-ins-back"));
    expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  });
});
