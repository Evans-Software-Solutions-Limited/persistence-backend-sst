import type { ReactNode } from "react";
import { fireEvent, waitFor } from "@testing-library/react-native";
import { View } from "react-native";
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import type { ApiError } from "@/shared/errors";
import type { FormResponse } from "@/domain/models/coachForms";
import type { CoachClientTrainingWeek } from "@/domain/models/coachClientSections";
import type { ClientSettings } from "@/domain/models/coachClientProfiles";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  ClientTrainingContainer,
  sectionState,
  useOverviewSectionSlots,
} from "../ClientSectionsContainers";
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

/** PER-159: the iPhone section containers, cache first. */

const CLIENT = "client-1";
const COACH = "trainer-1";

const NETWORK: ApiError = {
  kind: "api",
  code: "network",
  status: 0,
  message: "Network",
} as ApiError;
const SERVER: ApiError = {
  kind: "api",
  code: "server",
  status: 500,
  message: "Server",
} as ApiError;

const WEEK: CoachClientTrainingWeek = {
  timezone: "Europe/London",
  from: "2026-10-20",
  to: "2026-10-26",
  days: [
    {
      date: "2026-10-21",
      sessions: [{ id: "s2", name: "Lower A" }],
      record: null,
    },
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
      record: false,
    },
  ],
  totals: { workouts: 1, durationSeconds: 3660, volumeKg: 5300, sets: 23 },
  prs: 0,
  sessionsTarget: 4,
  asOf: "2026-10-26T10:24:00.000Z",
};

function settings(features: Partial<ClientSettings["features"]> = {}) {
  return {
    relationshipId: "rel-1",
    clientId: CLIENT,
    trackTraining: true,
    trackCalories: false,
    sessionsPerWeek: 4,
    features: {
      nutrition: true,
      checkIns: true,
      photos: true,
      habits: true,
      messages: true,
      resources: true,
      ...features,
    },
    alertMode: "default",
    revision: 1,
    updatedAt: null,
  } as ClientSettings;
}

function response(
  id: string,
  submittedAt: string,
  energy: number,
  reviewedAt: string | null = null,
): FormResponse {
  return {
    id,
    requestId: `req-${id}`,
    formId: "f-week",
    title: "Weekly check-in",
    trigger: "weekly",
    periodKey: "2026-W43",
    sentAt: submittedAt,
    submittedAt,
    late: false,
    answers: { energy },
    reviewedAt,
    replyText: null,
    version: {
      id: "v",
      version: 1,
      questions: [
        { id: "energy", type: "scale", prompt: "Energy", required: true },
      ],
    },
  } as FormResponse;
}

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
  api.clientSettings[CLIENT] = settings();
  return { adapters, api, storage };
}

function Overview(p: { onOpenTab: (t: string) => void }) {
  const slots = useOverviewSectionSlots({
    clientId: CLIENT,
    clientName: "Sam Patel",
    weightUnit: "kg",
    onOpenTab: p.onOpenTab,
  });
  return (
    <View>
      {slots.lastSevenDays as ReactNode}
      {slots.checkIn as ReactNode}
      {slots.photos as ReactNode}
    </View>
  );
}

function renderIn(adapters: Adapters, ui: ReactNode) {
  return renderWithTheme(
    <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>,
  );
}

beforeEach(() => {
  mockOnline.value = true;
});

const onOpenSession = jest.fn();

describe("sectionState", () => {
  it("maps a cached read to off, ready (offline or not), error and loading", () => {
    expect(sectionState({ data: 1, error: null }, true, { off: true })).toEqual(
      { kind: "off" },
    );
    expect(
      sectionState({ data: 2, error: null }, true, {
        select: (n) => n * 2,
        asOf: () => "t",
      }),
    ).toEqual({ kind: "ready", data: 4, offline: false, asOf: "t" });
    expect(sectionState({ data: 2, error: NETWORK }, true)).toMatchObject({
      kind: "ready",
      offline: true,
      asOf: null,
    });
    expect(sectionState({ data: 2, error: null }, false)).toMatchObject({
      offline: true,
    });
    expect(sectionState({ data: null, error: SERVER }, true)).toEqual({
      kind: "error",
      offline: false,
    });
    expect(sectionState({ data: null, error: SERVER }, false)).toEqual({
      kind: "error",
      offline: true,
    });
    expect(sectionState({ data: null, error: null }, true)).toEqual({
      kind: "loading",
    });
  });
});

describe("useOverviewSectionSlots", () => {
  it("fills Last 7 days, the latest check-in and photos from the server", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    api.coachFormResponses[CLIENT] = [
      response("r0", "2026-10-19T10:00:00.000Z", 3, "2026-10-19T12:00:00Z"),
      response("r1", "2026-10-26T10:00:00.000Z", 4),
    ];
    const onOpenTab = jest.fn();
    const r = renderIn(adapters, <Overview onOpenTab={onOpenTab} />);
    expect(await r.findByText("Lower A")).toBeTruthy();
    expect(await r.findByTestId("section-check-in-new")).toBeTruthy();
    expect(r.getByText(/^Energy 4\/5/)).toBeTruthy();
    expect(await r.findByTestId("section-photos-empty")).toBeTruthy();

    fireEvent.press(r.getByTestId("section-last-7-days-link"));
    expect(onOpenTab).toHaveBeenLastCalledWith("training");
    fireEvent.press(r.getByTestId("section-check-in-link"));
    expect(onOpenTab).toHaveBeenLastCalledWith("check-ins");
    fireEvent.press(r.getByTestId("section-photos-link"));
    expect(onOpenTab).toHaveBeenLastCalledWith("photos");
  });

  it("offline: shows the saved week with its time, and no saved check-ins", async () => {
    mockOnline.value = false;
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientTrainingWeek(COACH, CLIENT, WEEK);
    // Every cold-start retry fails too, so the saved week stays.
    api.coachTrainingWeekFailures.push(NETWORK, NETWORK, NETWORK, NETWORK);
    // Check-ins: a read that isn't retried, so the state settles at once.
    api.shouldFail = true;
    api.failError = { ...SERVER, code: "not_found", status: 404 };
    const r = renderIn(adapters, <Overview onOpenTab={jest.fn()} />);
    expect(await r.findByText("Lower A")).toBeTruthy();
    expect(await r.findByTestId("section-last-7-days-offline")).toBeTruthy();
    expect(
      await r.findByText(
        "You're offline. Sam's check-ins will show when you're back online.",
      ),
    ).toBeTruthy();
  });

  it("respects the Check-ins and Photos switches, and photo refusals", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientSettings(
      COACH,
      CLIENT,
      settings({ checkIns: false, photos: false }),
    );
    api.clientSettings[CLIENT] = settings({ checkIns: false, photos: false });
    const r = renderIn(adapters, <Overview onOpenTab={jest.fn()} />);
    expect(
      await r.findByText("Check-ins are switched off for Sam."),
    ).toBeTruthy();
    expect(
      await r.findByText("Progress photos are switched off for Sam."),
    ).toBeTruthy();
    r.unmount();

    const second = makeAdapters();
    second.api.coachClientPhotoFailures.push({
      ...SERVER,
      status: 403,
      denial: "not_shared",
    });
    const r2 = renderIn(second.adapters, <Overview onOpenTab={jest.fn()} />);
    expect(
      await r2.findByText("Sam hasn't shared progress photos with you."),
    ).toBeTruthy();
  });
});

describe("useOverviewSectionSlots — So far (PER-190, C10n)", () => {
  function SoFar(p: { onOpenTab: (t: string) => void }) {
    const slots = useOverviewSectionSlots({
      clientId: CLIENT,
      clientName: "Sam Patel",
      weightUnit: "kg",
      onOpenTab: p.onOpenTab,
    });
    return <View>{slots.soFar as ReactNode}</View>;
  }

  it("lists the forms sent and the workouts done, oldest first", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    api.coachFormResponses[CLIENT] = [
      response("r1", "2026-10-20T10:00:00.000Z", 4),
    ];
    const onOpenTab = jest.fn();
    const r = renderIn(adapters, <SoFar onOpenTab={onOpenTab} />);
    expect(r.getByTestId("section-so-far-loading")).toBeTruthy();
    expect(await r.findByTestId("so-far-form-r1")).toBeTruthy();
    expect(r.getByText("Lower A")).toBeTruthy();
    expect(r.getByText("Wed · 61 min")).toBeTruthy();
    expect(r.getByText(/^Done .* · Energy 4\/5/)).toBeTruthy();
    const order = ["so-far-form-r1", "so-far-workout-s2"].map((id) =>
      JSON.stringify(r.toJSON()).indexOf(`"${id}"`),
    );
    expect(order[0]).toBeLessThan(order[1]!);
    fireEvent.press(r.getByTestId("so-far-form-r1"));
    expect(onOpenTab).toHaveBeenLastCalledWith("check-ins");
    fireEvent.press(r.getByTestId("so-far-workout-s2"));
    expect(onOpenTab).toHaveBeenLastCalledWith("training");
  });

  it("with check-ins off, only workouts; nothing yet says so", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientSettings(
      COACH,
      CLIENT,
      settings({ checkIns: false }),
    );
    api.clientSettings[CLIENT] = settings({ checkIns: false });
    api.coachTrainingWeeks.set(CLIENT, {
      ...WEEK,
      sessions: [],
      days: [],
      totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
    });
    const r = renderIn(adapters, <SoFar onOpenTab={jest.fn()} />);
    expect(await r.findByText("Nothing from Sam yet.")).toBeTruthy();
  });
});

describe("a refusal (coaching ended)", () => {
  const ENDED: ApiError = {
    ...SERVER,
    code: "unknown",
    status: 403,
    message: "You can only act for your active clients",
  } as ApiError;

  it("a re-read after a refusal never brings the old data back, even when it fails offline", async () => {
    mockOnline.value = true;
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientTrainingWeek(COACH, CLIENT, WEEK);
    storage.cacheCoachClientChanges(COACH, CLIENT, {
      changes: [
        {
          kind: "workout_added",
          at: "2026-10-13T09:00:00.000Z",
          name: "Core finisher",
          fromName: null,
        },
      ],
      asOf: "x",
    });
    api.coachTrainingWeekFailures.push(ENDED);
    api.coachChangesFailures.push(ENDED);
    const ui = (refreshKey: number) => (
      <AdapterProvider adapters={adapters}>
        <ClientTrainingContainer
          onOpenSession={onOpenSession}
          clientId={CLIENT}
          clientName="Sam Patel"
          activeProgramme={null}
          prs={[]}
          prsError={null}
          onRetryRecords={jest.fn()}
          weightUnit="kg"
          refreshKey={refreshKey}
        />
      </AdapterProvider>
    );
    // Record every render's text, so a brief flash of old data is caught.
    const seen: string[] = [];
    const r = renderWithTheme(ui(0));
    const snap = () => seen.push(JSON.stringify(r.toJSON()));
    expect(
      await r.findByText("You no longer have access to Sam's training."),
    ).toBeTruthy();
    snap();

    // The next reads fail offline (every cold-start retry too).
    mockOnline.value = false;
    api.coachTrainingWeekFailures.push(NETWORK, NETWORK, NETWORK, NETWORK);
    api.coachChangesFailures.push(NETWORK, NETWORK, NETWORK, NETWORK);
    r.rerender(ui(1));
    snap();
    await waitFor(() =>
      expect(api.coachTrainingWeekCalls.length).toBeGreaterThan(1),
    );
    await waitFor(() =>
      expect(api.coachChangesCalls.length).toBeGreaterThan(1),
    );
    snap();
    await waitFor(() =>
      expect(r.getByTestId("section-training-last-7-days-error")).toBeTruthy(),
    );
    snap();
    for (const s of seen) {
      expect(s).not.toContain("Lower A");
      expect(s).not.toContain("Core finisher");
    }
    expect(r.queryByText("Lower A")).toBeNull();
    expect(r.queryByText("Core finisher added")).toBeNull();
  });

  it("after a refusal, a successful read shows the week again", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    api.coachTrainingWeekFailures.push(ENDED);
    const ui = (refreshKey: number) => (
      <AdapterProvider adapters={adapters}>
        <ClientTrainingContainer
          onOpenSession={onOpenSession}
          clientId={CLIENT}
          clientName="Sam Patel"
          activeProgramme={null}
          prs={[]}
          prsError={null}
          onRetryRecords={jest.fn()}
          weightUnit="kg"
          refreshKey={refreshKey}
        />
      </AdapterProvider>
    );
    const r = renderWithTheme(ui(0));
    expect(
      await r.findByText("You no longer have access to Sam's training."),
    ).toBeTruthy();
    r.rerender(ui(1));
    expect(await r.findByText(/^Wed 21 · 61 min/)).toBeTruthy();
    expect(
      r.queryByText("You no longer have access to Sam's training."),
    ).toBeNull();
  });

  it("drops the saved week and coach changes and says so", async () => {
    const { adapters, api, storage } = makeAdapters();
    storage.cacheCoachClientTrainingWeek(COACH, CLIENT, WEEK);
    storage.cacheCoachClientChanges(COACH, CLIENT, {
      changes: [
        {
          kind: "workout_added",
          at: "2026-10-13T09:00:00.000Z",
          name: "Core finisher",
          fromName: null,
        },
      ],
      asOf: "x",
    });
    api.coachTrainingWeekFailures.push(ENDED);
    api.coachChangesFailures.push(ENDED);
    const r = renderIn(
      adapters,
      <ClientTrainingContainer
        onOpenSession={onOpenSession}
        clientId={CLIENT}
        clientName="Sam Patel"
        activeProgramme={null}
        prs={[]}
        prsError={null}
        onRetryRecords={jest.fn()}
        weightUnit="kg"
      />,
    );
    expect(
      await r.findByText("You no longer have access to Sam's training."),
    ).toBeTruthy();
    expect(
      await r.findByText("You no longer have access to Sam's coach changes."),
    ).toBeTruthy();
    expect(r.queryByText("Lower A")).toBeNull();
    expect(r.queryByText("Core finisher added")).toBeNull();
    expect(r.queryByTestId("section-training-last-7-days-retry")).toBeNull();
    await waitFor(() => {
      expect(
        storage.getCachedCoachClientTrainingWeek(COACH, CLIENT),
      ).toBeNull();
      expect(storage.getCachedCoachClientChanges(COACH, CLIENT)).toBeNull();
    });
  });

  it("maps a 403 to refused even with data in hand", () => {
    expect(sectionState({ data: 1, error: ENDED }, true)).toEqual({
      kind: "refused",
    });
    expect(sectionState({ data: null, error: ENDED }, false)).toEqual({
      kind: "refused",
    });
  });
});

describe("refreshKey", () => {
  it("a new key re-reads the week and coach changes; a failed re-read keeps what's shown", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    const ui = (refreshKey: number) => (
      <AdapterProvider adapters={adapters}>
        <ClientTrainingContainer
          onOpenSession={onOpenSession}
          clientId={CLIENT}
          clientName="Sam Patel"
          activeProgramme={null}
          prs={[]}
          prsError={null}
          onRetryRecords={jest.fn()}
          weightUnit="kg"
          refreshKey={refreshKey}
        />
      </AdapterProvider>
    );
    const r = renderWithTheme(ui(0));
    expect(await r.findByText(/^Wed 21 · 61 min/)).toBeTruthy();
    await waitFor(() => expect(api.coachChangesCalls).toHaveLength(1));
    expect(api.coachTrainingWeekCalls).toHaveLength(1);

    // The same key again: no read.
    r.rerender(ui(0));
    // A new key: both read again, in the background.
    r.rerender(ui(1));
    await waitFor(() => expect(api.coachTrainingWeekCalls).toHaveLength(2));
    await waitFor(() => expect(api.coachChangesCalls).toHaveLength(2));

    // The next re-read fails: the loaded week stays, with no error line.
    api.coachTrainingWeekFailures.push(SERVER, SERVER, SERVER, SERVER);
    r.rerender(ui(2));
    await waitFor(() =>
      expect(api.coachTrainingWeekCalls.length).toBeGreaterThan(2),
    );
    expect(r.getByText(/^Wed 21 · 61 min/)).toBeTruthy();
    expect(r.queryByTestId("section-training-last-7-days-error")).toBeNull();
  });
});

describe("ClientTrainingContainer", () => {
  it("fills Last 7 days, Records and Coach changes", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    api.coachChanges.set(CLIENT, {
      changes: [
        {
          kind: "workout_swapped",
          at: "2026-10-13T09:00:00.000Z",
          name: "Split squats",
          fromName: "Lunges",
        },
      ],
      asOf: "x",
    });
    const r = renderIn(
      adapters,
      <ClientTrainingContainer
        onOpenSession={onOpenSession}
        clientId={CLIENT}
        clientName="Sam Patel"
        activeProgramme={null}
        prs={[
          {
            type: "1rm",
            exerciseName: "Squat",
            value: 142.5,
            unit: "kg",
            achievedAt: "2026-10-21T07:40:00.000Z",
          },
        ]}
        prsError={null}
        onRetryRecords={jest.fn()}
        weightUnit="kg"
      />,
    );
    expect(await r.findByText(/^Wed 21 · 61 min/)).toBeTruthy();
    expect(r.getByText("142.5 kg")).toBeTruthy();
    expect(await r.findByText("Lunges → Split squats")).toBeTruthy();
    expect(r.getByText("No programme")).toBeTruthy();
  });

  it("records failed to load: retry asks the page to read again", async () => {
    const { adapters } = makeAdapters();
    const onRetryRecords = jest.fn();
    const r = renderIn(
      adapters,
      <ClientTrainingContainer
        onOpenSession={onOpenSession}
        clientId={CLIENT}
        clientName={null}
        activeProgramme={null}
        prs={null}
        prsError={SERVER}
        onRetryRecords={onRetryRecords}
        weightUnit="kg"
      />,
    );
    expect(r.getByText("We couldn't load Your client's records.")).toBeTruthy();
    fireEvent.press(r.getByTestId("section-training-records-retry"));
    expect(onRetryRecords).toHaveBeenCalled();
    await waitFor(() =>
      expect(
        r.getByTestId("section-training-coach-changes-empty"),
      ).toBeTruthy(),
    );
  });
});

describe("Not shared (PER-193 / PER-212)", () => {
  const NO_WORKOUTS = {
    workouts: false,
    food: true,
    body: true,
    habits: true,
    photos: true,
    sleep: false,
  };
  const LINE = "Not shared. Only Sam can change this, from Train › Plan.";

  it("Training: Last 7 days and Records say Not shared when Workouts is off", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    const r = renderIn(
      adapters,
      <ClientTrainingContainer
        onOpenSession={onOpenSession}
        clientId={CLIENT}
        clientName="Sam Patel"
        activeProgramme={null}
        prs={[]}
        prsError={null}
        onRetryRecords={jest.fn()}
        weightUnit="kg"
        sharing={NO_WORKOUTS}
      />,
    );
    expect(
      await r.findByTestId("section-training-last-7-days-not-shared"),
    ).toBeTruthy();
    expect(r.getByTestId("section-training-records-not-shared")).toBeTruthy();
    expect(r.getAllByText(LINE)).toHaveLength(2);
    expect(r.queryByText("Lower A")).toBeNull();
    await settle();
  });

  it("Overview: Last 7 days says Not shared when Workouts is off", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    function NoWorkouts() {
      const slots = useOverviewSectionSlots({
        clientId: CLIENT,
        clientName: "Sam Patel",
        weightUnit: "kg",
        onOpenTab: () => {},
        sharing: NO_WORKOUTS,
      });
      return <View>{slots.lastSevenDays as ReactNode}</View>;
    }
    const r = renderIn(adapters, <NoWorkouts />);
    expect(await r.findByTestId("section-last-7-days-not-shared")).toBeTruthy();
    expect(r.getByText(LINE)).toBeTruthy();
    expect(r.queryByText("Lower A")).toBeNull();
    await settle();
  });
});

describe("The client Overview's sections in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("Last 7 days, the check-in and photos follow the language", async () => {
    const { adapters, api } = makeAdapters();
    api.coachTrainingWeeks.set(CLIENT, WEEK);
    api.coachFormResponses[CLIENT] = [
      response("r1", "2026-10-26T10:00:00.000Z", 4),
    ];
    const r = renderIn(adapters, <Overview onOpenTab={jest.fn()} />);
    await r.findByText("Lower A");
    await r.findByTestId("section-check-in-new");
    await r.findByTestId("section-photos-empty");
    // The coach named the form.
    expect(leftAfterGerman(r, ["Weekly check-in"])).toEqual([]);
    // The week is fetched again in the new language.
    await settle();
    expect(r.getByText("Neu")).toBeTruthy();
  });
});
