import { holdBackground } from "@/adapters/together/promptLifecycle";
import React from "react";
import {
  Alert,
  AppState,
  Share,
  View,
  type AppStateStatus,
} from "react-native";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";
import {
  onlineStartFailedCopy,
  TogetherLobbyContainer,
  liveStatus,
  startRowDetail,
} from "../TogetherLobbyContainer";
import type {
  TogetherLobbyPort,
  TogetherLobbySnapshot,
} from "@/domain/ports/togetherLobby.port";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { TogetherLeaveSheet } from "@/ui/presenters/TogetherLeaveSheet";
import { TogetherSharingPresenter } from "@/ui/presenters/TogetherSharingPresenter";
import { TogetherPartnerPresenter } from "@/ui/presenters/TogetherPartnerPresenter";
import { TogetherWorkoutRow } from "@/ui/presenters/TogetherWorkoutRow";
import type {
  TogetherPreviousRow,
  TogetherSharedPort,
  TogetherSharedSnapshot,
} from "@/domain/ports/togetherShared.port";
import type { TogetherCloudPort } from "@/domain/ports/togetherCloud.port";
import type { WorkoutSession } from "@/domain/models/session";
import { useTogetherSettings } from "@/state/together-settings";
import { forgetRoster, rosterSeen } from "@/ui/state/togetherRosterSeen";
import {
  safeAnswer,
  type PopUpButton,
} from "@/ui/components/foundation/popUpQueue";
// Nearby is on in the app (TOGETHER_NEARBY_ENABLED). Switching it off is the
// fallback, so the Online-only flow stays covered: those tests set
// mockNearby.enabled = false.
const mockNearby = { enabled: true };
jest.mock("@/domain/models/togetherNearby", () => ({
  get TOGETHER_NEARBY_ENABLED() {
    return mockNearby.enabled;
  },
}));
beforeEach(() => {
  mockNearby.enabled = true;
});

const mockCloud = jest.fn();
jest.mock("../TogetherCloudContainer", () => ({
  TogetherCloudContainer: (props: unknown) => {
    mockCloud(props);
    return null;
  },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
const mockSheet = jest.fn();
const mockRequest = jest.fn();
const mockCopy = jest.fn();
jest.mock("expo-camera", () => ({
  useCameraPermissions: () => [{ granted: false }, mockRequest],
  CameraView: "CameraView",
}));
jest.mock("expo-clipboard", () => ({
  setStringAsync: (text: string) => mockCopy(text),
}));
jest.mock("react-native-qrcode-svg", () => "QRCode");
jest.mock("@/ui/components/foundation/BottomSheet", () => ({
  BottomSheet: (props: {
    visible: boolean;
    children: React.ReactNode;
    footer?: React.ReactNode;
    onClose(): void;
  }) => {
    mockSheet(props);
    return props.visible ? (
      <>
        {props.children}
        {props.footer}
      </>
    ) : null;
  },
}));

function harness() {
  let snapshot: TogetherLobbySnapshot = {
    phase: "idle",
    members: [],
    pending: [],
  };
  const listeners = new Set<() => void>();
  const lobby: TogetherLobbyPort = {
    getSnapshot: () => snapshot,
    subscribe: (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    host: jest.fn(async () => {}),
    browse: jest.fn(async () => {}),
    selectDiscovered: jest.fn(async () => {}),
    selectInvite: jest.fn(async () => {}),
    join: jest.fn(async () => {}),
    approve: jest.fn(async () => {}),
    decline: jest.fn(async () => {}),
    reconnect: jest.fn(async () => {}),
    cancel: jest.fn(async () => {}),
    setOnline: jest.fn(),
    setActive: jest.fn(),
    setAccount: jest.fn(),
    dispose: jest.fn(async () => {}),
    invalidateAuthorization: jest.fn(),
  };
  const emit = (change: Partial<TogetherLobbySnapshot>) => {
    snapshot = { ...snapshot, ...change };
    listeners.forEach((l) => l());
  };
  return {
    lobby,
    // For port mocks: the container calls them from inside `act` already, and a
    // nested `act` during its mount effects makes React warn about the rest.
    emit,
    publish: (change: Partial<TogetherLobbySnapshot>) =>
      act(() => emit(change)),
  };
}
beforeEach(() => {
  jest
    .spyOn(AppState, "addEventListener")
    .mockReturnValue({ remove: jest.fn() });
  mockCloud.mockClear();
  jest.mocked(router.push).mockClear();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockRequest.mockReset();
  mockCopy.mockReset();
  mockCopy.mockResolvedValue(undefined);
});
it("hosts current workout, approves real peer IDs, copies invite and cleans up", async () => {
  const h = harness();
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="a"
    />,
  );
  fireEvent.press(r.getByText("Start"));
  // Presets from Together settings: Nearby and Training partners (canvas 1b).
  expect(
    r.getByRole("radio", { name: "Partners" }).props.accessibilityState.checked,
  ).toBe(true);
  fireEvent.press(r.getByText("Start the session"));
  expect(h.lobby.host).toHaveBeenCalledWith("Squats", "friends");
  await act(async () => {});
  const share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
  jest.mocked(h.lobby.host).mockImplementation(async () => {
    h.emit({
      phase: "hosting",
      role: "host",
      audience: "friends",
      invitation: "signed",
    });
  });
  h.publish({ phase: "idle" });
  fireEvent.press(r.getByText("Start"));
  await act(async () => fireEvent.press(r.getByText("Start the session")));
  // The invite sheet opens once after start, with the mode on it.
  await waitFor(() => expect(r.getByText("Invite partners")).toBeTruthy());
  // The shipped Online sheet (#682): the same 200 pt code, at the same height.
  expect(r.UNSAFE_getByType("QRCode" as never).props).toEqual(
    expect.objectContaining({ size: 200, quietZone: 0 }),
  );
  expect(mockSheet.mock.calls.at(-1)![0]).toMatchObject({
    title: "Squats",
    eyebrow: "TRAIN TOGETHER",
    height: "tall",
  });
  fireEvent.press(r.getByText("Share"));
  await waitFor(() =>
    expect(share).toHaveBeenCalledWith({
      url: "persistencemobile://together/join?connection=local&invitation=signed&transport=lan",
    }),
  );
  // A non-partner's request is a Let in / No bar under the strip.
  h.publish({ pending: [{ userId: "g", peerId: "p" }] });
  // As Online: the same request is on the open sheet too.
  expect(r.getAllByText("Let in")).toHaveLength(2);
  fireEvent.press(r.getAllByText("Let in")[1]);
  expect(h.lobby.approve).toHaveBeenCalledWith("p");
  fireEvent.press(r.getAllByText("No")[1]);
  expect(h.lobby.decline).toHaveBeenCalledWith("p");
  share.mockRestore();
  r.unmount();
  expect(h.lobby.cancel).not.toHaveBeenCalled();
});
it("account replacement clears input; late failures cannot reappear", async () => {
  let reject!: (e: Error) => void;
  const h = harness();
  jest
    .mocked(h.lobby.host)
    .mockReturnValueOnce(new Promise((_, r) => (reject = r)));
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="a"
    />,
  );
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByText("Start the session"));
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="b"
    />,
  );
  await act(async () => reject(Error("late")));
  fireEvent.press(r.getByText("Start"));
  expect(r.queryByText(/Could not complete this action/)).toBeNull();
  jest.mocked(h.lobby.host).mockRejectedValueOnce(Error("now"));
  fireEvent.press(r.getByText("Start the session"));
  await waitFor(() =>
    expect(r.getByText(/Could not finish preparing Together/)).toBeTruthy(),
  );
  h.publish({ phase: "disabled" });
  expect(r.queryByTestId("together-workout-row")).toBeNull();
});

it("dismissing the root sheet preserves admission; explicit Leave terminates it", async () => {
  const h = harness();
  const r = renderWithTheme(
    <TogetherLobbyContainer lobby={h.lobby} workoutName="Squats" accountId="a">
      {(row) => <View testID="workout-header">{row}</View>}
    </TogetherLobbyContainer>,
  );
  fireEvent.press(r.getByText("Start"));
  h.publish({ phase: "hosting" });
  expect(
    r
      .getByTestId("workout-header")
      .findAllByProps({ testID: "together-lobby-content" }),
  ).toHaveLength(0);
  void act(() => mockSheet.mock.calls.at(-1)![0].onClose());
  expect(h.lobby.cancel).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Open"));
  fireEvent.press(r.getByText("Leave lobby · keep my workout"));
  expect(h.lobby.cancel).toHaveBeenCalledTimes(1);
  h.publish({ phase: "disabled" });
  expect(r.getByTestId("workout-header")).toBeTruthy();
  await settle();
});
it("passes explicit audience and resets private on account change", async () => {
  const h = harness();
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="a"
    />,
  );
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByRole("radio", { name: "Open nearby" }));
  fireEvent.press(r.getByText("Start the session"));
  expect(h.lobby.host).toHaveBeenLastCalledWith("Squats", "open");
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="b"
    />,
  );
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByText("Start the session"));
  expect(h.lobby.host).toHaveBeenLastCalledWith("Squats", "friends");
  await settle();
});
function workoutHarness() {
  const h = harness();
  const listeners = new Set<() => void>();
  let status:
    | import("@/domain/ports/togetherWorkout.port").TogetherWorkoutStatus
    | null = null;
  const workout: import("@/domain/ports/togetherWorkout.port").TogetherWorkoutPort =
    {
      getActive: jest.fn(),
      getPlan: jest.fn(),
      getOwnExecution: jest.fn(),
      applyOwnOperation: jest.fn(),
      review: jest.fn(),
      getReview: jest.fn(),
      finish: jest.fn(),
      promote: jest.fn(async () => {}),
      read: jest.fn(),
      save: jest.fn(),
      status: jest.fn((account, id) =>
        account === "a" && id === "local" ? status : null,
      ),
      subscribe: (l) => {
        listeners.add(l);
        return () => {
          listeners.delete(l);
        };
      },
    };
  return {
    ...h,
    lobby: { ...h.lobby, workout },
    workout,
    listeners,
    update: (
      sharing: import("@/domain/ports/togetherWorkout.port").TogetherWorkoutStatus["sharing"],
      receivedCount = 0,
    ) =>
      act(() => {
        status = {
          sessionId: "s",
          executionId: "e",
          localSessionId: "local",
          sharing,
          receivedCount,
          pendingCount: 2 - receivedCount,
        };
        listeners.forEach((l) => l());
      }),
  };
}
it("promotes only on consent using the fresh workout and shows durable receipt updates", async () => {
  const h = workoutHarness();
  const current: import("@/domain/models/session").WorkoutSession = {
    id: "local",
    userId: "a",
    workoutId: null,
    name: "Latest name",
    status: "in_progress",
    startedAt: "2026-10-04T09:00:00Z",
    completedAt: null,
    notes: null,
    exercises: [],
  };
  const getWorkout = jest.fn(() => current);
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Old name"
      accountId="a"
      localSessionId="local"
      getWorkout={getWorkout}
    />,
  );
  h.publish({ phase: "pending-approval" });
  fireEvent.press(r.getByText("Open"));
  expect(r.queryByText("Use my workout in Together")).toBeNull();
  h.publish({ phase: "joined" });
  expect(h.workout.promote).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Use my workout in Together"));
  expect(h.workout.promote).toHaveBeenCalledWith(current);
  h.update("active", 1);
  expect(r.getByText(/complete workout journal is retained/)).toBeTruthy();
  expect(r.queryByText(/Your workout remains personal/)).toBeNull();
  h.publish({ phase: "idle" });
  h.update("local-only");
  expect(r.queryByText("Start the session")).toBeNull();
  expect(r.queryByText("Join")).toBeNull();
  // Sharing has ended: an ordinary solo workout, no Together row (row 3).
  expect(r.queryByText(/My workout ·/)).toBeNull();
  expect(r.queryByTestId("together-workout-row")).toBeNull();
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Other"
      accountId="b"
      localSessionId="local"
      getWorkout={getWorkout}
    />,
  );
  expect(r.queryByText(/My workout ·/)).toBeNull();
  expect(r.getByText("Start")).toBeTruthy();
  r.unmount();
  expect(h.listeners.size).toBe(0);
});
it("rejects a changed personal workout and explains unsupported promotion without hiding logging", async () => {
  const h = workoutHarness();
  const getWorkout = jest.fn<
    ReturnType<
      NonNullable<
        React.ComponentProps<typeof TogetherLobbyContainer>["getWorkout"]
      >
    >,
    []
  >(() => null);
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="a"
      localSessionId="local"
      getWorkout={getWorkout}
    />,
  );
  h.publish({ phase: "hosting" });
  fireEvent.press(r.getByText("Open"));
  fireEvent.press(r.getByText("Use my workout in Together"));
  await r.findByText(/Could not complete this action/);
  expect(h.workout.promote).not.toHaveBeenCalled();
  const session: import("@/domain/models/session").WorkoutSession = {
    id: "changed",
    userId: "a",
    workoutId: null,
    name: "Squats",
    status: "in_progress",
    startedAt: "2026-10-04T09:00:00Z",
    completedAt: null,
    notes: null,
    exercises: [],
  };
  getWorkout.mockReturnValue(session);
  fireEvent.press(r.getByText("Use my workout in Together"));
  await r.findByText(/Could not complete this action/);
  session.id = "local";
  session.userId = "b";
  fireEvent.press(r.getByText("Use my workout in Together"));
  await r.findByText(/Could not complete this action/);
  expect(h.workout.promote).not.toHaveBeenCalled();
  session.userId = "a";
  jest
    .mocked(h.workout.promote)
    .mockRejectedValueOnce(Error("workout-unsupported"));
  fireEvent.press(r.getByText("Use my workout in Together"));
  await r.findByText(/This workout can’t be shared yet/);
  expect(r.getByText("Leave lobby · keep my workout")).toBeTruthy();
});

const plan = {
  name: "Shared plan",
  exercises: [
    { planExerciseId: "p", exerciseId: "squat", order: 0, targetSets: 3 },
  ],
};
const personal = (): WorkoutSession => ({
  id: "local",
  userId: "a",
  workoutId: null,
  name: "My workout",
  status: "in_progress",
  startedAt: "2026-10-05T09:00:00Z",
  completedAt: null,
  notes: null,
  exercises: [
    {
      id: "squat-slot",
      sessionId: "local",
      exerciseId: "squat",
      exerciseName: "Squat",
      sortOrder: 0,
      supersetGroup: null,
      isSubstituted: false,
      originalExerciseId: null,
      notes: null,
      sets: [],
    },
  ],
});
function sharingHarness() {
  const h = workoutHarness();
  let view: TogetherSharedSnapshot = {
    progress: [],
    plan,
    planHash: "hash",
    athletePlans: {},
    profiles: { other: "Mia" },
    athletes: [],
    previous: {},
    grants: [],
    closures: [],
    delegated: [],
    deliveries: [],
  };
  const shared: TogetherSharedPort = {
    getSnapshot: () => view,
    subscribe: () => () => {},
    publishOwnActivity: jest.fn(async () => {}),
    publishPlan: jest.fn(async () => {}),
    publishProfile: jest.fn(async () => {}),
    setOwnPlan: jest.fn(),
    setConsent: jest.fn(async () => {}),
    publishPrevious: jest.fn(async () => {}),
    requestDelegatedSet: jest.fn(async () => {}),
    consumeDelegated: jest.fn(),
    close: jest.fn(async () => {}),
  };
  const lobby: TogetherLobbyPort = {
    ...h.lobby,
    shared,
    removeParticipant: jest.fn(async () => {}),
    transports: ["lan", "nearby"],
    selectTransport: jest.fn(),
  };
  return {
    ...h,
    lobby,
    shared,
    setShared: (next: Partial<TogetherSharedSnapshot>) => {
      view = { ...view, ...next };
      h.publish({});
    },
  };
}
function mountShared(
  h: ReturnType<typeof sharingHarness>,
  extra: Partial<React.ComponentProps<typeof TogetherLobbyContainer>> = {},
) {
  return renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Mine"
      accountId="a"
      localSessionId="local"
      getWorkout={() => personal()}
      {...extra}
    />,
  );
}
function shareProps(r: ReturnType<typeof renderWithTheme>) {
  return r.UNSAFE_getByType(TogetherSharingPresenter)
    .props as React.ComponentProps<typeof TogetherSharingPresenter>;
}
/** Joining grants nothing by default here, so only the sheet's changes are counted. */
async function shareNothingByDefault() {
  await act(async () => {});
  act(() =>
    useTogetherSettings.setState({
      userId: "a",
      hydrated: true,
      sharing: { numbers: false, previous: false, logging: false },
    }),
  );
}
/** The engine records each grant as it is set, bumping its version. */
function recordGrants(h: ReturnType<typeof sharingHarness>) {
  let version = 0;
  jest
    .mocked(h.shared.setConsent)
    .mockImplementation(async (recipientId, consent) => {
      version++;
      h.setShared({
        grants: [{ ownerId: "a", recipientId, version, consent }],
      });
    });
}
function lastDialog() {
  return jest.mocked(Alert.alert).mock.calls.at(-1)![2]!;
}
it("offers only Nearby and Online, never a transport picker, and switches to remote only after local cancellation", async () => {
  const h = sharingHarness(),
    cloud = {} as TogetherCloudPort;
  const r = mountShared(h, { cloud });
  fireEvent.press(r.getByText("Start"));
  expect(r.queryByText(/hotspot|same Wi-Fi/)).toBeNull();
  expect(r.getByText("Online · internet required")).toBeTruthy();
  fireEvent.press(r.getByText("Nearby · no internet needed"));
  expect(h.lobby.selectTransport).not.toHaveBeenCalled();
  // Open nearby is Nearby-only: under Online it is disabled, never silently kept.
  fireEvent.press(r.getByRole("radio", { name: "Open nearby" }));
  fireEvent.press(r.getByText("Online · internet required"));
  expect(
    r.getByRole("radio", { name: "Open nearby" }).props.accessibilityState
      .disabled,
  ).toBe(true);
  expect(
    r.getByRole("radio", { name: "Partners" }).props.accessibilityState.checked,
  ).toBe(true);
  expect(r.getByText(/Open nearby works only with Nearby/)).toBeTruthy();
  let finish!: () => void;
  jest.mocked(h.lobby.cancel).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  fireEvent.press(r.getByText("Start the session"));
  expect(mockCloud).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(mockCloud).toHaveBeenCalledWith(
    expect.objectContaining({ cloud, accountId: "a" }),
  );
  void act(() => mockCloud.mock.calls.at(-1)![0].onLocal());
  expect(r.getByText("Start")).toBeTruthy();
});
it("late cancellation cannot switch another account to the remote flow", async () => {
  const h = sharingHarness(),
    cloud = {} as TogetherCloudPort;
  let finish!: () => void;
  jest.mocked(h.lobby.cancel).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  const r = mountShared(h, { cloud });
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByRole("radio", { name: "Partners" }));
  fireEvent.press(r.getByText("Online · internet required"));
  fireEvent.press(r.getByText("Start the session"));
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      cloud={cloud}
      accountId="b"
      workoutName="Other"
      getWorkout={() => ({ ...personal(), userId: "b" })}
    />,
  );
  await act(async () => finish());
  expect(mockCloud).not.toHaveBeenCalled();
  expect(r.getByText("Start")).toBeTruthy();
});
it("restores a cloud-owned workout directly and forwards personal restoration", async () => {
  const h = sharingHarness(),
    cloud = {} as TogetherCloudPort,
    onRestorePersonal = jest.fn(),
    session = {
      ...personal(),
      together: {
        sessionId: "s",
        executionId: "e",
        transport: "cloud" as const,
      },
    };
  mountShared(h, { cloud, getWorkout: () => session, onRestorePersonal });
  expect(mockCloud).toHaveBeenCalledWith(
    expect.objectContaining({ cloud, onRestorePersonal }),
  );
  expect(h.lobby.host).not.toHaveBeenCalled();
  await settle();
});
it("scopes PREV publication to explicit recipient, current owner and workout start", async () => {
  const h = sharingHarness(),
    getPrevious = jest.fn(() => [
      {
        exerciseId: "squat",
        setNumber: 1,
        reps: 8,
        weightKg: 60,
        recordedAt: 1,
      },
    ]);
  const r = mountShared(h, { getPrevious });
  await shareNothingByDefault();
  h.publish({
    phase: "hosting",
    role: "host",
    sessionId: "s1",
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  await act(async () =>
    shareProps(r).onChange({ recipient: "other", value: true }),
  );
  expect(h.shared.setConsent).toHaveBeenCalledWith("other", {
    numbers: false,
    prev: true,
    logging: false,
  });
  expect(h.shared.publishPrevious).toHaveBeenCalledWith(
    "other",
    getPrevious(),
    Date.parse(personal().startedAt),
  );
  jest.mocked(h.shared.publishPrevious).mockClear();
  // Previous values are off for Mia again; showing numbers publishes no PREV.
  await act(async () =>
    shareProps(r).onChange({ key: "numbers", value: true }),
  );
  expect(h.shared.setConsent).toHaveBeenLastCalledWith("other", {
    numbers: true,
    prev: false,
    logging: false,
  });
  expect(h.shared.publishPrevious).not.toHaveBeenCalled();
});
it("does not publish PREV after a delayed grant crosses accounts", async () => {
  const h = sharingHarness();
  let finish!: () => void;
  jest.mocked(h.shared.setConsent).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  const getPrevious = jest.fn(() => []);
  // Account b's stored defaults are not under test here.
  const rehydrate = useTogetherSettings.getState().rehydrate;
  act(() =>
    useTogetherSettings.setState({ rehydrate: jest.fn(async () => {}) }),
  );
  const r = mountShared(h, { getPrevious });
  await shareNothingByDefault();
  h.publish({
    phase: "hosting",
    role: "host",
    sessionId: "s1",
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  act(() => shareProps(r).onChange({ key: "previous", value: true }));
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="b"
      workoutName="Other"
      getWorkout={() => ({ ...personal(), userId: "b" })}
      getPrevious={getPrevious}
    />,
  );
  await act(async () => finish());
  expect(getPrevious).not.toHaveBeenCalled();
  expect(h.shared.publishPrevious).not.toHaveBeenCalled();
  act(() => useTogetherSettings.setState({ rehydrate }));
});
it("never reads PREV from a draft belonging to another account", async () => {
  const h = sharingHarness(),
    getPrevious = jest.fn(() => []);
  const r = mountShared(h, {
    getWorkout: () => ({ ...personal(), userId: "b" }),
    getPrevious,
  });
  h.publish({
    phase: "hosting",
    role: "host",
    sessionId: "s1",
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  await act(async () =>
    shareProps(r).onChange({ key: "previous", value: true }),
  );
  expect(h.shared.setConsent).toHaveBeenCalled();
  expect(getPrevious).not.toHaveBeenCalled();
});
it("publishes the chosen display name only while admitted and tolerates failed profile delivery", async () => {
  const h = sharingHarness();
  jest.mocked(h.shared.publishProfile).mockRejectedValue(new Error("offline"));
  mountShared(h, { displayName: "Brad" });
  expect(h.shared.publishProfile).not.toHaveBeenCalled();
  await act(async () => h.publish({ phase: "joined" }));
  expect(h.shared.publishProfile).toHaveBeenCalledWith("Brad");
});
it("adopts an offered plan deliberately and never offers replacement over logged sets", async () => {
  const h = sharingHarness(),
    onAdoptPlan = jest.fn();
  const r = mountShared(h, { onAdoptPlan });
  h.publish({ phase: "joined", role: "guest" });
  fireEvent.press(r.getByText("Open"));
  expect(onAdoptPlan).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Add their plan to mine"));
  expect(onAdoptPlan).toHaveBeenLastCalledWith(plan, "append");
  fireEvent.press(r.getByText("Use this plan"));
  expect(onAdoptPlan).toHaveBeenLastCalledWith(plan, "replace-empty");
  const session = personal();
  session.exercises = [
    {
      id: "x",
      sessionId: "local",
      exerciseId: "squat",
      exerciseName: "Squat",
      sortOrder: 0,
      supersetGroup: null,
      isSubstituted: false,
      originalExerciseId: null,
      notes: null,
      sets: [
        {
          id: "set",
          sessionExerciseId: "x",
          setNumber: 1,
          weightKg: 60,
          reps: 8,
          rpe: null,
          durationSeconds: null,
          distanceMeters: null,
          isCompleted: true,
          completedAt: null,
        },
      ],
    },
  ];
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Mine"
      accountId="a"
      getWorkout={() => session}
      onAdoptPlan={onAdoptPlan}
    />,
  );
  expect(r.queryByText("Use this plan")).toBeNull();
  expect(r.getByText("Add their plan to mine")).toBeTruthy();
});
it("promotes and publishes only the current host plan; guests keep their own plan", async () => {
  const h = sharingHarness();
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  const r = mountShared(h);
  h.publish({ phase: "hosting", role: "host" });
  fireEvent.press(r.getByText("Open"));
  await act(async () =>
    fireEvent.press(r.getByText("Use my workout in Together")),
  );
  expect(h.shared.setOwnPlan).toHaveBeenCalledWith(plan);
  expect(h.shared.publishPlan).toHaveBeenCalledWith(plan);
  jest.mocked(h.shared.publishPlan).mockClear();
  h.publish({ phase: "joined", role: "guest" });
  await act(async () =>
    fireEvent.press(r.getByText("Use my workout in Together")),
  );
  expect(h.shared.publishPlan).not.toHaveBeenCalled();
});
it("does not publish an old account's plan after delayed promotion", async () => {
  const h = sharingHarness();
  let finish!: () => void;
  jest.mocked(h.workout.promote).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  const r = mountShared(h);
  h.publish({ phase: "hosting", role: "host" });
  fireEvent.press(r.getByText("Open"));
  fireEvent.press(r.getByText("Use my workout in Together"));
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="b"
      workoutName="Other"
      getWorkout={() => ({ ...personal(), userId: "b" })}
    />,
  );
  await act(async () => finish());
  expect(h.shared.setOwnPlan).not.toHaveBeenCalled();
  expect(h.shared.publishPlan).not.toHaveBeenCalled();
});
it("partner view delegates only the displayed revision and returns to own workout on removal", async () => {
  const h = sharingHarness();
  const r = mountShared(h, {
    displayName: "Brad",
    children: (row, partnerView) => (
      <View testID={partnerView ? "partner-screen" : "personal-workout"}>
        {row}
        {partnerView}
      </View>
    ),
  });
  h.publish({
    phase: "joined",
    members: [
      { userId: "a", host: false },
      { userId: "other", host: true },
    ],
  });
  h.update("active");
  fireEvent.press(r.getByLabelText("Show Mia’s workout"));
  expect(r.queryByTestId("personal-workout")).toBeNull();
  // The strip stays: the partner's workout renders inside the active screen.
  expect(r.getByTestId("partner-screen")).toBeTruthy();
  expect(r.getByTestId("together-workout-row")).toBeTruthy();
  const p = r.UNSAFE_getByType(TogetherPartnerPresenter)
    .props as React.ComponentProps<typeof TogetherPartnerPresenter>;
  expect(p.tone).toBe("info");
  expect(p.editable).toBe(false);
  // No numbers or fill-in from Mia yet: a commit goes nowhere.
  act(() => {
    p.outbox.edit("x", { reps: 5, weightKg: 50 }, "");
    p.outbox.commit("x", "slot");
  });
  await act(async () => {});
  expect(h.shared.requestDelegatedSet).not.toHaveBeenCalled();
  // Your own avatar is the only way back.
  expect(r.queryByText("Back to my workout")).toBeNull();
  expect(r.queryByText("Mine")).toBeNull();
  fireEvent.press(r.getByLabelText("Show my workout"));
  expect(r.getByTestId("personal-workout")).toBeTruthy();
  fireEvent.press(r.getByLabelText("Show Mia’s workout"));
  h.publish({ members: [{ userId: "a", host: false }] });
  expect(r.getByTestId("personal-workout")).toBeTruthy();
});
it("fill-in edits a Nearby partner's planned set at once, and a revoked grant locks the rows mid-view", async () => {
  const uuid = jest.spyOn(Crypto, "randomUUID").mockReturnValue("row-2");
  const h = sharingHarness();
  const grant = (logging: boolean, version: number) => [
    {
      ownerId: "other",
      recipientId: "a",
      version,
      consent: { numbers: true, prev: true, logging },
    },
  ];
  h.setShared({
    athletePlans: {
      other: {
        name: "Lower Body B",
        exercises: [
          {
            planExerciseId: "slot",
            exerciseId: "squat",
            order: 0,
            targetSets: 2,
          },
        ],
      },
    },
    athletes: [
      {
        userId: "other",
        revision: 4,
        restEndsAt: null,
        exercises: {
          slot: {
            exerciseId: "squat",
            skipped: false,
            sets: [{ setId: "s1", reps: 8, weightKg: 60, completed: true }],
          },
        },
      },
    ],
    previous: {
      other: [
        {
          exerciseId: "squat",
          setNumber: 2,
          reps: 8,
          weightKg: 57.5,
          recordedAt: 1,
        },
      ],
    },
    grants: grant(true, 1),
  });
  let refuse!: (error: Error) => void;
  jest
    .mocked(h.shared.requestDelegatedSet)
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(
      () => new Promise<void>((_, reject) => (refuse = reject)),
    );
  const r = mountShared(h, {
    displayName: "Brad",
    exerciseNames: { squat: "Squat" },
    children: (row, partnerView) => (
      <>
        {row}
        {partnerView}
      </>
    ),
  });
  h.publish({
    phase: "joined",
    members: [
      { userId: "a", host: false },
      { userId: "other", host: true },
    ],
  });
  h.update("active");
  fireEvent.press(r.getByLabelText("Show Mia’s workout"));
  expect(r.getByText("Logging for Mia · changes Mia’s record")).toBeTruthy();
  const reps = () => r.getAllByTestId("set-logger-reps");
  expect(reps().map((input) => input.props.value)).toEqual(["8", ""]);
  expect(reps()[1]!.props.editable).toBe(true);
  // Prev on the planned row is Mia's own value; tapping it logs the set for her.
  fireEvent.press(r.getByText("8 reps • 57.5 kg"));
  await waitFor(() =>
    expect(h.shared.requestDelegatedSet).toHaveBeenCalledWith(
      "other",
      {
        type: "upsertSet",
        planExerciseId: "slot",
        set: {
          setId: expect.any(String),
          reps: 8,
          weightKg: 57.5,
          completed: true,
        },
      },
      4,
    ),
  );
  // Mia's projection echoes it; only then does the next edit go, at her new revision.
  const echoed = h.shared.getSnapshot().athletes[0]!;
  act(() =>
    h.setShared({
      athletes: [
        {
          ...echoed,
          revision: 5,
          exercises: {
            slot: {
              ...echoed.exercises.slot!,
              sets: [
                ...echoed.exercises.slot!.sets,
                { setId: "row-2", reps: 8, weightKg: 57.5, completed: true },
              ],
            },
          },
        },
      ],
    }),
  );
  // A second edit is in flight when Mia turns fill-in off.
  fireEvent.changeText(reps()[0]!, "9");
  fireEvent(reps()[0]!, "blur");
  expect(h.shared.requestDelegatedSet).toHaveBeenCalledTimes(2);
  expect(h.shared.requestDelegatedSet).toHaveBeenLastCalledWith(
    "other",
    {
      type: "upsertSet",
      planExerciseId: "slot",
      set: { setId: "s1", reps: 9, weightKg: 60, completed: true },
    },
    5,
  );
  act(() => h.setShared({ grants: grant(false, 2) }));
  await act(async () => refuse(new Error("permission-changed")));
  expect(r.getByText("Mia · read-only. Fill-in is off.")).toBeTruthy();
  expect(reps().every((input) => input.props.editable === false)).toBe(true);
  expect(reps()[0]!.props.value).toBe("8");
  expect(r.getByTestId("set-logger-sync-notsent")).toBeTruthy();
  expect(r.getByText(/could not be sent to Mia/)).toBeTruthy();
  fireEvent(reps()[0]!, "blur");
  expect(h.shared.requestDelegatedSet).toHaveBeenCalledTimes(2);
  uuid.mockRestore();
});
it("removal is generation-bound and does nothing when dismissed", async () => {
  const h = sharingHarness();
  const r = mountShared(h);
  h.publish({
    phase: "hosting",
    role: "host",
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  act(() => shareProps(r).onRemove!("other"));
  expect(h.lobby.removeParticipant).not.toHaveBeenCalled();
  const oldRemove = lastDialog().find((b) => b.text === "Remove")!;
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="b"
      workoutName="Other"
    />,
  );
  await act(async () => oldRemove.onPress!());
  expect(h.lobby.removeParticipant).not.toHaveBeenCalled();
});
it("confirms removal; only the host is offered it", async () => {
  const h = sharingHarness();
  const r = mountShared(h);
  h.publish({
    phase: "hosting",
    role: "host",
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  expect(shareProps(r).removable?.map((p) => p.userId)).toEqual(["other"]);
  act(() => shareProps(r).onRemove!("other"));
  // What a tap outside presses: never the destructive one.
  expect(safeAnswer(lastDialog() as PopUpButton[])?.text).toBe("Keep training");
  await act(async () =>
    lastDialog().find((b) => b.text === "Remove")!.onPress!(),
  );
  expect(h.lobby.removeParticipant).toHaveBeenCalledWith("other");
  h.publish({ role: "guest" });
  expect(shareProps(r).removable).toBeUndefined();
});
it("a late lobby leave cannot cancel a newer account's lobby", async () => {
  const h = sharingHarness();
  let finish!: () => void;
  jest.mocked(h.shared.close).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  const r = mountShared(h);
  h.publish({ phase: "hosting", role: "host" });
  fireEvent.press(r.getByText("Open"));
  fireEvent.press(r.getByText("Leave lobby · keep my workout"));
  r.rerender(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="c"
      workoutName="Third"
    />,
  );
  const cancellations = jest.mocked(h.lobby.cancel).mock.calls.length;
  await act(async () => finish());
  expect(h.lobby.cancel).toHaveBeenCalledTimes(cancellations);
});
it("explicit leave signals shared closure before cancelling; review and partner navigation dismiss locally", async () => {
  const h = sharingHarness();
  const r = mountShared(h);
  h.publish({ phase: "joined", role: "guest" });
  fireEvent.press(r.getByText("Open"));
  await act(async () =>
    fireEvent.press(r.getByText("Leave lobby · keep my workout")),
  );
  expect(h.shared.close).toHaveBeenCalledWith("leave");
  expect(h.lobby.cancel).toHaveBeenCalled();
  fireEvent.press(r.getByText("Open"));
  h.update("active");
  fireEvent.press(r.getByText("Review my result"));
  expect(router.push).toHaveBeenLastCalledWith({
    pathname: "/(app)/session/together-review",
    params: { localSessionId: "local" },
  });
  fireEvent.press(r.getByText("Open"));
  fireEvent.press(r.getByText("Training partners"));
  expect(router.push).toHaveBeenLastCalledWith("/(app)/together/partners");
});

it("workout row opens settings and the leave sheet while self selection restores the personal view", () => {
  const h = sharingHarness();
  const r = mountShared(h);
  h.publish({
    phase: "joined",
    role: "guest",
    members: [
      { userId: "a", host: true },
      { userId: "b", host: false },
    ],
  });
  h.update("active");
  const row = () => r.UNSAFE_getByType(TogetherWorkoutRow).props;
  // A guest's strip: Leave, the settings cog, no Invite.
  expect(row().endLabel).toBe("Leave");
  expect(row().onInvite).toBeUndefined();
  expect(row().status).toBe("In sync · 2 training");
  // The cog opens row 4's sharing sheet; Done closes it.
  expect(shareProps(r).visible).toBe(false);
  void act(() => row().onSettings());
  expect(shareProps(r).visible).toBe(true);
  act(() => shareProps(r).onDone());
  expect(shareProps(r).visible).toBe(false);
  void act(() => row().onSelect("b"));
  expect(r.UNSAFE_getByType(TogetherPartnerPresenter)).toBeTruthy();
  void act(() => row().onSelect("a"));
  expect(r.UNSAFE_queryByType(TogetherPartnerPresenter)).toBeNull();
  // Leave opens row 3's sheet, not the settings.
  void act(() => row().onEnd());
  expect(r.getByText("Leave the host’s session?")).toBeTruthy();
});

it("warms own history after local admission without gating lobby or sharing without consent", async () => {
  const h = sharingHarness();
  const refreshPrevious = jest.fn<
    Promise<readonly TogetherPreviousRow[]>,
    [() => boolean]
  >(async () => []);
  const r = mountShared(h, { refreshPrevious });
  h.publish({ phase: "hosting", role: "host" });
  await act(async () => {});
  expect(refreshPrevious).toHaveBeenCalledTimes(1);
  expect(refreshPrevious.mock.calls[0]![0]()).toBe(true);
  expect(h.shared.publishPrevious).not.toHaveBeenCalled();
  r.unmount();
  expect(refreshPrevious.mock.calls[0]![0]()).toBe(false);
});

it.each(["current", "revoked", "regranted", "workout", "unmounted"])(
  "refreshes consented PREV only for the unchanged grant: %s",
  async (state) => {
    const h = sharingHarness();
    const refreshed = [
      {
        exerciseId: "squat",
        setNumber: 1,
        reps: 8,
        weightKg: 80,
        recordedAt: 1,
      },
    ];
    const refreshPrevious = jest.fn<
      Promise<readonly TogetherPreviousRow[]>,
      [() => boolean]
    >(async () => []);
    let workout = personal();
    const r = mountShared(h, {
      refreshPrevious,
      getPrevious: () => [],
      getWorkout: () => workout,
    });
    await shareNothingByDefault();
    h.publish({
      phase: "hosting",
      role: "host",
      sessionId: "s1",
      members: [
        { userId: "a", host: true },
        { userId: "other", host: false },
      ],
    });
    await act(async () => {});
    recordGrants(h);
    let resolve!: (rows: readonly TogetherPreviousRow[]) => void;
    refreshPrevious.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const grant = {
      ownerId: "a",
      recipientId: "other",
      version: 1,
      consent: { prev: true, numbers: false, logging: false },
    };
    await act(async () => {
      shareProps(r).onChange({ key: "previous", value: true });
    });
    expect(h.shared.publishPrevious).toHaveBeenCalledWith(
      "other",
      [],
      Date.parse(workout.startedAt),
    );
    if (state === "revoked")
      await act(async () => {
        shareProps(r).onChange({ recipient: "other", value: false });
      });
    if (state === "regranted")
      h.setShared({ grants: [{ ...grant, version: 3 }] });
    if (state === "workout") workout = { ...workout, id: "another" };
    if (state === "unmounted") r.unmount();
    await act(async () => resolve(refreshed));
    expect(h.shared.publishPrevious).toHaveBeenCalledTimes(
      state === "current" ? 2 : 1,
    );
    if (state === "current")
      expect(h.shared.publishPrevious).toHaveBeenLastCalledWith(
        "other",
        refreshed,
        Date.parse(workout.startedAt),
      );
  },
);

it("omits skipped PREV in cached and refreshed publication, using the current workout on resend", async () => {
  const h = sharingHarness();
  const squat = personal().exercises[0]!;
  let workout = {
    ...personal(),
    exercises: [
      { ...squat, skipped: true },
      { ...squat, id: "press-slot", exerciseId: "press", skipped: false },
      { ...squat, id: "row-slot", exerciseId: "row", skipped: false },
    ],
  };
  const rows = ["squat", "press", "row"].map((exerciseId) => ({
    exerciseId,
    setNumber: 1,
    reps: 8,
    weightKg: 60,
    recordedAt: 1,
  }));
  const refreshPrevious = jest.fn<
    Promise<readonly TogetherPreviousRow[]>,
    [() => boolean]
  >(async () => []);
  const r = mountShared(h, {
    getWorkout: () => workout,
    getPrevious: () => rows,
    refreshPrevious,
  });
  await shareNothingByDefault();
  h.publish({
    phase: "hosting",
    role: "host",
    sessionId: "s1",
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  await act(async () => {});
  recordGrants(h);
  let resolve!: (value: readonly TogetherPreviousRow[]) => void;
  refreshPrevious.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  await act(async () => {
    shareProps(r).onChange({ key: "previous", value: true });
  });
  expect(h.shared.publishPrevious).toHaveBeenLastCalledWith(
    "other",
    rows.slice(1),
    Date.parse(workout.startedAt),
  );
  workout = {
    ...workout,
    exercises: workout.exercises.map((e) =>
      e.exerciseId === "row" ? { ...e, skipped: true } : e,
    ),
  };
  await act(async () => resolve(rows.map((row) => ({ ...row, weightKg: 80 }))));
  expect(h.shared.publishPrevious).toHaveBeenLastCalledWith(
    "other",
    [{ ...rows[1], weightKg: 80 }],
    Date.parse(workout.startedAt),
  );
  r.unmount();
});

it("consumes a detail host intent once and does not restart after an error or cancellation", async () => {
  const h = harness();
  const consume = jest.fn();
  jest.mocked(h.lobby.host).mockRejectedValueOnce(new Error("unavailable"));
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="me"
      workoutName="Squats"
      initialHostAudience="open"
      onConsumeHostIntent={consume}
    />,
  );
  await waitFor(() => expect(h.lobby.host).toHaveBeenCalledTimes(1));
  expect(h.lobby.host).toHaveBeenCalledWith("Squats", "open");
  expect(consume).toHaveBeenCalledTimes(1);
  await waitFor(() =>
    expect(
      r.getByText(
        "Could not finish preparing Together. Your workout stays on this device. Open settings to retry sharing or review your result.",
      ),
    ).toBeTruthy(),
  );
  void act(() => mockSheet.mock.calls.at(-1)![0].onClose());
  h.publish({ phase: "idle" });
  expect(h.lobby.host).toHaveBeenCalledTimes(1);
});

it.each(["ready", "cancel", "account"])(
  "defers detail hosting while preparing and handles %s",
  async (outcome) => {
    const h = harness();
    h.publish({ phase: "preparing" });
    const consume = jest.fn();
    const render = (accountId: string) => (
      <TogetherLobbyContainer
        lobby={h.lobby}
        accountId={accountId}
        workoutName="Squats"
        initialHostAudience="open"
        onConsumeHostIntent={consume}
      />
    );
    const r = renderWithTheme(render("me"));
    expect(h.lobby.host).not.toHaveBeenCalled();
    if (outcome === "cancel")
      void act(() => mockSheet.mock.calls.at(-1)![0].onClose());
    if (outcome === "account") {
      r.rerender(render("other"));
      r.rerender(render("me"));
    }
    h.publish({ phase: "idle" });
    expect(h.lobby.host).toHaveBeenCalledTimes(outcome === "ready" ? 1 : 0);
    await settle();
  },
);

it.each(["cloud", "local"] as const)(
  "does not auto-host over an existing %s workout checkpoint",
  async (transport) => {
    const h = harness();
    const consume = jest.fn();
    const session: WorkoutSession = {
      ...personal(),
      together: {
        sessionId: "owned",
        executionId: "own-execution",
        ...(transport === "cloud" ? { transport: "cloud" as const } : {}),
      },
    };
    renderWithTheme(
      <TogetherLobbyContainer
        lobby={h.lobby}
        accountId="a"
        workoutName="Squats"
        cloud={{} as TogetherCloudPort}
        getWorkout={() => session}
        initialHostAudience="open"
        onConsumeHostIntent={consume}
      />,
    );
    expect(h.lobby.host).not.toHaveBeenCalled();
    expect(consume).toHaveBeenCalledTimes(1);
    expect(session.together?.sessionId).toBe("owned");
    if (transport === "cloud") expect(mockCloud).toHaveBeenCalled();
    await settle();
  },
);

it("background consumes a pending detail host intent before preparation completes", () => {
  let lifecycle!: (state: AppStateStatus) => void;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    lifecycle = callback;
    return { remove: jest.fn() };
  });
  const h = harness();
  h.publish({ phase: "preparing" });
  const consume = jest.fn();
  renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="a"
      workoutName="Squats"
      initialHostAudience="open"
      onConsumeHostIntent={consume}
    />,
  );
  act(() => lifecycle("background"));
  expect(consume).toHaveBeenCalledTimes(1);
  h.publish({ phase: "idle" });
  act(() => lifecycle("active"));
  expect(h.lobby.host).not.toHaveBeenCalled();
  expect(mockSheet.mock.calls.at(-1)![0].visible).toBe(false);
});

it("starts online training partners only after explicit connection selection", async () => {
  const h = sharingHarness(),
    cloud = {} as TogetherCloudPort;
  const r = mountShared(h, { cloud });
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByRole("radio", { name: "Partners" }));
  fireEvent.press(r.getByText("Online · internet required"));
  fireEvent.press(r.getByText("Start the session"));
  await waitFor(() =>
    expect(mockCloud).toHaveBeenCalledWith(
      expect.objectContaining({ cloud, initialHost: "friends" }),
    ),
  );
  expect(h.lobby.host).not.toHaveBeenCalled();
});

it("routes a training-partners detail intent independently of local credential preparation", async () => {
  const h = sharingHarness(),
    cloud = {} as TogetherCloudPort;
  h.publish({ phase: "preparing" });
  const consume = jest.fn();
  mountShared(h, {
    cloud,
    initialHostAudience: "friends",
    initialHostConnection: "online",
    onConsumeHostIntent: consume,
  });
  await waitFor(() =>
    expect(mockCloud).toHaveBeenCalledWith(
      expect.objectContaining({ cloud, initialHost: "friends" }),
    ),
  );
  expect(consume).toHaveBeenCalledTimes(1);
  expect(h.lobby.host).not.toHaveBeenCalled();
});

it.each([
  ["an Online workout", "cloud" as const, true],
  ["a Nearby workout", undefined, false],
])(
  "a training-partners detail intent on %s goes to the Online sheet only for Online (PER-250)",
  async (_label, transport, routed) => {
    const h = sharingHarness(),
      cloud = {} as TogetherCloudPort;
    const consume = jest.fn();
    mountShared(h, {
      cloud,
      getWorkout: () => ({
        ...personal(),
        together: { sessionId: "ended", executionId: "ended", transport },
      }),
      initialHostAudience: "friends",
      initialHostConnection: "online",
      onConsumeHostIntent: consume,
    });
    await act(async () => {});
    expect(consume).toHaveBeenCalledTimes(1);
    const hosted = mockCloud.mock.calls.some(
      ([props]) =>
        (props as { initialHost?: string }).initialHost === "friends",
    );
    expect(hosted).toBe(routed);
    expect(h.lobby.host).not.toHaveBeenCalled();
  },
);

it("hosts partners locally by default without contacting cloud", async () => {
  const h = sharingHarness();
  const r = mountShared(h, { cloud: {} as TogetherCloudPort });
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByRole("radio", { name: "Partners" }));
  fireEvent.press(r.getByText("Start the session"));
  // The open workout's plan and start ride in the advert (PER-60).
  expect(h.lobby.host).toHaveBeenCalledWith("Mine", "friends", {
    startedAt: expect.any(Number),
    plan: [{ name: "Squat", sets: 1, reps: null }],
  });
  expect(mockCloud).not.toHaveBeenCalled();
  await settle();
});
it("waits for credentials then hosts local partner detail intent", async () => {
  const h = sharingHarness();
  h.publish({ phase: "preparing" });
  const consume = jest.fn();
  mountShared(h, {
    initialHostAudience: "friends",
    onConsumeHostIntent: consume,
  });
  expect(h.lobby.host).not.toHaveBeenCalled();
  h.publish({ phase: "idle" });
  expect(h.lobby.host).toHaveBeenCalledWith(
    "Mine",
    "friends",
    expect.objectContaining({ plan: [{ name: "Squat", sets: 1, reps: null }] }),
  );
  expect(consume).toHaveBeenCalledTimes(1);
  expect(mockCloud).not.toHaveBeenCalled();
  await settle();
});

it("starts and promotes the detail workout before showing the actual invitation, and Back preserves it", async () => {
  const h = sharingHarness();
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  jest.mocked(h.lobby.host).mockImplementation(async () => {
    h.emit({
      phase: "hosting",
      role: "host",
      audience: "invite-only",
      invitation: "signed-real-payload",
    });
  });
  const share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
  const r = mountShared(h, { initialHostAudience: "invite-only" });
  await waitFor(() => expect(r.getByText("Invite partners")).toBeTruthy());
  expect(h.workout.promote).toHaveBeenCalledWith(
    expect.objectContaining({ id: "local", userId: "a" }),
  );
  expect(h.shared.publishPlan).toHaveBeenCalledWith(plan);
  expect(mockSheet.mock.calls.at(-1)![0].title).toBe("Mine");
  expect(r.UNSAFE_getByType("QRCode" as never).props.value).toBe(
    "persistencemobile://together/join?connection=local&invitation=signed-real-payload&transport=lan",
  );
  fireEvent.press(r.getByText("Share"));
  expect(share).toHaveBeenCalledWith({
    url: "persistencemobile://together/join?connection=local&invitation=signed-real-payload&transport=lan",
  });
  void act(() => mockSheet.mock.calls.at(-1)![0].onClose());
  expect(mockSheet.mock.calls.at(-1)![0].visible).toBe(false);
  expect(h.lobby.cancel).not.toHaveBeenCalled();
  // The strip: Invite reopens the invitation, the cog opens settings.
  h.update("active");
  h.publish({ members: [{ userId: "a", host: true }] });
  const row = () => r.UNSAFE_getByType(TogetherWorkoutRow).props;
  expect(row().status).toBe("Waiting for people · 1 of 4");
  void act(() => row().onInvite());
  expect(r.getByText("Invite partners")).toBeTruthy();
  void act(() => row().onSettings());
  expect(shareProps(r).visible).toBe(true);
  expect(
    r.getByText(
      "This session only. Defaults live in Train › Together › Settings.",
    ),
  ).toBeTruthy();
  share.mockRestore();
});

it.each(["hosting-fails", "promotion-fails", "cancelled"])(
  "does not claim a live shared session when %s",
  async (outcome) => {
    const h = sharingHarness();
    let release!: () => void;
    jest.mocked(h.lobby.host).mockImplementation(async () => {
      if (outcome === "cancelled")
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      h.emit({
        phase: outcome === "hosting-fails" ? "unavailable" : "hosting",
        role: "host",
        invitation: "signed",
        error: outcome === "hosting-fails" ? "network" : undefined,
      });
    });
    if (outcome === "promotion-fails")
      jest
        .mocked(h.workout.promote)
        .mockRejectedValue(new Error("workout-unsupported"));
    const r = mountShared(h, { initialHostAudience: "invite-only" });
    if (outcome === "cancelled") {
      void act(() => mockSheet.mock.calls.at(-1)![0].onClose());
      await act(async () => release());
    } else await act(async () => {});
    expect(r.queryByText("Invite partners")).toBeNull();
    if (outcome === "cancelled")
      expect(mockSheet.mock.calls.at(-1)![0].visible).toBe(false);
    else expect(mockSheet.mock.calls.at(-1)![0].title).toBe("Train together");
    if (outcome !== "promotion-fails")
      expect(h.workout.promote).not.toHaveBeenCalled();
  },
);

it("retries failed host plan publication after promotion without hosting or promoting twice", async () => {
  const h = sharingHarness();
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  jest.mocked(h.lobby.host).mockImplementation(async () => {
    h.emit({ phase: "hosting", role: "host", invitation: "signed" });
  });
  jest.mocked(h.workout.promote).mockImplementation(async () => {
    h.update("active");
  });
  jest.mocked(h.shared.publishPlan).mockRejectedValueOnce(new Error("network"));
  const r = mountShared(h, { initialHostAudience: "invite-only" });
  await waitFor(() =>
    expect(r.getByText("Retry sharing my workout")).toBeTruthy(),
  );
  expect(r.queryByText("Invite partners")).toBeNull();
  fireEvent.press(r.getByText("Retry sharing my workout"));
  await waitFor(() => expect(r.getByText("Invite partners")).toBeTruthy());
  expect(h.lobby.host).toHaveBeenCalledTimes(1);
  expect(h.workout.promote).toHaveBeenCalledTimes(1);
  expect(h.shared.publishPlan).toHaveBeenCalledTimes(2);
});

it.each(["existing-authority", "wrong-account"])(
  "refuses to replace %s before starting a local host",
  async (reason) => {
    const h = sharingHarness();
    const draft = personal();
    if (reason === "existing-authority")
      draft.together = { sessionId: "kept", executionId: "own" };
    else draft.userId = "other";
    const r = mountShared(h, { getWorkout: () => draft });
    fireEvent.press(r.getByText("Start"));
    fireEvent.press(r.getByText("Start the session"));
    await r.findByText(/Could not finish preparing Together/);
    expect(h.lobby.host).not.toHaveBeenCalled();
    expect(h.workout.promote).not.toHaveBeenCalled();
  },
);

it("does not expose new sharing or consume a host action when entry access is denied", async () => {
  const h = harness();
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      accountId="me"
      workoutName="My workout"
      allowNewSharing={false}
      initialHostAudience="invite-only"
    >
      {(row) => <View testID="personal-workout">{row}</View>}
    </TogetherLobbyContainer>,
  );
  expect(r.getByTestId("personal-workout")).toBeTruthy();
  expect(r.queryByTestId("together-workout-row")).toBeNull();
  expect(r.queryByText("Start the session")).toBeNull();
  expect(h.lobby.host).not.toHaveBeenCalled();
  expect(h.lobby.browse).not.toHaveBeenCalled();
  await settle();
});

it("keeps one startup screen across host cleanup, credentials and workout promotion", async () => {
  const h = sharingHarness();
  let finishHost!: () => void;
  let finishPromotion!: () => void;
  jest.mocked(h.lobby.host).mockImplementation(async () => {
    await new Promise<void>((resolve) => {
      finishHost = resolve;
    });
  });
  jest.mocked(h.workout.promote).mockReturnValue(
    new Promise<void>((resolve) => {
      finishPromotion = resolve;
    }),
  );
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  const r = mountShared(h, { initialHostAudience: "invite-only" });
  expect(r.getByTestId("together-sheet-starting")).toBeTruthy();
  expect(r.queryByText("Start the session")).toBeNull();
  h.publish({ phase: "preparing" });
  expect(mockSheet.mock.calls.at(-1)![0].title).toBe("Train together");
  h.publish({ phase: "hosting", role: "host", invitation: "signed" });
  await act(async () => finishHost());
  await waitFor(() => expect(h.workout.promote).toHaveBeenCalledTimes(1));
  expect(mockSheet.mock.calls.at(-1)![0].title).toBe("Train together");
  expect(r.queryByText("Use my workout in Together")).toBeNull();
  expect(r.queryByText("Invite partners")).toBeNull();
  await act(async () => finishPromotion());
  await waitFor(() => expect(r.getByText("Invite partners")).toBeTruthy());
  expect(h.lobby.host).toHaveBeenCalledTimes(1);
});

it.each(["button", "swipe"])(
  "cancels native startup through %s without reopening when hosting settles",
  async (mode) => {
    const h = sharingHarness();
    let finishHost!: () => void;
    jest.mocked(h.lobby.host).mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        finishHost = resolve;
      });
    });
    const consume = jest.fn();
    const r = mountShared(h, {
      initialHostAudience: "invite-only",
      onConsumeHostIntent: consume,
    });
    h.publish({ phase: "preparing" });
    if (mode === "button")
      fireEvent.press(r.getByText("Cancel · keep my workout"));
    else void act(() => mockSheet.mock.calls.at(-1)![0].onClose());
    await waitFor(() => expect(h.lobby.cancel).toHaveBeenCalledTimes(1));
    h.publish({ phase: "hosting", role: "host", invitation: "signed" });
    await act(async () => finishHost());
    expect(mockSheet.mock.calls.at(-1)![0].visible).toBe(false);
    expect(h.workout.promote).not.toHaveBeenCalled();
    expect(h.lobby.host).toHaveBeenCalledTimes(1);
  },
);

it("a Nearby host gets the Online sheet: code to copy, who is in, and End through the leave sheet (PER-249)", async () => {
  const h = sharingHarness();
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  jest.mocked(h.lobby.host).mockImplementation(async () => {
    h.emit({
      phase: "hosting",
      role: "host",
      invitation: "signed",
      invitationCode: "4KQ928",
      members: [{ userId: "b" }, { userId: "a", host: true }] as never,
    });
  });
  jest.mocked(h.workout.promote).mockImplementation(async () => {
    h.update("active");
  });
  const r = mountShared(h, { initialHostAudience: "friends" });
  await waitFor(() => expect(r.getByText("Invite partners")).toBeTruthy());
  expect(r.getByText("4KQ-928")).toBeTruthy();
  expect(r.getByText("Who’s in · 2 of 4")).toBeTruthy();
  expect(r.getByText("You")).toBeTruthy();
  await act(async () => fireEvent.press(r.getByText("Copy code")));
  expect(mockCopy).toHaveBeenCalledWith("4KQ928");
  expect(r.getByText("Code copied")).toBeTruthy();
  // An action that fails is still said: the sheet has no notice line.
  jest.spyOn(Share, "share").mockRejectedValueOnce(new Error("no share"));
  await act(async () => fireEvent.press(r.getByText("Share")));
  expect(r.getByText(/Could not complete this action/)).toBeTruthy();
  // Staging and development builds keep the log a device test sends back.
  expect(r.getByText("Share Together log")).toBeTruthy();
  // The connection drops: the sheet stays and says so, as Online.
  h.publish({ phase: "reconnecting" });
  expect(r.getByTestId("together-reconnecting")).toBeTruthy();
  h.publish({ phase: "hosting" });
  fireEvent.press(r.getByText("End shared session"));
  expect(r.queryByText("Invite partners")).toBeNull();
  expect(r.UNSAFE_getByType(TogetherLeaveSheet).props).toMatchObject({
    visible: true,
    role: "host",
  });
  expect(h.lobby.cancel).not.toHaveBeenCalled();
});

it("a Nearby host sheet without a code yet copies nothing, and End with no workout behind it ends at once (PER-249)", async () => {
  const h = harness();
  const r = renderWithTheme(
    <TogetherLobbyContainer
      lobby={h.lobby}
      workoutName="Squats"
      accountId="a"
    />,
  );
  mockCopy.mockClear();
  jest.mocked(h.lobby.host).mockImplementation(async () => {
    h.emit({
      phase: "hosting",
      role: "host",
      invitation: "signed",
      members: [{ userId: "a", host: true }] as never,
    });
  });
  fireEvent.press(r.getByText("Start"));
  await act(async () => fireEvent.press(r.getByText("Start the session")));
  await waitFor(() => expect(r.getByText("Invite partners")).toBeTruthy());
  if (r.queryByText("Copy code")) fireEvent.press(r.getByText("Copy code"));
  expect(mockCopy).not.toHaveBeenCalled();
  expect(r.queryByText("Code copied")).toBeNull();
  jest.mocked(h.lobby.cancel).mockClear();
  await act(async () => fireEvent.press(r.getByText("End shared session")));
  expect(h.lobby.cancel).toHaveBeenCalledTimes(1);
  expect(mockSheet.mock.calls.at(-1)![0].visible).toBe(false);
});

it("opening Start and picking Nearby or Online starts no radio; only Start the session does (PER-249)", async () => {
  const h = sharingHarness();
  const r = mountShared(h, { cloud: {} as never });
  fireEvent.press(r.getByText("Start"));
  fireEvent.press(r.getByRole("radio", { name: /^Online/ }));
  fireEvent.press(r.getByRole("radio", { name: /^Nearby/ }));
  expect(h.lobby.host).not.toHaveBeenCalled();
  expect(h.lobby.browse).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(r.getByText("Start the session")));
  expect(h.lobby.host).toHaveBeenCalledTimes(1);
});

it.each([
  ["paid-required", /needs a qualifying paid subscription to train together/],
  ["offline-unprepared", /Connect to the internet once to prepare Together/],
  ["device-revoked", /access for this device was revoked/],
])(
  "%s has its own line on the Start sheet and on a start from a workout's page, where Try again starts once more (PER-249)",
  async (error, line) => {
    const h = sharingHarness();
    jest.mocked(h.lobby.cancel).mockImplementation(async () => {
      h.emit({ phase: "idle", error: undefined });
    });
    jest.mocked(h.lobby.host).mockImplementation(async () => {
      h.emit({ phase: "unavailable", error });
    });
    const r = mountShared(h, {});
    fireEvent.press(r.getByText("Start"));
    await act(async () => fireEvent.press(r.getByText("Start the session")));
    expect(r.getByText(line)).toBeTruthy();
    expect(r.queryByText(/Wi-Fi is off/)).toBeNull();
    r.unmount();
    h.publish({ phase: "idle", error: undefined });
    const detail = mountShared(h, { initialHostAudience: "friends" });
    await waitFor(() =>
      expect(detail.getByTestId("together-sheet-start-failed")).toBeTruthy(),
    );
    expect(detail.getByText(line)).toBeTruthy();
    await act(async () => fireEvent.press(detail.getByText("Try again")));
    expect(h.lobby.host).toHaveBeenCalledTimes(3);
    expect(jest.mocked(h.lobby.host).mock.calls[2][1]).toBe("friends");
    // Giving up returns the strip to Start.
    await act(async () =>
      fireEvent.press(detail.getByText("Cancel · keep my workout")),
    );
    expect(mockSheet.mock.calls.at(-1)![0].visible).toBe(false);
    expect(detail.getByText("Start")).toBeTruthy();
  },
);

it("leaves startup honestly when credential preparation becomes unavailable", () => {
  const h = sharingHarness();
  h.publish({ phase: "preparing" });
  const r = mountShared(h, { initialHostAudience: "invite-only" });
  expect(r.getByTestId("together-sheet-starting")).toBeTruthy();
  h.publish({ phase: "unavailable", error: "expired" });
  expect(r.queryByTestId("together-sheet-starting")).toBeNull();
  expect(mockSheet.mock.calls.at(-1)![0].title).toBe("Train together");
  expect(h.lobby.host).not.toHaveBeenCalled();
});

it("preserves permission interruption during hosting until the workout and plan are published", async () => {
  let lifecycle!: (state: AppStateStatus) => void;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    lifecycle = callback;
    return { remove: jest.fn() };
  });
  const h = sharingHarness();
  let finishHost!: () => void;
  jest.mocked(h.lobby.host).mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finishHost = resolve;
      }),
  );
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  const r = mountShared(h, { initialHostAudience: "invite-only" });
  h.publish({ phase: "preparing" });
  act(() => lifecycle("inactive"));
  act(() => lifecycle("active"));
  h.publish({ phase: "hosting", role: "host", invitation: "signed" });
  await act(async () => finishHost());
  await waitFor(() => expect(h.workout.promote).toHaveBeenCalledTimes(1));
  expect(h.shared.publishPlan).toHaveBeenCalledWith(plan);
  expect(r.getByText("Invite partners")).toBeTruthy();
});

it("Android's permission prompt does not end the host start that opened it (PER-249)", async () => {
  let lifecycle!: (state: AppStateStatus) => void;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    lifecycle = callback;
    return { remove: jest.fn() };
  });
  const h = sharingHarness();
  let finishHost!: () => void;
  jest
    .mocked(h.lobby.host)
    .mockImplementation(
      () => new Promise<void>((resolve) => (finishHost = resolve)),
    );
  jest.mocked(h.workout.getPlan).mockReturnValue(plan);
  const r = mountShared(h, { initialHostAudience: "invite-only" });
  h.publish({ phase: "preparing" });
  const release = holdBackground();
  act(() => lifecycle("background"));
  act(() => lifecycle("active"));
  release();
  h.publish({ phase: "hosting", role: "host", invitation: "signed" });
  await act(async () => finishHost());
  await waitFor(() => expect(h.workout.promote).toHaveBeenCalledTimes(1));
  expect(h.shared.publishPlan).toHaveBeenCalledWith(plan);
  expect(r.getByText("Invite partners")).toBeTruthy();
});

it("applies the stored sharing defaults once to each person who joins a local session (PER-60)", async () => {
  const h = sharingHarness();
  const r = mountShared(h);
  // Mounting rehydrates the store for the account; the defaults under test go in after.
  await act(async () => {});
  act(() =>
    useTogetherSettings.setState({
      userId: "a",
      hydrated: true,
      sharing: { numbers: false, previous: true, logging: true },
    }),
  );
  h.publish({
    phase: "hosting",
    role: "host",
    members: [{ userId: "a", host: true }],
  });
  expect(h.shared.setConsent).not.toHaveBeenCalled();
  h.publish({
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  await act(async () => {});
  expect(h.shared.setConsent).toHaveBeenCalledTimes(1);
  expect(h.shared.setConsent).toHaveBeenCalledWith("other", {
    numbers: false,
    prev: true,
    logging: true,
  });
  // The same member again, or one already granted by hand, is left alone.
  h.publish({
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
    ],
  });
  await act(async () => {});
  expect(h.shared.setConsent).toHaveBeenCalledTimes(1);
  h.setShared({
    grants: [
      {
        ownerId: "a",
        recipientId: "third",
        version: 1,
        consent: { numbers: false, prev: false, logging: false },
      },
    ],
  });
  h.publish({
    members: [
      { userId: "a", host: true },
      { userId: "other", host: false },
      { userId: "third", host: false },
    ],
  });
  await act(async () => {});
  expect(h.shared.setConsent).toHaveBeenCalledTimes(1);
  r.unmount();
  act(() => useTogetherSettings.getState().reset());
});
it("sharing defaults that share nothing grant nothing (PER-60)", async () => {
  const h = sharingHarness();
  const r = mountShared(h);
  await act(async () => {});
  act(() =>
    useTogetherSettings.setState({
      userId: "a",
      hydrated: true,
      sharing: { numbers: false, previous: false, logging: false },
    }),
  );
  h.publish({
    phase: "joined",
    role: "guest",
    members: [
      { userId: "host", host: true },
      { userId: "a", host: false },
    ],
  });
  await act(async () => {});
  expect(h.shared.setConsent).not.toHaveBeenCalled();
  r.unmount();
  act(() => useTogetherSettings.getState().reset());
});

it("a guest landing already joined grants nothing until the settings are read (inspector lead 2)", async () => {
  // A previous test's still-mounted container may have started a real
  // rehydrate for "a"; its completion is ignored once the account is cleared.
  act(() => useTogetherSettings.getState().reset());
  act(() =>
    useTogetherSettings.setState({ rehydrate: jest.fn(async () => {}) }),
  );
  const h = sharingHarness();
  h.publish({
    phase: "joined",
    role: "guest",
    members: [
      { userId: "host", host: true },
      { userId: "a", host: false },
    ],
  });
  mountShared(h);
  await act(async () => {});
  expect(h.shared.setConsent).not.toHaveBeenCalled();
  act(() =>
    useTogetherSettings.setState({
      userId: "a",
      hydrated: true,
      sharing: { numbers: false, previous: true, logging: false },
    }),
  );
  await act(async () => {});
  expect(h.shared.setConsent).toHaveBeenCalledTimes(1);
  expect(h.shared.setConsent).toHaveBeenCalledWith("host", {
    numbers: false,
    prev: true,
    logging: false,
  });
  act(() => useTogetherSettings.getState().reset());
});

it("the solo strip counts completed sets, not the empty planned rows (inspector lead)", () => {
  const set = (isCompleted: boolean) =>
    ({
      id: "s",
      isCompleted,
    }) as unknown as WorkoutSession["exercises"][number]["sets"][number];
  const workout = (sets: boolean[][]) =>
    ({
      exercises: sets.map((rows) => ({ sets: rows.map(set) })),
    }) as unknown as WorkoutSession;
  // Push A, 2 × 3 planned and nothing logged yet.
  expect(
    startRowDetail(
      workout([
        [false, false, false],
        [false, false, false],
      ]),
    ),
  ).toBe("your sets stay yours");
  expect(
    startRowDetail(
      workout([
        [true, false, false],
        [false, false, false],
      ]),
    ),
  ).toBe("keeps your 1 logged set");
  expect(
    startRowDetail(
      workout([
        [true, true, false],
        [true, false, false],
      ]),
    ),
  ).toBe("keeps your 3 logged sets");
  expect(startRowDetail(null)).toBe("your sets stay yours");
});

const doneSet = (id: string) => ({
  id,
  sessionExerciseId: "squat-slot",
  setNumber: 1,
  weightKg: 60,
  reps: 8,
  rpe: null,
  durationSeconds: null,
  distanceMeters: null,
  isCompleted: true,
  completedAt: null,
});
const withSets = (n: number): WorkoutSession => {
  const w = personal();
  return {
    ...w,
    exercises: [
      {
        ...w.exercises[0]!,
        sets: Array.from({ length: n }, (_, i) => doneSet(`d${i}`)),
      },
    ],
  };
};
const leaveRow = (r: ReturnType<typeof renderWithTheme>) =>
  r.UNSAFE_getByType(TogetherWorkoutRow).props;

describe("leaving and ending (canvas row 3)", () => {
  it("a guest's Leave is one sentence and two buttons, then an ordinary solo workout with a toast", async () => {
    forgetRoster();
    const h = sharingHarness();
    h.setShared({ profiles: { host: "Brad", other: "Mia" } });
    const r = mountShared(h, { getWorkout: () => withSets(6) });
    h.publish({
      phase: "joined",
      role: "guest",
      sessionId: "s1",
      members: [
        { userId: "host", host: true },
        { userId: "a", host: false },
        { userId: "other", host: false },
      ],
    });
    h.update("active");
    void act(() => leaveRow(r).onEnd());
    expect(r.getByText("Leave Brad’s session?")).toBeTruthy();
    expect(
      r.getByText(
        "Your workout carries on here with your 6 logged sets. Brad and Mia keep training.",
      ),
    ).toBeTruthy();
    expect(r.queryByTestId("together-leave-unsent")).toBeNull();
    // Stay keeps the session; nothing is sent.
    fireEvent.press(r.getByTestId("together-leave-stay"));
    expect(r.queryByText("Leave Brad’s session?")).toBeNull();
    expect(h.shared.close).not.toHaveBeenCalled();
    void act(() => leaveRow(r).onEnd());
    await act(async () =>
      fireEvent.press(r.getByTestId("together-leave-confirm")),
    );
    expect(h.shared.close).toHaveBeenCalledWith("leave");
    expect(h.lobby.cancel).toHaveBeenCalled();
    // The cancelled lobby has no seats left; the summary reads these instead.
    expect(rosterSeen("s1")).toEqual([
      { userId: "host", displayName: "Brad" },
      { userId: "a", displayName: null },
      { userId: "other", displayName: "Mia" },
    ]);
    expect(
      r.getByText("You left Brad’s session. Your 6 sets are here."),
    ).toBeTruthy();
    // The workout is no longer shared: no strip, no "Sharing ended" row.
    h.update("local-only");
    expect(r.UNSAFE_queryByType(TogetherWorkoutRow)).toBeNull();
    expect(r.queryByText(/My workout ·/)).toBeNull();
    expect(r.getByTestId("together-toast")).toBeTruthy();
  });

  it("the host's End lets everyone carry on solo", async () => {
    const h = sharingHarness();
    const r = mountShared(h, { getWorkout: () => withSets(1) });
    h.publish({
      phase: "hosting",
      role: "host",
      sessionId: "s1",
      members: [
        { userId: "a", host: true },
        { userId: "other", host: false },
      ],
    });
    h.update("active");
    expect(leaveRow(r).endLabel).toBe("End");
    void act(() => leaveRow(r).onEnd());
    expect(r.getByText("End the live session?")).toBeTruthy();
    expect(
      r.getByText(
        "Everyone keeps their own workout and carries on solo. Nobody new can join.",
      ),
    ).toBeTruthy();
    expect(r.getByText("Keep it live")).toBeTruthy();
    await act(async () => fireEvent.press(r.getByText("End session")));
    expect(h.shared.close).toHaveBeenCalledWith("save_own");
    expect(h.lobby.cancel).toHaveBeenCalled();
    expect(
      r.getByText("Live session ended. Your workout carries on."),
    ).toBeTruthy();
  });

  it("a failed leave keeps the workout and says so", async () => {
    const h = sharingHarness();
    jest.mocked(h.shared.close).mockRejectedValueOnce(new Error("offline"));
    const r = mountShared(h, { getWorkout: () => withSets(0) });
    h.publish({
      phase: "joined",
      role: "guest",
      sessionId: "s1",
      members: [
        { userId: "other", host: true },
        { userId: "a", host: false },
      ],
    });
    h.update("active");
    void act(() => leaveRow(r).onEnd());
    expect(
      r.getByText("Your workout carries on here. Mia keeps training."),
    ).toBeTruthy();
    await act(async () =>
      fireEvent.press(r.getByTestId("together-leave-confirm")),
    );
    expect(h.lobby.cancel).not.toHaveBeenCalled();
    expect(
      r.getByText(
        "Could not leave the session. Your workout is safe. Try again.",
      ),
    ).toBeTruthy();
  });

  it("a partner hears once when the host ends the session, but not for an old closure", () => {
    const h = sharingHarness();
    h.setShared({
      profiles: { other: "Brad" },
      closures: [{ userId: "gone", mode: "leave" }],
    });
    const r = mountShared(h);
    h.publish({
      phase: "joined",
      role: "guest",
      sessionId: "s1",
      members: [
        { userId: "other", host: true },
        { userId: "a", host: false },
      ],
    });
    h.update("active");
    expect(r.queryByTestId("together-toast")).toBeNull();
    // Another guest leaving is not the host ending.
    act(() =>
      h.setShared({
        closures: [
          { userId: "gone", mode: "leave" },
          { userId: "c", mode: "leave" },
        ],
      }),
    );
    expect(r.queryByTestId("together-toast")).toBeNull();
    act(() =>
      h.setShared({
        closures: [
          { userId: "gone", mode: "leave" },
          { userId: "c", mode: "leave" },
          { userId: "other", mode: "save_own" },
        ],
      }),
    );
    expect(
      r.getByText("Brad ended the live session. Your workout carries on."),
    ).toBeTruthy();
    h.update("local-only");
    expect(r.UNSAFE_queryByType(TogetherWorkoutRow)).toBeNull();
  });

  it("a guest who leaves or finishes drops off the host's strip, tabs and sheets (TestFlight 31 Oct)", () => {
    // The guest's closure arrives but the signed roster keeps their seat: the
    // host's phone kept showing them in the session.
    const h = sharingHarness();
    h.setShared({ profiles: { other: "Libby", third: "Mia" } });
    const r = mountShared(h, {
      displayName: "Brad",
      getWorkout: () => withSets(2),
      children: (row, partnerView) => (
        <View testID={partnerView ? "partner-screen" : "personal-workout"}>
          {row}
          {partnerView}
        </View>
      ),
    });
    h.publish({
      phase: "hosting",
      role: "host",
      sessionId: "s1",
      members: [
        { userId: "a", host: true },
        { userId: "other", host: false },
        { userId: "third", host: false },
      ],
    });
    h.update("active");
    expect(leaveRow(r).members.map((m: { name: string }) => m.name)).toEqual([
      "Brad",
      "Libby",
      "Mia",
    ]);
    expect(leaveRow(r).status).toBe("In sync · 3 training");
    fireEvent.press(r.getByLabelText("Show Libby’s workout"));
    expect(r.getByTestId("partner-screen")).toBeTruthy();
    // Libby leaves (Leave, or Finish just mine: both publish `leave`).
    act(() => h.setShared({ closures: [{ userId: "other", mode: "leave" }] }));
    expect(leaveRow(r).members.map((m: { name: string }) => m.name)).toEqual([
      "Brad",
      "Mia",
    ]);
    expect(leaveRow(r).status).toBe("In sync · 2 training");
    expect(r.getByTestId("personal-workout")).toBeTruthy();
    expect(r.queryByLabelText("Show Libby’s workout")).toBeNull();
    // The switches only cover who is still here, but Libby keeps her roster
    // seat, so the host can still remove her to free it (inspector lead).
    expect(
      shareProps(r).state!.recipients.map((p: { name: string }) => p.name),
    ).toEqual(["Mia"]);
    expect(shareProps(r).removable?.map((p) => p.name)).toEqual([
      "Libby",
      "Mia",
    ]);
    void act(() => leaveRow(r).onEnd());
    expect(
      r.getByText(
        "Everyone keeps their own workout and carries on solo. Nobody new can join.",
      ),
    ).toBeTruthy();
    // No toast: a guest leaving is not the host ending it.
    expect(r.queryByTestId("together-toast")).toBeNull();
    // Mia goes too: the host is left waiting, still hosting.
    act(() =>
      h.setShared({
        closures: [
          { userId: "other", mode: "leave" },
          { userId: "third", mode: "leave" },
        ],
      }),
    );
    expect(leaveRow(r).members.map((m: { name: string }) => m.name)).toEqual([
      "Brad",
    ]);
    // Both keep their roster seats, so the count is seats, not faces.
    expect(leaveRow(r).status).toBe("Waiting for people · 3 of 4");
  });

  it("never says Waiting for people once every seat is taken (inspector lead)", () => {
    expect(liveStatus(1, undefined, 4)).toEqual({
      status: "In sync · 1 training",
      tone: "live",
    });
    expect(liveStatus(1, undefined, 2).status).toBe(
      "Waiting for people · 2 of 4",
    );
    expect(liveStatus(3, undefined, 4).status).toBe("In sync · 3 training");
  });

  it("another guest leaving drops them on a guest's strip, but the host stays until they end it", () => {
    const h = sharingHarness();
    h.setShared({ profiles: { host: "Brad", other: "Libby" } });
    const r = mountShared(h, { getWorkout: () => withSets(1) });
    h.publish({
      phase: "joined",
      role: "guest",
      sessionId: "s1",
      members: [
        { userId: "host", host: true },
        { userId: "a", host: false },
        { userId: "other", host: false },
      ],
    });
    h.update("active");
    act(() => h.setShared({ closures: [{ userId: "other", mode: "leave" }] }));
    expect(
      leaveRow(r).members.map((m: { userId: string }) => m.userId),
    ).toEqual(["host", "a"]);
    act(() =>
      h.setShared({
        closures: [
          { userId: "other", mode: "leave" },
          { userId: "host", mode: "save_own" },
        ],
      }),
    );
    expect(
      leaveRow(r).members.map((m: { userId: string }) => m.userId),
    ).toEqual(["host", "a"]);
  });

  it("a recovering workout keeps its row so its review stays reachable", () => {
    const h = workoutHarness();
    const r = renderWithTheme(
      <TogetherLobbyContainer
        lobby={h.lobby}
        workoutName="Squats"
        accountId="a"
        localSessionId="local"
        getWorkout={() => personal()}
      />,
    );
    h.update("local-only");
    jest.mocked(h.workout.status).mockReturnValue({
      sessionId: "s",
      executionId: "e",
      localSessionId: "local",
      sharing: "local-only",
      receivedCount: 0,
      pendingCount: 0,
      recovery: "review",
    });
    h.publish({});
    expect(r.getByText(/My workout · Sharing ended/)).toBeTruthy();
  });

  it("warns about sets still on their way to a partner", async () => {
    // The native mock returns no id, which leaves the empty rows without keys.
    let rows = 0;
    const uuid = jest
      .spyOn(Crypto, "randomUUID")
      .mockImplementation(() => `row-${++rows}`);
    const h = sharingHarness();
    h.setShared({
      athletePlans: {
        other: {
          name: "Lower Body B",
          exercises: [
            {
              planExerciseId: "slot",
              exerciseId: "squat",
              order: 0,
              targetSets: 2,
            },
          ],
        },
      },
      athletes: [
        {
          userId: "other",
          revision: 4,
          restEndsAt: null,
          exercises: {
            slot: {
              exerciseId: "squat",
              skipped: false,
              sets: [{ setId: "s1", reps: 8, weightKg: 60, completed: true }],
            },
          },
        },
      ],
      grants: [
        {
          ownerId: "other",
          recipientId: "a",
          version: 1,
          consent: { numbers: true, prev: true, logging: true },
        },
      ],
    });
    // The set never lands.
    jest
      .mocked(h.shared.requestDelegatedSet)
      .mockImplementation(() => new Promise<void>(() => {}));
    const r = mountShared(h, {
      exerciseNames: { squat: "Squat" },
      children: (row, partnerView) => (
        <>
          {row}
          {partnerView}
        </>
      ),
    });
    h.publish({
      phase: "joined",
      role: "guest",
      sessionId: "s1",
      members: [
        { userId: "a", host: false },
        { userId: "other", host: true },
      ],
    });
    h.update("active");
    fireEvent.press(r.getByLabelText("Show Mia’s workout"));
    const reps = r.getAllByTestId("set-logger-reps");
    fireEvent.changeText(reps[0]!, "9");
    fireEvent(reps[0]!, "blur");
    await waitFor(() =>
      expect(h.shared.requestDelegatedSet).toHaveBeenCalled(),
    );
    void act(() => leaveRow(r).onEnd());
    expect(
      r.getByText(
        "1 set hasn’t reached Mia yet. If you leave now, it won’t be sent.",
      ),
    ).toBeTruthy();
    uuid.mockRestore();
  });
});

/** Host nodes in paint order (depth-first, as React Native draws siblings). */
function paintOrder(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === "string") {
    out.push(node);
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((n) => paintOrder(n, out));
    return out;
  }
  const n = node as { props?: { testID?: string }; children?: unknown[] };
  if (n.props?.testID) out.push(`#${n.props.testID}`);
  (n.children ?? []).forEach((c) => paintOrder(c, out));
  return out;
}

it("draws the Train together start sheet after the workout, so it is never painted under the set rows", () => {
  // Staging, 13 Dec: the sheet sat before the session screen in the tree and
  // gorhom's non-modal sheet was drawn underneath the rows and Finish button.
  const h = harness();
  const r = renderWithTheme(
    <TogetherLobbyContainer lobby={h.lobby} workoutName="Leg Day" accountId="a">
      {(row) => (
        <View testID="active-session-screen">
          {row}
          <View testID="set-rows" />
        </View>
      )}
    </TogetherLobbyContainer>,
  );
  fireEvent.press(r.getByText("Start"));
  const order = paintOrder(r.toJSON());
  const screen = order.indexOf("#active-session-screen");
  const rows = order.indexOf("#set-rows");
  const sheet = order.indexOf("Start the session");
  expect(screen).toBeGreaterThanOrEqual(0);
  expect(sheet).toBeGreaterThan(rows);
});

describe("Nearby off: Start is one tap to an Online session (Brad, 13 Dec)", () => {
  beforeEach(() => {
    mockNearby.enabled = false;
  });
  it("Start on the strip hosts Online for training partners at once: no sheet, no choices, no Nearby radio", async () => {
    const h = sharingHarness(),
      cloud = {} as TogetherCloudPort;
    const r = mountShared(h, { cloud });
    expect(r.getByText("Train together")).toBeTruthy();
    fireEvent.press(r.getByText("Start"));
    expect(r.queryByText("Start the session")).toBeNull();
    expect(r.queryByText("How you connect")).toBeNull();
    expect(r.queryByText("Who can join")).toBeNull();
    expect(r.queryByText(/Nearby/)).toBeNull();
    await waitFor(() =>
      expect(mockCloud).toHaveBeenCalledWith(
        expect.objectContaining({ cloud, initialHost: "friends" }),
      ),
    );
    expect(h.lobby.cancel).toHaveBeenCalledTimes(1);
    // The native radios never start, so no local network or Bluetooth prompt.
    expect(h.lobby.host).not.toHaveBeenCalled();
    expect(h.lobby.browse).not.toHaveBeenCalled();
  });
  it("shows no Start without Online (no cloud or no workout)", () => {
    const h = sharingHarness();
    const r = mountShared(h);
    expect(r.queryByText("Start")).toBeNull();
    const plain = harness();
    const s = renderWithTheme(
      <TogetherLobbyContainer
        lobby={plain.lobby}
        cloud={{} as TogetherCloudPort}
        workoutName="Squats"
        accountId="a"
      />,
    );
    expect(s.queryByText("Start")).toBeNull();
  });
  it("a Start that cannot begin keeps the workout and says so", async () => {
    const h = sharingHarness();
    jest.mocked(h.lobby.cancel).mockRejectedValueOnce(new Error("busy"));
    const r = mountShared(h, { cloud: {} as TogetherCloudPort });
    fireEvent.press(r.getByText("Start"));
    await waitFor(() =>
      expect(r.getByText(onlineStartFailedCopy())).toBeTruthy(),
    );
    expect(mockCloud).not.toHaveBeenCalled();
    expect(r.getByText("Start")).toBeTruthy();
  });
  it("a Start overtaken by an account change does nothing", async () => {
    const h = sharingHarness(),
      cloud = {} as TogetherCloudPort;
    let finish!: () => void;
    jest.mocked(h.lobby.cancel).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const r = mountShared(h, { cloud });
    fireEvent.press(r.getByText("Start"));
    r.rerender(
      <TogetherLobbyContainer
        lobby={h.lobby}
        cloud={cloud}
        accountId="b"
        workoutName="Other"
        getWorkout={() => ({ ...personal(), userId: "b" })}
      />,
    );
    await act(async () => finish());
    expect(mockCloud).not.toHaveBeenCalled();
  });
  it("a detail-page host intent for Nearby or Open nearby starts Online for training partners", async () => {
    const h = sharingHarness(),
      cloud = {} as TogetherCloudPort;
    const consume = jest.fn();
    mountShared(h, {
      cloud,
      initialHostAudience: "open",
      initialHostConnection: "local",
      onConsumeHostIntent: consume,
    });
    await waitFor(() =>
      expect(mockCloud).toHaveBeenCalledWith(
        expect.objectContaining({ cloud, initialHost: "friends" }),
      ),
    );
    expect(consume).toHaveBeenCalledTimes(1);
    expect(h.lobby.host).not.toHaveBeenCalled();
  });
  it("a Private detail intent stays Private online", async () => {
    const h = sharingHarness(),
      cloud = {} as TogetherCloudPort;
    mountShared(h, {
      cloud,
      initialHostAudience: "invite-only",
      onConsumeHostIntent: jest.fn(),
    });
    await waitFor(() =>
      expect(mockCloud).toHaveBeenCalledWith(
        expect.objectContaining({ cloud, initialHost: "private" }),
      ),
    );
    expect(h.lobby.host).not.toHaveBeenCalled();
  });
});

it("your own Nearby seat is your initials or photo, or a person icon with no name, on the strip and the sheet (PER-256)", async () => {
  const h = sharingHarness();
  const members = [
    { userId: "a", host: true },
    { userId: "other", host: false },
  ];
  const live = (props: Parameters<typeof mountShared>[1]) => {
    const r = mountShared(h, props);
    h.publish({
      phase: "hosting",
      role: "host",
      invitation: "signed",
      members,
    });
    h.update("active");
    return r;
  };
  const strip = (r: ReturnType<typeof live>) =>
    within(r.getByTestId("together-workout-row"));
  const nameless = live({});
  expect(strip(nameless).getByTestId("together-avatar-icon")).toBeTruthy();
  // The one M is Mia, the partner.
  expect(strip(nameless).getAllByText("M")).toHaveLength(1);
  nameless.unmount();
  const r = live({
    displayName: "Brad Evans",
    avatarUrl: "https://x.test/b.jpg",
  });
  fireEvent(strip(r).getByTestId("image"), "error");
  expect(strip(r).getByText("BE")).toBeTruthy();
  await act(async () => fireEvent.press(r.getByText("Invite")));
  expect(r.getByText("You")).toBeTruthy();
  expect(r.getByTestId("image").props.source).toEqual({
    uri: "https://x.test/b.jpg",
  });
});
