/**
 * PER-154 — a past response opened from "Done and missed" (C10p): the
 * coach's reply and the answers, from the cached history so it opens
 * offline; photos load their view link when online.
 */
import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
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
import { PastFormResponseContainer } from "../PastFormResponseContainer";
import {
  PHOTO_FAILED,
  PHOTO_NEEDS_CONNECTION,
  RESPONSE_GONE,
} from "@/ui/presenters/athleteForms/PastFormResponsePresenter";

const mockParams: { id: string } = { id: "done-1" };
const mockRouter = {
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
      <PastFormResponseContainer />
    </AdapterProvider>,
  );
  return { api, ...utils };
}

beforeEach(() => {
  mockParams.id = "done-1";
  for (const fn of Object.values(mockRouter)) fn.mockClear();
  mockRouter.canGoBack.mockReturnValue(true);
});

describe("PastFormResponseContainer", () => {
  it("shows the reply and the answers, and loads the photo when online", async () => {
    const utils = setup({ cached: HISTORY });
    await act(async () => {});
    expect(utils.getByText("Weekly check-in")).toBeTruthy();
    expect(utils.getByTestId("past-response-sent").props.children).toMatch(
      /^Sent /,
    );
    expect(utils.getByText("Ellie replied")).toBeTruthy();
    expect(utils.getByText("Great week. Add 2.5 kg on Lower A.")).toBeTruthy();
    expect(utils.getByText("4 / 5")).toBeTruthy();
    expect(utils.getByText("Not answered")).toBeTruthy();
    expect(utils.api.getMyMediaViewCalls).toEqual(["m1"]);
    expect(utils.getByTestId("past-response-photo").props.source).toMatchObject(
      {
        uri: "https://media.test/m1",
        cacheKey: "form-answer-m1",
      },
    );
  });

  it("offline: opens from the cache; the photo says it needs a connection", async () => {
    const utils = setup({ cached: HISTORY, online: false, fail: true });
    await act(async () => {});
    expect(utils.getByText("Great week. Add 2.5 kg on Lower A.")).toBeTruthy();
    expect(utils.getByText(PHOTO_NEEDS_CONNECTION)).toBeTruthy();
  });

  it("a photo link that fails keeps the placeholder", async () => {
    const utils = setup({ cached: HISTORY, fail: true });
    await act(async () => {});
    expect(utils.api.getMyMediaViewCalls).toEqual(["m1"]);
    expect(utils.getByText(PHOTO_FAILED)).toBeTruthy();
  });

  it("reads the server when nothing is cached yet", async () => {
    const utils = setup({ cached: null });
    await act(async () => {});
    expect(utils.getByText("Ellie replied")).toBeTruthy();
  });

  it("a response not on this phone says so; Back to Coach closes", async () => {
    mockParams.id = "nope";
    const utils = setup({ cached: HISTORY });
    await act(async () => {});
    expect(utils.getByText(RESPONSE_GONE)).toBeTruthy();
    fireEvent.press(utils.getByText("Back to Coach"));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("‹ Coach with nothing to go back to opens the Coach tab", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    const utils = setup({ cached: HISTORY });
    await act(async () => {});
    fireEvent.press(utils.getByTestId("past-close"));
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/(tabs)/train");
    expect(useTrainSegment.getState().segment).toBe("Training");
  });
});
