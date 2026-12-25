import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import {
  asOfTime,
  strengthLabel,
  workedLabel,
} from "@/domain/services/coachTrainingReview.service";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { ClientMusclesPresenter } from "@/ui/presenters/coach/ClientMusclesPresenter";
import { darkColours } from "@/ui/theme/colours";
import { ClientMusclesContainer } from "../ClientMusclesContainer";
import { EMPTY_REVIEW, REVIEW } from "./fixtures";

const mockProfile: { weightUnit: "kg" | "lb" | null } = { weightUnit: null };
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({
    payload: mockProfile.weightUnit
      ? { profile: { weightUnit: mockProfile.weightUnit } }
      : null,
  }),
}));

const COACH = "coach-1";
const CLIENT = "client-1";

function setup(opts: { online?: boolean; signedIn?: boolean } = {}): {
  api: InMemoryApiAdapter;
  storage: InMemoryStorageAdapter;
  render: (ui: React.ReactElement) => ReturnType<typeof renderWithTheme>;
  wrap: (ui: React.ReactElement) => React.ReactElement;
} {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession | null =
    opts.signedIn === false
      ? null
      : {
          accessToken: "t",
          refreshToken: "r",
          userId: COACH,
          email: "c@example.com",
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
  const netInfo = {
    isConnected: jest.fn(async () => opts.online ?? true),
    subscribe: jest.fn(() => () => {}),
  } as unknown as Adapters["netInfo"];
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo,
  };
  const wrap = (ui: React.ReactElement) => (
    <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>
  );
  const render = (ui: React.ReactElement) => renderWithTheme(wrap(ui));
  return { api, storage, render, wrap };
}

beforeEach(() => {
  mockProfile.weightUnit = null;
});

const network = {
  kind: "api" as const,
  code: "network" as const,
  message: "offline",
};

describe("C3 Overview muscles (PER-142)", () => {
  const overview = (onOpenTraining = jest.fn()) => (
    <ClientMusclesContainer
      clientId={CLIENT}
      clientName="Sam Patel"
      place="overview"
      onOpenTraining={onOpenTraining}
    />
  );

  it("reads the review, shows the top five, and keeps it for offline", async () => {
    const { api, storage, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const onOpen = jest.fn();
    const view = render(overview(onOpen));
    expect(view.getByTestId("muscles-overview-loading")).toBeTruthy();
    expect(await view.findByTestId("muscles-overview-row-quads")).toBeTruthy();
    expect(api.coachTrainingCalls).toEqual([CLIENT]);
    expect(storage.getCachedCoachClientTraining(COACH, CLIENT)).toEqual(REVIEW);
    expect(view.getByText("Muscles · last 7 days")).toBeTruthy();
    for (const m of ["quads", "back", "chest", "glutes", "hamstrings"]) {
      expect(view.getByTestId(`muscles-overview-row-${m}`)).toBeTruthy();
    }
    expect(view.queryByTestId("muscles-overview-row-shoulders")).toBeNull();
    expect(view.getByText("+4 more")).toBeTruthy();
    expect(
      view.getByLabelText("Quads, 14 sets, 6.4 t, PR this week"),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("muscles-overview-training"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("the map: violet by sets, gold where a PR trains the muscle", async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(overview());
    const map = await view.findByLabelText(workedLabel(REVIEW));
    expect(map.props.accessibilityRole).toBe("image");
    expect(
      view.UNSAFE_getAllByProps({
        id: "quadriceps",
        fill: darkColours.$gold,
      }).length,
    ).toBeGreaterThan(0);
    expect(
      view.UNSAFE_getAllByProps({ id: "chest", fill: "rgba(167,139,250,1)" })
        .length,
    ).toBeGreaterThan(0);
    expect(
      view.UNSAFE_getAllByProps({
        id: "deltoids",
        fill: "rgba(167,139,250,0.75)",
      }).length,
    ).toBeGreaterThan(0);
    expect(
      view.UNSAFE_getAllByProps({ accessibilityLabel: "male-body-front" }),
    ).toHaveLength(1);
  });

  it("the figure follows the client's profile sex", async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, { ...REVIEW, bodyType: "female" });
    const view = render(overview());
    await view.findByTestId("muscles-overview-row-quads");
    expect(
      view.UNSAFE_getAllByProps({ accessibilityLabel: "female-body-front" }),
    ).toHaveLength(1);
  });

  it('"+N more" opens every muscle in a drawer (C3.1e)', async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(overview());
    fireEvent.press(await view.findByTestId("muscles-overview-more"));
    expect(view.getByTestId("muscles-drawer")).toBeTruthy();
    expect(view.getByText("Sam · 4 sessions · 18.6 t lifted")).toBeTruthy();
    for (const r of REVIEW.worked) {
      expect(view.getByTestId(`muscles-drawer-row-${r.muscle}`)).toBeTruthy();
    }
    expect(
      view.getByText("Gold = a PR on a lift for that muscle this week."),
    ).toBeTruthy();
  });

  it("PRs hit: one card per lift, swipeable, in gold", async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(overview());
    expect(await view.findByText("PRS HIT · 3")).toBeTruthy();
    expect(view.getByText("Swipe")).toBeTruthy();
    expect(
      view.getByLabelText("3 personal records in the last 7 days"),
    ).toBeTruthy();
    expect(view.getByTestId("muscles-overview-pr-hip")).toBeTruthy();
    expect(view.getByText("142.5 kg × 3")).toBeTruthy();
    expect(view.getByText("Wed 21 Oct · Quads · glutes")).toBeTruthy();
    expect(view.getByText("Sat 24 Oct · Glutes")).toBeTruthy();
  });

  it("weights follow the coach's unit", async () => {
    mockProfile.weightUnit = "lb";
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(overview());
    expect(
      await view.findByLabelText("Quads, 14 sets, 14,110 lb, PR this week"),
    ).toBeTruthy();
    expect(view.getByText("314.2 lb × 3")).toBeTruthy();
  });

  it("Strength · 4 weeks: each muscle's lift and change, coloured", async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(overview());
    fireEvent.press(await view.findByTestId("muscles-overview-tab-strength"));
    expect(
      view.getByTestId("muscles-overview-tab-strength").props
        .accessibilityState,
    ).toEqual({ selected: true });
    expect(view.getByText("STRENGTH · 4 WEEKS")).toBeTruthy();
    expect(
      view.getByTestId("muscles-overview-strength-quads-record"),
    ).toBeTruthy();
    expect(view.getByTestId("muscles-overview-strength-chest-up")).toBeTruthy();
    expect(
      view.getByTestId("muscles-overview-strength-shoulders-down"),
    ).toBeTruthy();
    expect(
      view.getByTestId("muscles-overview-strength-back-flat"),
    ).toBeTruthy();
    expect(view.getByText("+4.2%")).toBeTruthy();
    expect(view.getByText("−2.0%")).toBeTruthy();
    expect(view.getByText(" · record")).toBeTruthy();
    expect(view.getByLabelText(strengthLabel(REVIEW.strength))).toBeTruthy();
    expect(
      view.UNSAFE_getAllByProps({ id: "deltoids", fill: darkColours.$error })
        .length,
    ).toBeGreaterThan(0);
    // No PR carousel on Strength; back to Worked brings it back.
    expect(view.queryByText("PRS HIT · 3")).toBeNull();
    fireEvent.press(view.getByTestId("muscles-overview-tab-worked"));
    expect(view.getByText("PRS HIT · 3")).toBeTruthy();
  });

  it("an empty week, and nothing to compare", async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, EMPTY_REVIEW);
    const view = render(overview());
    expect(await view.findByTestId("muscles-overview-empty")).toBeTruthy();
    expect(view.queryByText(/PRS HIT/)).toBeNull();
    expect(view.queryByTestId("muscles-overview-more")).toBeNull();
    fireEvent.press(view.getByTestId("muscles-overview-tab-strength"));
    expect(view.getByTestId("muscles-overview-strength-empty")).toBeTruthy();
  });

  it("offline: the kept answer with its time; a failed read can be retried", async () => {
    const { api, storage, render } = setup({ online: false });
    storage.cacheCoachClientTraining(COACH, CLIENT, REVIEW);
    api.coachTrainingResults.push(fail(network));
    const view = render(overview());
    expect(view.getByTestId("muscles-overview-row-quads")).toBeTruthy();
    expect(
      await view.findByText(
        `Offline · showing Sam's training as of ${asOfTime(REVIEW.asOf)}`,
      ),
    ).toBeTruthy();
  });

  it("offline with nothing kept, then back online", async () => {
    const { api, render } = setup();
    api.coachTrainingResults.push(fail(network));
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(overview());
    expect(
      await view.findByText(
        "You're offline. Sam's training loads when you're back online.",
      ),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("muscles-overview-retry"));
    expect(await view.findByTestId("muscles-overview-row-quads")).toBeTruthy();
  });

  it("a server failure says so", async () => {
    const { api, render } = setup();
    api.coachTrainingResults.push(
      fail({ kind: "api", code: "server", message: "boom", status: 500 }),
    );
    const view = render(overview());
    expect(
      await view.findByText("We couldn't load Sam's training."),
    ).toBeTruthy();
  });

  it("a refusal drops what was kept and shows nothing", async () => {
    const { storage, render } = setup();
    storage.cacheCoachClientTraining(COACH, CLIENT, REVIEW);
    // No review for this client: the server answers 404.
    const view = render(overview());
    expect(await view.findByTestId("muscles-overview-denied")).toBeTruthy();
    expect(storage.getCachedCoachClientTraining(COACH, CLIENT)).toBeNull();
    expect(view.queryByTestId("muscles-overview-tab-worked")).toBeNull();
    expect(
      view.getByText("Sam's training isn't shared with you any more."),
    ).toBeTruthy();
  });

  it("signed out: nothing is read", async () => {
    const { api, render } = setup({ signedIn: false });
    const view = render(overview());
    await act(async () => {});
    expect(api.coachTrainingCalls).toEqual([]);
    expect(view.getByTestId("muscles-overview-loading")).toBeTruthy();
  });

  it("pull-to-refresh reads again", async () => {
    const { api, render, wrap } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(
      <ClientMusclesContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="training"
        refreshKey={0}
      />,
    );
    await view.findByTestId("muscles-training-row-quads");
    expect(view.getByText("Muscles")).toBeTruthy();
    expect(view.queryByTestId("muscles-training-training")).toBeNull();
    // C3.1c shows the top four.
    expect(view.queryByTestId("muscles-training-row-hamstrings")).toBeNull();
    expect(view.getByText("+5 more")).toBeTruthy();
    view.rerender(
      wrap(
        <ClientMusclesContainer
          clientId={CLIENT}
          clientName="Sam Patel"
          place="training"
          refreshKey={1}
        />,
      ),
    );
    await waitFor(() => expect(api.coachTrainingCalls).toHaveLength(2));
  });

  it("a late answer after leaving is dropped", async () => {
    const { api, storage, render } = setup();
    let answer!: (r: ReturnType<typeof ok<typeof REVIEW>>) => void;
    jest
      .spyOn(api, "getCoachClientTrainingReview")
      .mockImplementation(() => new Promise((res) => (answer = res)));
    const view = render(
      <ClientMusclesContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="row"
      />,
    );
    await waitFor(() => expect(answer).toBeDefined());
    view.unmount();
    await act(async () => answer(ok(REVIEW)));
    expect(storage.getCachedCoachClientTraining(COACH, CLIENT)).toBeNull();
  });
});

describe("overlapping reads (Inspector Brad, #594)", () => {
  it("an older answer can't bring back what a newer refusal cleared", async () => {
    const { api, storage, render, wrap } = setup();
    storage.cacheCoachClientTraining(COACH, CLIENT, REVIEW);
    const answers: ((r: Parameters<typeof Promise.resolve>[0]) => void)[] = [];
    jest
      .spyOn(api, "getCoachClientTrainingReview")
      .mockImplementation(
        () => new Promise((res) => answers.push(res as never)),
      );
    const el = (key: number) => (
      <ClientMusclesContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="overview"
        refreshKey={key}
      />
    );
    const view = render(el(0));
    await waitFor(() => expect(answers).toHaveLength(1));
    // Pull-to-refresh while the first read is still out.
    view.rerender(wrap(el(1)));
    await waitFor(() => expect(answers).toHaveLength(2));
    // The newer read is refused first…
    await act(async () =>
      answers[1]!(
        fail({ kind: "api", code: "server", message: "No", status: 403 }),
      ),
    );
    expect(view.getByTestId("muscles-overview-denied")).toBeTruthy();
    // …then the older 200 lands: it is dropped.
    await act(async () => answers[0]!(ok(REVIEW)));
    expect(view.getByTestId("muscles-overview-denied")).toBeTruthy();
    expect(storage.getCachedCoachClientTraining(COACH, CLIENT)).toBeNull();
  });
});

describe("an older refusal (Inspector Brad, #594 round 2)", () => {
  it("is still applied, so a later offline failure can't keep the review", async () => {
    const { api, storage, render, wrap } = setup();
    storage.cacheCoachClientTraining(COACH, CLIENT, REVIEW);
    const answers: ((r: unknown) => void)[] = [];
    jest
      .spyOn(api, "getCoachClientTrainingReview")
      .mockImplementation(
        () => new Promise((res) => answers.push(res as never)),
      );
    const el = (key: number) => (
      <ClientMusclesContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="overview"
        refreshKey={key}
      />
    );
    const view = render(el(0));
    await waitFor(() => expect(answers).toHaveLength(1));
    view.rerender(wrap(el(1)));
    await waitFor(() => expect(answers).toHaveLength(2));
    // The older (mount) read is refused…
    await act(async () =>
      answers[0]!(
        fail({ kind: "api", code: "server", message: "No", status: 403 }),
      ),
    );
    expect(storage.getCachedCoachClientTraining(COACH, CLIENT)).toBeNull();
    expect(view.getByTestId("muscles-overview-denied")).toBeTruthy();
    // …then the newer one fails offline: still nothing shown or kept.
    await act(async () => answers[1]!(fail(network)));
    expect(view.getByTestId("muscles-overview-denied")).toBeTruthy();
    expect(storage.getCachedCoachClientTraining(COACH, CLIENT)).toBeNull();
  });
});

describe("C8c expanded row", () => {
  it("the small map, the top three, the PRs; no tabs or heading", async () => {
    const { api, render } = setup();
    api.coachTrainingReviews.set(CLIENT, REVIEW);
    const view = render(
      <ClientMusclesContainer
        clientId={CLIENT}
        clientName="Sam Patel"
        place="row"
      />,
    );
    expect(await view.findByTestId("muscles-row-row-quads")).toBeTruthy();
    expect(view.queryByTestId("muscles-row-row-glutes")).toBeNull();
    expect(view.getByText("+6 more")).toBeTruthy();
    expect(view.getByText("PRS HIT · 3")).toBeTruthy();
    expect(view.queryByTestId("muscles-row-tab-worked")).toBeNull();
    expect(view.queryByText("Muscles · last 7 days")).toBeNull();
  });
});

describe("ClientMusclesPresenter", () => {
  it("PER-225: Workouts not shared says Not shared, even with a kept review", () => {
    const view = renderWithTheme(
      <ClientMusclesPresenter
        place="training"
        review={REVIEW}
        denied={false}
        notShared
        failed={false}
        offlineAsOf={null}
        clientFirst="Sam"
        onRetry={jest.fn()}
      />,
    );
    expect(view.getByTestId("muscles-training-not-shared")).toBeTruthy();
    expect(
      view.getByText(
        "Not shared. Only Sam can change this, from Train › Plan.",
      ),
    ).toBeTruthy();
    expect(view.queryByTestId("muscles-training-more")).toBeNull();
  });

  it("one PR reads in the singular; the drawer closes", () => {
    const view = renderWithTheme(
      <ClientMusclesPresenter
        place="training"
        review={{ ...REVIEW, prsHit: [REVIEW.prsHit[0]!] }}
        denied={false}
        failed={false}
        offlineAsOf={null}
        clientFirst="Sam"
        onRetry={jest.fn()}
      />,
    );
    expect(
      view.getByLabelText("1 personal record in the last 7 days"),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("muscles-training-more"));
    const sheet = view.getByTestId("gorhom-bottom-sheet");
    act(() => {
      (sheet.props.onClose as () => void)();
    });
  });
});
