import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { ScrollView, StyleSheet } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { CoachPhotosApiError } from "@/domain/models/coachProgressPhotos";
import type { AuthSession } from "@/domain/ports/auth.port";
import type { ProgressPhotoSet } from "@/domain/models/progressPhotos";
import { fail, ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { COACH_PHOTOS_REFRESH_MS } from "@/ui/hooks/useCoachClientPhotos";
import { ClientPhotosContainer } from "../ClientPhotosContainer";
import { ClientPhotoCompareContainer } from "../ClientPhotoCompareContainer";
import { firstNameOf, photosState, showingOffline } from "../coachPhotoViews";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockParams: {
  id?: string;
  name?: string;
  pose?: string;
  setId?: string;
} = {};
/** Focus callbacks of mounted screens; calling them = coming back. */
const mockFocus = new Set<() => void>();
/** The compare screen's own options: the back swipe is off off the Overview. */
const mockSetOptions = jest.fn();
const backSwipe = () => mockSetOptions.mock.calls.at(-1)?.[0]?.gestureEnabled;
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const React = jest.requireActual("react") as typeof import("react");
    React.useEffect(() => {
      mockFocus.add(cb);
      cb();
      return () => {
        mockFocus.delete(cb);
      };
    }, [cb]);
  },
}));
const refocus = () =>
  act(() => {
    for (const cb of [...mockFocus]) cb();
  });
const mockProfile: { weightUnit: "kg" | "lb" | null } = { weightUnit: null };
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({
    payload: mockProfile.weightUnit
      ? { profile: { weightUnit: mockProfile.weightUnit } }
      : null,
  }),
}));

type Node = ReturnType<ReturnType<typeof renderWithTheme>["getByTestId"]>;

/** Every string under a rendered node, joined. */
function textOf(node: Node): string {
  return node.children
    .map((c: string | Node) => (typeof c === "string" ? c : textOf(c)))
    .join("");
}

function widthOf(node: Node): unknown {
  return StyleSheet.flatten(node.props.style)?.width;
}

const COACH = "coach-1";
const CLIENT = "client-1";

function serverSet(
  id: string,
  takenOn: string,
  kg: number | null = null,
  bodyFat: number | null = null,
): ProgressPhotoSet {
  return {
    id,
    takenOn,
    source: "self",
    status: "ready",
    createdAt: `${takenOn}T09:00:00.000Z`,
    updatedAt: `${takenOn}T09:00:00.000Z`,
    photos: (["front", "side", "back"] as const).map((pose) => ({
      id: `${id}-${pose}`,
      pose,
      bytes: 10,
      width: null,
      height: null,
      url: `https://view.test/${id}/${pose}.jpg?sig=1`,
      expiresAt: "2026-11-27T10:05:00.000Z",
    })),
    weight: kg == null ? null : { kg, measuredAt: `${takenOn}T07:00:00.000Z` },
    bodyFat:
      bodyFat == null
        ? null
        : { percentage: bodyFat, measuredAt: `${takenOn}T07:00:00.000Z` },
  };
}

const CANVAS = [
  serverSet("s26", "2026-10-26", 82.4, 14.5),
  serverSet("s19", "2026-10-19", 82.0),
  serverSet("s12", "2026-10-12"),
  serverSet("s05", "2026-10-05"),
  serverSet("s28", "2026-09-28"),
  serverSet("s15", "2026-09-15", 80.2, 15.2),
];

function denied(denial: CoachPhotosApiError["denial"]): CoachPhotosApiError {
  return { kind: "api", code: "server", status: 403, message: "No", denial };
}

function setup(opts: { online?: boolean } = {}) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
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
  jest.clearAllMocks();
  mockFocus.clear();
  for (const k of Object.keys(mockParams)) {
    delete mockParams[k as keyof typeof mockParams];
  }
  mockProfile.weightUnit = null;
});
afterEach(() => {
  jest.useRealTimers();
});

describe("C3.4b Photos tab (PER-138)", () => {
  const tab = () => (
    <ClientPhotosContainer clientId={CLIENT} clientName="Sam Patel" />
  );

  it("shows the latest set, then the earlier sets, and caches the read", async () => {
    const { api, storage, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab());
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    expect(api.coachClientPhotoCalls).toEqual([CLIENT]);
    expect(view.getByText("All sets · 5")).toBeTruthy();
    for (const d of ["19 Oct", "12 Oct", "5 Oct", "28 Sep", "15 Sep"]) {
      expect(view.getByText(d)).toBeTruthy();
    }
    // Images are cached by photo id, never by the expiring link.
    const front = view.getByTestId("client-photos-latest-Front");
    expect(front).toBeTruthy();
    expect(
      storage.getCachedCoachClientPhotos(COACH, CLIENT)?.sets,
    ).toHaveLength(6);
  });

  it("Compare, a latest photo and an earlier set open the compare", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab());
    await view.findByText("Latest · 26 Oct");
    fireEvent.press(view.getByTestId("client-photos-compare"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/photos-compare",
      params: { id: CLIENT, name: "Sam Patel" },
    });
    fireEvent.press(view.getByTestId("client-photos-latest-Side"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/photos-compare",
      params: { id: CLIENT, name: "Sam Patel", pose: "side" },
    });
    fireEvent.press(view.getByTestId("client-photos-set-s12"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/photos-compare",
      params: { id: CLIENT, name: "Sam Patel", setId: "s12" },
    });
  });

  it("one set: no Compare, and the latest photos don't open it", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, [CANVAS[0]!]);
    const view = render(
      <ClientPhotosContainer clientId={CLIENT} clientName={null} />,
    );
    await view.findByText("Latest · 26 Oct");
    expect(view.queryByTestId("client-photos-compare")).toBeNull();
    expect(view.queryByTestId("client-photos-all")).toBeNull();
    fireEvent.press(view.getByTestId("client-photos-latest-Front"));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("no photos yet", async () => {
    const { render } = setup();
    const view = render(tab());
    expect(await view.findByTestId("client-photos-empty")).toBeTruthy();
    expect(view.getByText("No photos yet")).toBeTruthy();
  });

  it.each([
    ["not_shared", "Sam hasn't shared photos with you"],
    ["photos_off", "Photos are off for Sam"],
    ["ended", "Coaching has ended"],
  ] as const)("refused: %s", async (denial, title) => {
    const { api, storage, render } = setup();
    // Photos seen before stay hidden once the server refuses.
    storage.cacheCoachClientPhotos(COACH, CLIENT, {
      sets: CANVAS,
      asOf: "2026-11-26T10:00:00.000Z",
    });
    api.coachClientPhotoFailures.push(denied(denial));
    const view = render(tab());
    expect(await view.findByText(title)).toBeTruthy();
    expect(view.getByTestId(`client-photos-${denial}`)).toBeTruthy();
    expect(view.queryByText("Latest · 26 Oct")).toBeNull();
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
  });

  it("offline: shows the last read with a note; images already viewed come from the cache", async () => {
    const { api, storage, render } = setup({ online: false });
    storage.cacheCoachClientPhotos(COACH, CLIENT, {
      sets: CANVAS,
      asOf: "2026-11-26T10:00:00.000Z",
    });
    api.coachClientPhotoFailures.push({
      kind: "api",
      code: "network",
      message: "offline",
    });
    const view = render(tab());
    expect(view.getByText("Latest · 26 Oct")).toBeTruthy();
    expect(await view.findByTestId("client-photos-offline")).toBeTruthy();
  });

  it("offline with nothing on the phone, then a server failure, can be retried", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    api.coachClientPhotoFailures.push(
      { kind: "api", code: "timeout", message: "slow" },
      { kind: "api", code: "server", status: 500, message: "boom" },
    );
    const view = render(tab());
    expect(await view.findByTestId("client-photos-offline_empty")).toBeTruthy();
    fireEvent.press(view.getByTestId("client-photos-retry"));
    expect(await view.findByTestId("client-photos-error")).toBeTruthy();
    fireEvent.press(view.getByTestId("client-photos-retry"));
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
  });

  it("coming back from a refused compare shows the refusal, not the old photos", async () => {
    const { api, storage, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab());
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    // Coaching ends; compare opens on top and gets the refusal.
    mockParams.id = CLIENT;
    mockParams.name = "Sam Patel";
    api.coachClientPhotoFailures.push(denied("ended"), denied("ended"));
    const compare = render(<ClientPhotoCompareContainer />);
    expect(await compare.findByText("Coaching has ended")).toBeTruthy();
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    compare.unmount();
    // Back on the client page: the tab re-reads.
    expect(view.getByText("Latest · 26 Oct")).toBeTruthy();
    refocus();
    expect(await view.findByTestId("client-photos-ended")).toBeTruthy();
    expect(view.queryByText("Latest · 26 Oct")).toBeNull();
    expect(api.coachClientPhotoCalls).toHaveLength(3);
  });

  it("coming back offline after compare dropped the list doesn't show it", async () => {
    const { api, storage, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab());
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    storage.clearCachedCoachClientPhotos(COACH, CLIENT);
    api.coachClientPhotoFailures.push({
      kind: "api",
      code: "network",
      message: "offline",
    });
    refocus();
    expect(await view.findByTestId("client-photos-offline_empty")).toBeTruthy();
  });

  it("the coach's own account pending deletion is a failure and keeps the saved photos", async () => {
    const { api, storage, render } = setup();
    storage.cacheCoachClientPhotos(COACH, CLIENT, {
      sets: CANVAS,
      asOf: "2026-11-26T10:00:00.000Z",
    });
    // The adapter gives `account_deleted` no denial (see its test).
    api.coachClientPhotoFailures.push({
      kind: "api",
      code: "server",
      status: 403,
      message: "Restore it to continue coaching.",
    });
    const view = render(tab());
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(1));
    expect(view.getByText("Latest · 26 Oct")).toBeTruthy();
    expect(view.queryByText("Coaching has ended")).toBeNull();
    expect(
      storage.getCachedCoachClientPhotos(COACH, CLIENT)?.sets,
    ).toHaveLength(6);
  });

  it("reads again on pull-to-refresh and every 4 minutes, for fresh links", async () => {
    jest.useFakeTimers();
    const { api, render, wrap } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab());
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(1));
    view.rerender(
      wrap(
        <ClientPhotosContainer
          clientId={CLIENT}
          clientName="Sam Patel"
          refreshKey={1}
        />,
      ),
    );
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(2));
    await act(async () => {
      jest.advanceTimersByTime(COACH_PHOTOS_REFRESH_MS);
    });
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(3));
    view.unmount();
  });
});

describe("C3.4c photo compare (PER-138)", () => {
  beforeEach(() => {
    mockParams.id = CLIENT;
    mockParams.name = "Sam Patel";
  });

  it("compares the first and latest front photos, with the strip and all dates", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    expect(await view.findByLabelText(/^Left date: 15 Sep\./)).toBeTruthy();
    expect(view.getByLabelText(/^Right date: 26 Oct\./)).toBeTruthy();
    expect(view.getByLabelText("Front · 15 Sep")).toBeTruthy();
    expect(view.getByLabelText("Front · 26 Oct")).toBeTruthy();
    expect(textOf(view.getByTestId("photo-compare-weight"))).toBe(
      "80.2→82.4Weight kg",
    );
    expect(textOf(view.getByTestId("photo-compare-bodyfat"))).toBe(
      "15.2→14.5Body fat %",
    );
    expect(textOf(view.getByTestId("photo-compare-apart"))).toBe("6wkApart");
    expect(view.getByText("All dates · 6 sets")).toBeTruthy();
    expect(
      view.getByText(
        "Only Sam and your other coaches see these. They disappear for you if coaching ends.",
      ),
    ).toBeTruthy();
    fireEvent.press(view.getByTestId("photo-compare-back"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("shows both date pickers as soon as it opens (PER-158)", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    // No tap first: both pickers are on screen with the first and latest dates.
    expect(await view.findByLabelText(/^Left date: 15 Sep\./)).toBeTruthy();
    expect(view.getByLabelText(/^Right date: 26 Oct\./)).toBeTruthy();
    expect(view.getByTestId("photo-compare-left")).toBeTruthy();
    expect(view.getByTestId("photo-compare-right")).toBeTruthy();
  });

  it("opens on a set against the latest, on the chosen pose, in the coach's unit", async () => {
    mockParams.setId = "s19";
    mockParams.pose = "back";
    mockProfile.weightUnit = "lb";
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    expect(await view.findByLabelText("Back · 19 Oct")).toBeTruthy();
    expect(view.getByLabelText("Back · 26 Oct")).toBeTruthy();
    expect(textOf(view.getByTestId("photo-compare-weight"))).toBe(
      "180.8→181.7Weight lb",
    );
    expect(textOf(view.getByTestId("photo-compare-apart"))).toBe("1wkApart");
  });

  it("switches pose; each date opens a list in a sheet; a thumbnail fills the side last opened", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    await view.findByLabelText(/^Left date: 15 Sep\./);
    const sideDates = () =>
      ["left", "right"].map(
        (slot) =>
          view
            .getByTestId(`photo-compare-${slot}`)
            .props.accessibilityLabel.match(/date: (\d+ \w+)\./)[1],
      );
    fireEvent.press(view.getByTestId("photo-compare-pose-Side"));
    expect(view.getByLabelText("Side · 15 Sep")).toBeTruthy();

    // A date opens its list (the sheet), and a pick closes it.
    fireEvent.press(view.getByTestId("photo-compare-left"));
    expect(
      view.getByTestId("photo-compare-left").props.accessibilityState,
    ).toMatchObject({ selected: true, expanded: true });
    expect(view.getByText("Left photo")).toBeTruthy();
    expect(
      view.getByTestId("photo-compare-left-dates-s15").props.accessibilityState,
    ).toMatchObject({ selected: true });
    fireEvent.press(view.getByTestId("photo-compare-left-dates-s28"));
    expect(sideDates()).toEqual(["28 Sep", "26 Oct"]);
    expect(
      view.getByTestId("photo-compare-left").props.accessibilityState,
    ).toMatchObject({ expanded: false });

    fireEvent.press(view.getByTestId("photo-compare-right"));
    fireEvent.press(view.getByTestId("photo-compare-right-dates-s12"));
    expect(sideDates()).toEqual(["28 Sep", "12 Oct"]);
    expect(textOf(view.getByTestId("photo-compare-apart"))).toBe("2wkApart");

    // A thumbnail fills the side last opened (the right).
    fireEvent.press(view.getByTestId("photo-compare-thumb-s19"));
    expect(sideDates()).toEqual(["28 Sep", "19 Oct"]);
    expect(
      view.getByTestId("photo-compare-thumb-s19").props.accessibilityState,
    ).toMatchObject({ selected: true });

    // The other side's date swaps them; so does ⇄.
    fireEvent.press(view.getByTestId("photo-compare-thumb-s28"));
    expect(sideDates()).toEqual(["19 Oct", "28 Sep"]);
    fireEvent.press(view.getByTestId("photo-compare-swap"));
    expect(sideDates()).toEqual(["28 Sep", "19 Oct"]);
    // Placed, not sorted: the strip still reads oldest → newest.
    expect(textOf(view.getByTestId("photo-compare-apart"))).toBe("3wkApart");
  });

  it("Brad, 15 Dec: the photos aren't buttons; the page scrolls only when it can't fit", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    await view.findByLabelText(/^Left date: 15 Sep\./);
    for (const slot of ["left", "right"]) {
      const tile = view.getByTestId(`photo-compare-tile-${slot}`);
      expect(tile.props.accessibilityRole).toBeUndefined();
      expect(tile.props.onClick).toBeUndefined();
    }
    // Everything fits: the page is fixed, so a wipe drag can't scroll it.
    const page = view.getByTestId("photo-compare-scroll");
    fireEvent(page, "layout", {
      nativeEvent: { layout: { width: 390, height: 700, x: 0, y: 0 } },
    });
    fireEvent(page, "contentSizeChange", 390, 700);
    expect(view.getByTestId("photo-compare-scroll").props.scrollEnabled).toBe(
      false,
    );
    // The rows don't fit (a small phone, larger text): it scrolls.
    fireEvent(page, "contentSizeChange", 390, 760);
    expect(view.getByTestId("photo-compare-scroll").props.scrollEnabled).toBe(
      true,
    );
    // While a finger is on the wipe the page holds still, then scrolls again.
    fireEvent.press(view.getByTestId("photo-compare-mode-wipe"));
    const wipe = view.getByTestId("photo-compare-wipe");
    fireEvent(wipe, "responderGrant", { nativeEvent: { locationX: 10 } });
    expect(view.getByTestId("photo-compare-scroll").props.scrollEnabled).toBe(
      false,
    );
    fireEvent(wipe, "responderRelease");
    expect(view.getByTestId("photo-compare-scroll").props.scrollEnabled).toBe(
      true,
    );
    fireEvent(wipe, "responderGrant", { nativeEvent: { locationX: 10 } });
    fireEvent(wipe, "responderTerminate");
    expect(view.getByTestId("photo-compare-scroll").props.scrollEnabled).toBe(
      true,
    );
    // The thumbnails still scroll sideways on their own.
    const rows = view
      .UNSAFE_queryAllByType(ScrollView)
      .filter((x) => x.props.horizontal);
    expect(rows).toHaveLength(1);
  });

  it("wipes between the two dates by dragging, or with accessibility actions", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    await view.findByLabelText(/^Left date: 15 Sep\./);
    expect(
      view.getByTestId("photo-compare-mode-overview").props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(backSwipe()).toBe(true);
    fireEvent.press(view.getByTestId("photo-compare-mode-wipe"));
    expect(
      view.getByTestId("photo-compare-mode-wipe").props.accessibilityState,
    ).toMatchObject({ selected: true });
    // Brad, 15 Dec: a drag on the wipe must never swipe back a screen.
    expect(backSwipe()).toBe(false);
    const wipe = view.getByTestId("photo-compare-wipe");
    fireEvent(wipe, "layout", {
      nativeEvent: { layout: { width: 350, height: 300, x: 0, y: 0 } },
    });
    expect(widthOf(view.getByTestId("photo-compare-wipe-left"))).toBe(175);
    fireEvent(wipe, "responderMove", { nativeEvent: { locationX: 70 } });
    expect(widthOf(view.getByTestId("photo-compare-wipe-left"))).toBe(70);
    fireEvent(wipe, "responderGrant", { nativeEvent: { locationX: 9999 } });
    expect(widthOf(view.getByTestId("photo-compare-wipe-left"))).toBe(350);
    fireEvent(wipe, "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });
    expect(wipe.props.accessibilityValue).toMatchObject({ now: 90 });
    fireEvent(wipe, "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    expect(wipe.props.accessibilityValue).toMatchObject({ now: 100 });
    fireEvent.press(view.getByTestId("photo-compare-mode-overview"));
    expect(view.queryByTestId("photo-compare-wipe")).toBeNull();
    expect(backSwipe()).toBe(true);
  });

  it("Side by side fills a landscape screen; a date opens its list; close goes back", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    await view.findByLabelText(/^Left date: 15 Sep\./);
    fireEvent.press(view.getByTestId("photo-compare-mode-side"));
    expect(view.getByTestId("photo-compare-landscape")).toBeTruthy();
    expect(view.queryByTestId("photo-compare")).toBeNull();
    expect(backSwipe()).toBe(false);
    expect(view.getByLabelText("Front · 15 Sep")).toBeTruthy();
    expect(view.getByLabelText("Front · 26 Oct")).toBeTruthy();
    fireEvent.press(view.getByTestId("photo-compare-landscape-pose-Back"));
    expect(view.getByLabelText("Back · 26 Oct")).toBeTruthy();
    fireEvent.press(view.getByTestId("photo-compare-landscape-right"));
    fireEvent.press(view.getByTestId("photo-compare-right-dates-s19"));
    expect(view.getByLabelText("Back · 19 Oct")).toBeTruthy();
    fireEvent.press(view.getByTestId("photo-compare-landscape-close"));
    expect(view.getByTestId("photo-compare")).toBeTruthy();
    expect(view.queryByTestId("photo-compare-landscape")).toBeNull();
  });

  it("one set: says compare needs two dates", async () => {
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, [CANVAS[0]!]);
    const view = render(<ClientPhotoCompareContainer />);
    expect(await view.findByText("Compare needs two dates")).toBeTruthy();
    expect(view.queryByTestId("photo-compare-mode")).toBeNull();
  });

  it("coaching ended while open: the photos go", async () => {
    const { api, storage, render } = setup();
    storage.cacheCoachClientPhotos(COACH, CLIENT, {
      sets: CANVAS,
      asOf: "2026-11-26T10:00:00.000Z",
    });
    api.coachClientPhotoFailures.push(denied("ended"));
    const view = render(<ClientPhotoCompareContainer />);
    expect(await view.findByText("Coaching has ended")).toBeTruthy();
    expect(view.queryByLabelText(/^Left date: 15 Sep\./)).toBeNull();
  });

  it("offline with photos on the phone keeps comparing; with none, can retry", async () => {
    const first = setup({ online: false });
    first.storage.cacheCoachClientPhotos(COACH, CLIENT, {
      sets: CANVAS,
      asOf: "2026-11-26T10:00:00.000Z",
    });
    first.api.coachClientPhotoFailures.push({
      kind: "api",
      code: "network",
      message: "offline",
    });
    const view = first.render(<ClientPhotoCompareContainer />);
    expect(await view.findByTestId("photo-compare-offline")).toBeTruthy();
    expect(view.getByLabelText(/^Left date: 15 Sep\./)).toBeTruthy();
    view.unmount();

    const second = setup();
    second.api.coachClientPhotoSets.set(CLIENT, CANVAS);
    second.api.coachClientPhotoFailures.push({
      kind: "api",
      code: "network",
      message: "offline",
    });
    const empty = second.render(<ClientPhotoCompareContainer />);
    expect(
      await empty.findByTestId("photo-compare-state-offline_empty"),
    ).toBeTruthy();
    fireEvent.press(empty.getByTestId("photo-compare-retry"));
    expect(await empty.findByLabelText(/^Left date: 15 Sep\./)).toBeTruthy();
  });
});

describe("coach photo views", () => {
  it("first names, states and the offline flag", () => {
    expect(firstNameOf("Sam Patel")).toBe("Sam");
    expect(firstNameOf("  ")).toBe("Your client");
    expect(firstNameOf(undefined)).toBe("Your client");
    const base = { denial: null, hasData: false, sets: [], error: null };
    expect(photosState(base, true)).toBe("loading");
    expect(
      photosState(
        { ...base, error: { kind: "api", code: "server", message: "x" } },
        false,
      ),
    ).toBe("offline_empty");
    expect(showingOffline({ hasData: true, error: null }, false)).toBe(true);
    expect(showingOffline({ hasData: true, error: null }, true)).toBe(false);
    expect(showingOffline({ hasData: false, error: null }, false)).toBe(false);
  });
});

describe("a refusal sticks (PER-160)", () => {
  const OFFLINE: CoachPhotosApiError = {
    kind: "api",
    code: "network",
    message: "offline",
  };
  const tab = (refreshKey: number, clientId = CLIENT) => (
    <ClientPhotosContainer
      clientId={clientId}
      clientName="Sam Patel"
      refreshKey={refreshKey}
    />
  );
  /** Holds every read open until the test answers it. */
  function heldReads(api: InMemoryApiAdapter) {
    const answers: ((r: unknown) => void)[] = [];
    jest
      .spyOn(api, "getCoachClientProgressPhotos")
      .mockImplementation(
        () => new Promise((res) => answers.push(res as never)),
      );
    return answers;
  }

  it("loaded, then refused, then offline: still refused, nothing kept", async () => {
    const { api, storage, render, wrap } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab(0));
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    api.coachClientPhotoFailures.push(denied("ended"));
    view.rerender(wrap(tab(1)));
    expect(await view.findByTestId("client-photos-ended")).toBeTruthy();
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    // Offline now: the next read fails, but the old photos don't come back.
    api.coachClientPhotoFailures.push(OFFLINE);
    view.rerender(wrap(tab(2)));
    await waitFor(() => expect(api.coachClientPhotoCalls).toHaveLength(3));
    expect(view.getByTestId("client-photos-ended")).toBeTruthy();
    expect(view.queryByText("Latest · 26 Oct")).toBeNull();
    expect(view.queryByTestId("client-photos-offline")).toBeNull();
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
  });

  it("an older 200 on the tab, after compare's newer refusal, doesn't bring photos back", async () => {
    const { api, storage, render, wrap } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab(0));
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    const answers = heldReads(api);
    // The tab starts a slow read…
    view.rerender(wrap(tab(1)));
    await waitFor(() => expect(answers).toHaveLength(1));
    // …then compare opens and its newer read is refused.
    mockParams.id = CLIENT;
    mockParams.name = "Sam Patel";
    const compare = render(<ClientPhotoCompareContainer />);
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]!(fail(denied("ended"))));
    expect(compare.getByText("Coaching has ended")).toBeTruthy();
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    // The tab's older read answers 200 last: it isn't saved.
    await act(async () =>
      answers[0]!(ok({ sets: CANVAS, asOf: "2026-11-27T10:00:00.000Z" })),
    );
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    compare.unmount();
    // Back on the page, offline: nothing to show, not the old photos.
    jest
      .spyOn(api, "getCoachClientProgressPhotos")
      .mockImplementation(async () => fail(OFFLINE));
    refocus();
    expect(await view.findByTestId("client-photos-offline_empty")).toBeTruthy();
    expect(view.queryByText("Latest · 26 Oct")).toBeNull();
  });

  it("an older 200 after a newer refusal on the same screen is dropped", async () => {
    const { api, storage, render, wrap } = setup();
    const answers = heldReads(api);
    const view = render(tab(0));
    await waitFor(() => expect(answers).toHaveLength(1));
    // Another client, then back: a second read for Sam overlaps the first.
    view.rerender(wrap(tab(0, "client-2")));
    await waitFor(() => expect(answers).toHaveLength(2));
    view.rerender(wrap(tab(0)));
    await waitFor(() => expect(answers).toHaveLength(3));
    await act(async () => answers[1]!(ok({ sets: [], asOf: "x" })));
    await act(async () => answers[2]!(fail(denied("not_shared"))));
    expect(view.getByTestId("client-photos-not_shared")).toBeTruthy();
    // The first (older) read answers 200 last.
    await act(async () =>
      answers[0]!(ok({ sets: CANVAS, asOf: "2026-11-27T10:00:00.000Z" })),
    );
    expect(view.getByTestId("client-photos-not_shared")).toBeTruthy();
    expect(view.queryByText("Latest · 26 Oct")).toBeNull();
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
  });

  it("compare's refusal landing after it closed still clears, so the tab's older 200 isn't saved (#597)", async () => {
    const { api, storage, render, wrap } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab(0));
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    const answers = heldReads(api);
    view.rerender(wrap(tab(1)));
    await waitFor(() => expect(answers).toHaveLength(1));
    mockParams.id = CLIENT;
    mockParams.name = "Sam Patel";
    const compare = render(<ClientPhotoCompareContainer />);
    await waitFor(() => expect(answers).toHaveLength(2));
    // The coach taps Back before compare's refusal arrives.
    compare.unmount();
    await act(async () => answers[1]!(fail(denied("ended"))));
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    await act(async () =>
      answers[0]!(ok({ sets: CANVAS, asOf: "2026-11-27T10:00:00.000Z" })),
    );
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    jest
      .spyOn(api, "getCoachClientProgressPhotos")
      .mockImplementation(async () => fail(OFFLINE));
    refocus();
    expect(await view.findByTestId("client-photos-offline_empty")).toBeTruthy();
    expect(view.queryByText("Latest · 26 Oct")).toBeNull();
  });

  it("a refusal landing after the page closed still clears the saved photos (#597)", async () => {
    const { api, storage, render, wrap } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab(0));
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    const answers = heldReads(api);
    view.rerender(wrap(tab(1)));
    await waitFor(() => expect(answers).toHaveLength(1));
    // The coach leaves the page; the read is refused afterwards.
    view.unmount();
    await act(async () => answers[0]!(fail(denied("ended"))));
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
    // Opening Sam later, offline: nothing saved to show.
    jest
      .spyOn(api, "getCoachClientProgressPhotos")
      .mockImplementation(async () => fail(OFFLINE));
    const again = render(tab(0));
    expect(
      await again.findByTestId("client-photos-offline_empty"),
    ).toBeTruthy();
    expect(again.queryByText("Latest · 26 Oct")).toBeNull();
  });

  it("a refusal landing after switching client still clears that client's photos (#597)", async () => {
    const { api, storage, render, wrap } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(tab(0));
    expect(await view.findByText("Latest · 26 Oct")).toBeTruthy();
    const answers = heldReads(api);
    view.rerender(wrap(tab(1)));
    await waitFor(() => expect(answers).toHaveLength(1));
    view.rerender(wrap(tab(1, "client-2")));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[0]!(fail(denied("ended"))));
    expect(storage.getCachedCoachClientPhotos(COACH, CLIENT)).toBeNull();
  });
});

describe("Client photos in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the Photos tab, offline note included", async () => {
    const { api, storage, render } = setup({ online: false });
    storage.cacheCoachClientPhotos(COACH, CLIENT, {
      sets: CANVAS,
      asOf: "2026-11-26T10:00:00.000Z",
    });
    api.coachClientPhotoFailures.push({
      kind: "api",
      code: "network",
      message: "offline",
    });
    const view = render(
      <ClientPhotosContainer clientId={CLIENT} clientName="Sam Patel" />,
    );
    await view.findByTestId("client-photos-offline");
    expect(leftAfterGerman(view)).toEqual([]);
    expect(view.getByText("Vorne")).toBeTruthy();
    expect(
      view.getByText(
        "Du bist offline. Fotos, die du schon angesehen hast, werden weiter angezeigt.",
      ),
    ).toBeTruthy();
  });

  it("compare: the three views, the poses and the dates", async () => {
    mockParams.id = CLIENT;
    mockParams.name = "Sam Patel";
    const { api, render } = setup();
    api.coachClientPhotoSets.set(CLIENT, CANVAS);
    const view = render(<ClientPhotoCompareContainer />);
    await view.findByText("Side by side");
    expect(leftAfterGerman(view)).toEqual([]);
    for (const text of ["Übersicht", "Nebeneinander", "Vorne", "Hinten"]) {
      expect(view.getByText(text)).toBeTruthy();
    }
  });

  it.each([
    ["not_shared", "Sam hat keine Fotos mit dir geteilt"],
    ["photos_off", "Fotos sind für Sam ausgeschaltet"],
    ["ended", "Das Coaching ist beendet"],
  ] as const)("refused: %s", async (denial, title) => {
    const { api, render } = setup();
    api.coachClientPhotoFailures.push(denied(denial));
    const view = render(
      <ClientPhotosContainer clientId={CLIENT} clientName="Sam Patel" />,
    );
    await view.findByTestId(`client-photos-${denial}`);
    expect(leftAfterGerman(view)).toEqual([]);
    expect(view.getByText(title)).toBeTruthy();
  });
});
