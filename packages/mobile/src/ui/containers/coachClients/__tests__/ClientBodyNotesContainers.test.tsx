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
import type { ApiMeasurement } from "@/domain/ports/api.port";
import type { ClientDetailNote } from "@/domain/models/clientDetail";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  ClientBodyContainer,
  ClientNotesContainer,
} from "../ClientBodyNotesContainers";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

/** The text a rendered node shows, all its strings joined. */
type Node = ReturnType<ReturnType<typeof renderWithTheme>["getByTestId"]>;
function textOf(node: Node | string): string {
  if (typeof node === "string") return node;
  return node.children.map((c) => textOf(c as Node | string)).join("");
}

/** PER-213: the coach's iPhone client Body and Notes tabs, with their reads. */

const CLIENT = "client-1";

const REFUSED: ApiError = {
  kind: "api",
  code: "unauthorized",
  status: 403,
  message: "not_your_client",
} as ApiError;
const NETWORK: ApiError = {
  kind: "api",
  code: "network",
  status: 0,
  message: "Network",
} as ApiError;
const NOT_FOUND: ApiError = {
  kind: "api",
  code: "not_found",
  status: 404,
  message: "Not found",
} as ApiError;

function measurement(
  measuredAt: string,
  over: Partial<ApiMeasurement>,
): ApiMeasurement {
  return {
    id: `m-${measuredAt}`,
    userId: CLIENT,
    loggedByUserId: null,
    weightKg: null,
    bodyFatPercentage: null,
    chestCm: null,
    waistCm: null,
    hipsCm: null,
    leftArmCm: null,
    rightArmCm: null,
    leftThighCm: null,
    rightThighCm: null,
    notes: null,
    measuredAt,
    ...over,
  };
}

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "trainer-1",
    email: "coach@x.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(true),
  };
  return { adapters, api };
}

function renderIn(adapters: Adapters, ui: ReactNode) {
  return renderWithTheme(
    <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>,
  );
}

describe("ClientBodyContainer (C3.5b)", () => {
  function bodyUi(refreshKey = 0, onLogWeight = jest.fn()) {
    return (
      <ClientBodyContainer
        clientId={CLIENT}
        clientFirst="Sam"
        weightUnit="kg"
        goal={{ targetKg: 84, targetDate: "2027-01-15" }}
        refreshKey={refreshKey}
        onLogWeight={onLogWeight}
      />
    );
  }

  it("reads the 90-day trend and the measurements, and shows both", async () => {
    const { adapters, api } = makeAdapters();
    const trendCalls: (string | undefined)[] = [];
    const real = api.getClientBodyTrend.bind(api);
    api.getClientBodyTrend = (id: string, window?: string) => {
      trendCalls.push(window);
      return real(id, window);
    };
    api.clientBodyTrends[CLIENT] = [
      { date: "2026-10-20", weightKg: 82.0, bodyFat: null },
      { date: "2026-10-27", weightKg: 82.4, bodyFat: null },
    ];
    api.clientMeasurements.set(CLIENT, [
      measurement("2026-10-27T08:00:00Z", { weightKg: "82.4" }),
      measurement("2026-10-20T08:00:00Z", { weightKg: "82.0" }),
    ]);
    const onLogWeight = jest.fn();
    const r = renderIn(adapters, bodyUi(0, onLogWeight));
    expect(r.getByTestId("body-hero-loading")).toBeTruthy();
    await waitFor(() => expect(r.getByTestId("body-hero")).toBeTruthy());
    expect(textOf(r.getByTestId("body-hero-pill-ok"))).toBe("+0.4 · on pace");
    expect(textOf(r.getByTestId("body-row-weight-now"))).toBe("82.4 kg");
    expect(trendCalls).toEqual(["90d"]);
    expect(api.clientMeasurementsCalls).toEqual([
      { clientId: CLIENT, params: { limit: 100 } },
    ]);
    fireEvent.press(r.getByTestId("body-log-weight"));
    expect(onLogWeight).toHaveBeenCalledTimes(1);
  });

  it("reads again when the refresh key changes (back from Log weight)", async () => {
    const { adapters, api } = makeAdapters();
    const r = renderIn(adapters, bodyUi(0));
    await waitFor(() => expect(r.getByTestId("body-table-empty")).toBeTruthy());
    expect(r.getByTestId("body-hero-empty")).toBeTruthy();
    api.clientMeasurements.set(CLIENT, [
      measurement("2026-12-04T08:00:00Z", { weightKg: "80" }),
    ]);
    r.rerender(
      <AdapterProvider adapters={adapters}>{bodyUi(1)}</AdapterProvider>,
    );
    await waitFor(() =>
      expect(textOf(r.getByTestId("body-row-weight-now"))).toBe("80 kg"),
    );
    expect(api.clientMeasurementsCalls).toHaveLength(2);
  });

  it("a failed read offers Retry, which reads again", async () => {
    const { adapters, api } = makeAdapters();
    api.clientMeasurementsFailures.push(NETWORK);
    const r = renderIn(adapters, bodyUi());
    await waitFor(() => expect(r.getByTestId("body-table-error")).toBeTruthy());
    api.clientMeasurements.set(CLIENT, [
      measurement("2026-12-04T08:00:00Z", { waistCm: "80" }),
    ]);
    await act(async () => {
      fireEvent.press(r.getByTestId("body-table-error-retry"));
    });
    await waitFor(() => expect(r.getByTestId("body-row-waist")).toBeTruthy());
  });

  it("a trend failure offers Retry on the hero", async () => {
    const { adapters, api } = makeAdapters();
    api.shouldFail = true;
    api.failError = NETWORK;
    const r = renderIn(adapters, bodyUi());
    await waitFor(() => expect(r.getByTestId("body-hero-error")).toBeTruthy());
    api.shouldFail = false;
    await act(async () => {
      fireEvent.press(r.getByTestId("body-hero-error-retry"));
    });
    await waitFor(() => expect(r.getByTestId("body-hero-empty")).toBeTruthy());
  });

  it("a refusal shows no body data and no Log weight", async () => {
    const { adapters, api } = makeAdapters();
    api.clientMeasurements.set(CLIENT, [
      measurement("2026-12-04T08:00:00Z", { weightKg: "80" }),
    ]);
    const r = renderIn(adapters, bodyUi(0));
    await waitFor(() => expect(r.getByTestId("body-table")).toBeTruthy());
    // Coaching ends: the next read is refused and the data goes.
    api.clientMeasurementsFailures.push(REFUSED);
    r.rerender(
      <AdapterProvider adapters={adapters}>{bodyUi(1)}</AdapterProvider>,
    );
    await waitFor(() => expect(r.getByTestId("body-refused")).toBeTruthy());
    expect(r.queryByTestId("body-table")).toBeNull();
    expect(r.queryByTestId("body-log-weight")).toBeNull();
  });
});

describe("ClientNotesContainer (C3.8b)", () => {
  const NOTE: ClientDetailNote = {
    id: "n-9",
    noteType: "general",
    title: "",
    content: "Prefers 07:00 sessions.",
    createdAt: "2026-08-04T09:00:00.000Z",
  };

  function notesUi(
    p: {
      refreshKey?: number;
      privateNotes?: ClientDetailNote[] | null;
      onEditPrivate?: jest.Mock;
      onRefusedChange?: jest.Mock;
    } = {},
  ) {
    return (
      <ClientNotesContainer
        clientId={CLIENT}
        clientFirst="Sam"
        privateNotes={p.privateNotes === undefined ? [NOTE] : p.privateNotes}
        refreshKey={p.refreshKey ?? 0}
        onEditPrivate={p.onEditPrivate ?? jest.fn()}
        onRefusedChange={p.onRefusedChange}
      />
    );
  }

  it("shows the timeline, filters it by chip and edits a private note", async () => {
    const { adapters, api } = makeAdapters();
    api.notesTimelines.set(CLIENT, {
      entries: [
        { id: "n1", kind: "private", at: "2026-10-22T09:00:00Z", text: "Knee" },
        { id: "b1", kind: "brief", at: "2026-10-20T09:00:00Z", text: "Wk 6" },
        { id: "s1", kind: "session", at: "2026-10-19T07:00:00Z", text: "A" },
      ],
      asOf: "2026-12-04T10:00:00Z",
    });
    const onEditPrivate = jest.fn();
    const r = renderIn(adapters, notesUi({ onEditPrivate }));
    expect(r.getByTestId("notes-loading")).toBeTruthy();
    await waitFor(() => expect(r.getByTestId("notes-entry-n1")).toBeTruthy());
    expect(textOf(r.getByTestId("notes-chip-all-count"))).toBe("3");
    expect(r.getByTestId("notes-entry-s1")).toBeTruthy();

    fireEvent.press(r.getByTestId("notes-chip-brief"));
    expect(r.queryByTestId("notes-entry-n1")).toBeNull();
    expect(r.getByTestId("notes-entry-b1")).toBeTruthy();
    // The counts stay the whole timeline's.
    expect(textOf(r.getByTestId("notes-chip-all-count"))).toBe("3");

    fireEvent.press(r.getByTestId("notes-chip-private"));
    fireEvent.press(r.getByTestId("notes-entry-n1"));
    expect(onEditPrivate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "n1", text: "Knee" }),
    );
    expect(api.notesTimelineCalls).toEqual([CLIENT]);
  });

  it("reads again when the refresh key changes (a note or brief saved)", async () => {
    const { adapters, api } = makeAdapters();
    const r = renderIn(adapters, notesUi());
    await waitFor(() => expect(r.getByTestId("notes-empty-all")).toBeTruthy());
    api.notesTimelines.set(CLIENT, {
      entries: [
        { id: "b2", kind: "brief", at: "2026-12-04T09:00:00Z", text: "New" },
      ],
      asOf: "2026-12-04T10:00:00Z",
    });
    r.rerender(
      <AdapterProvider adapters={adapters}>
        {notesUi({ refreshKey: 1 })}
      </AdapterProvider>,
    );
    await waitFor(() => expect(r.getByTestId("notes-entry-b2")).toBeTruthy());
  });

  it("offline or on an older server: the private notes, with Retry", async () => {
    const { adapters, api } = makeAdapters();
    api.notesTimelineFailures.push(NOT_FOUND);
    const r = renderIn(adapters, notesUi());
    await waitFor(() => expect(r.getByTestId("notes-partial")).toBeTruthy());
    expect(r.getByTestId("notes-entry-n-9")).toBeTruthy();
    expect(textOf(r.getByTestId("notes-chip-private-count"))).toBe("1");
    await act(async () => {
      fireEvent.press(r.getByTestId("notes-partial-retry"));
    });
    await waitFor(() => expect(r.queryByTestId("notes-partial")).toBeNull());
    expect(r.getByTestId("notes-empty-all")).toBeTruthy();
  });

  it("a failure before the aggregate lands is an error with Retry", async () => {
    const { adapters, api } = makeAdapters();
    api.notesTimelineFailures.push(NETWORK);
    const onRefusedChange = jest.fn();
    const r = renderIn(
      adapters,
      notesUi({ privateNotes: null, onRefusedChange }),
    );
    await waitFor(() => expect(r.getByTestId("notes-error")).toBeTruthy());
    // Not a refusal: the pinned Add note and Send brief stay.
    expect(onRefusedChange).not.toHaveBeenCalledWith(true);
    expect(onRefusedChange).toHaveBeenLastCalledWith(false);
    await act(async () => {
      fireEvent.press(r.getByTestId("notes-error-retry"));
    });
    await waitFor(() => expect(r.getByTestId("notes-empty-all")).toBeTruthy());
  });

  it("a refusal shows no notes, not even the cached private ones", async () => {
    const { adapters, api } = makeAdapters();
    api.notesTimelineFailures.push(REFUSED);
    const onRefusedChange = jest.fn();
    const r = renderIn(adapters, notesUi({ onRefusedChange }));
    await waitFor(() => expect(r.getByTestId("notes-refused")).toBeTruthy());
    expect(r.queryByTestId("notes-entry-n-9")).toBeNull();
    // The screen is told, so it hides Add note and Send brief.
    expect(onRefusedChange).toHaveBeenLastCalledWith(true);
  });
});

describe("Body and Notes in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the weight line and the measurements", async () => {
    const { adapters, api } = makeAdapters();
    api.clientBodyTrends[CLIENT] = [
      { date: "2026-10-20", weightKg: 82.0, bodyFat: null },
      { date: "2026-10-27", weightKg: 82.4, bodyFat: null },
    ];
    api.clientMeasurements.set(CLIENT, [
      measurement("2026-10-27T08:00:00Z", { weightKg: "82.4" }),
    ]);
    const r = renderIn(
      adapters,
      <ClientBodyContainer
        clientId={CLIENT}
        clientFirst="Sam"
        weightUnit="kg"
        goal={{ targetKg: 84, targetDate: "2027-01-15" }}
        refreshKey={0}
        onLogWeight={jest.fn()}
      />,
    );
    await r.findByTestId("body-hero");
    expect(leftAfterGerman(r)).toEqual([]);
    expect(textOf(r.getByTestId("body-hero-pill-ok"))).toBe("+0,4 · auf Kurs");
    expect(textOf(r.getByTestId("body-row-weight-now"))).toBe("82,4 kg");
  });

  it("the notes timeline", async () => {
    const { adapters, api } = makeAdapters();
    api.notesTimelines.set(CLIENT, {
      entries: [
        { id: "n1", kind: "private", at: "2026-10-22T09:00:00Z", text: "Knie" },
        { id: "b1", kind: "brief", at: "2026-10-20T09:00:00Z", text: "Plan" },
      ],
      asOf: "2026-12-04T10:00:00Z",
    });
    const r = renderIn(
      adapters,
      <ClientNotesContainer
        clientId={CLIENT}
        clientFirst="Sam"
        privateNotes={[]}
        refreshKey={0}
        onEditPrivate={jest.fn()}
      />,
    );
    await r.findByTestId("notes-entry-n1");
    expect(leftAfterGerman(r)).toEqual([]);
    expect(r.getByText("Kurznachrichten")).toBeTruthy();
  });
});
