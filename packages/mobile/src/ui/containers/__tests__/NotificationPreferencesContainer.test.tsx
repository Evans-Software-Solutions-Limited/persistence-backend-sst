import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState, Linking, Pressable, Text, View } from "react-native";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { NotificationPreferencesPresenter } from "@/ui/presenters/NotificationPreferencesPresenter";
import { NotificationPreferencesContainer } from "../NotificationPreferencesContainer";
import { useUserMode } from "@/state/user-mode";
import { settle } from "../../../../__tests__/test-utils";

jest.mock("@/ui/presenters/NotificationPreferencesPresenter");
const MockPresenter = jest.mocked(NotificationPreferencesPresenter);

MockPresenter.mockImplementation((props) => (
  <View>
    <Text testID="granted">{String(props.permissionGranted)}</Text>
    <Text testID="prefs">{JSON.stringify(props.preferences)}</Text>
    <Text testID="types">
      {JSON.stringify((props.categories ?? []).flatMap((c) => c.types))}
    </Text>
    <Pressable
      testID="toggle"
      onPress={() => props.onToggle("goal_milestone", false)}
    />
    <Pressable testID="open-settings" onPress={() => props.onOpenSettings()} />
    <Pressable testID="back" onPress={() => props.onBack()} />
  </View>
));

let mockCoaches: unknown[] = [];
jest.mock("@/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: () => ({ coaches: mockCoaches }),
}));

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
}));

type PermissionStatus = "granted" | "denied" | "not_determined";

function makeNotificationsStub(permission: PermissionStatus) {
  return { getPermissionStatus: jest.fn(async () => permission) };
}

function makeAdapters(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
  notifications: ReturnType<typeof makeNotificationsStub>,
): Adapters {
  return {
    api,
    storage,
    auth: {} as Adapters["auth"],
    health: {} as Adapters["health"],
    notifications: notifications as unknown as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  } as Adapters;
}

function renderContainer(
  api: InMemoryApiAdapter,
  storage: InMemoryStorageAdapter,
  permission: PermissionStatus = "granted",
) {
  const notifications = makeNotificationsStub(permission);
  const adapters = makeAdapters(api, storage, notifications);
  const utils = render(<NotificationPreferencesContainer />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
    ),
  });
  return { ...utils, notifications };
}

beforeEach(() => {
  mockCoaches = [];
  useUserMode.setState({ isTrainerEligible: false });
  mockBack.mockClear();
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
});

describe("NotificationPreferencesContainer", () => {
  const shownTypes = (v: ReturnType<typeof render>) =>
    JSON.parse(String(v.getByTestId("types").props.children)) as string[];

  it("an athlete with no coach sees no coaching toggles", async () => {
    const v = renderContainer(
      new InMemoryApiAdapter(),
      new InMemoryStorageAdapter(),
    );
    await act(async () => {});
    const types = shownTypes(v);
    expect(types).toContain("goal_milestone");
    expect(types).not.toContain("trainer_client_limit_reached");
    expect(types).not.toContain("coach_brief");
    expect(types).not.toContain("pt_request");
  });

  it("an athlete with a coach sees the coached toggles, not the coach-only ones", async () => {
    mockCoaches = [{ relationshipId: "r1" }];
    const v = renderContainer(
      new InMemoryApiAdapter(),
      new InMemoryStorageAdapter(),
    );
    await act(async () => {});
    const types = shownTypes(v);
    expect(types).toEqual(
      expect.arrayContaining(["coach_brief", "pt_request"]),
    );
    expect(types).not.toContain("trainer_client_limit_reached");
  });

  it("a coach sees the coach-only toggles", async () => {
    useUserMode.setState({ isTrainerEligible: true });
    const v = renderContainer(
      new InMemoryApiAdapter(),
      new InMemoryStorageAdapter(),
    );
    await act(async () => {});
    const types = shownTypes(v);
    expect(types).toEqual(
      expect.arrayContaining(["trainer_client_limit_reached", "pt_accepted"]),
    );
    expect(types).not.toContain("coach_brief");
  });

  it("does NOT write defaults on first open — no destructive POST (Inspector)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // Brand-new user: the server has no prefs row yet (empty map).
    api.notificationPreferences = {};

    const { getByTestId } = renderContainer(api, storage);
    await waitFor(() =>
      expect(JSON.parse(getByTestId("prefs").props.children)).toEqual({}),
    );
    // Nothing enqueued — the old all-true DEFAULT_OPT_IN write is gone;
    // an empty map already reads as "all on" via isTypeEnabled.
    expect(storage.getPendingMutations()).toHaveLength(0);
  });

  it("hydrates existing server prefs on reinstall instead of clobbering them (Inspector)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    // Reinstall / data-wipe: local cache empty, but the user previously
    // DISABLED a category on the server. The container must not re-enable it.
    api.notificationPreferences = { goal_milestone: false };

    const { getByTestId } = renderContainer(api, storage);
    await waitFor(() =>
      expect(JSON.parse(getByTestId("prefs").props.children)).toEqual({
        goal_milestone: false,
      }),
    );
    // No destructive all-true POST that would flip goal_milestone back on.
    expect(storage.getPendingMutations()).toHaveLength(0);
  });

  it("refreshes from the server (no default write) when a cache already exists", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheNotificationPreferences({ workout_assigned: true });
    api.notificationPreferences = { workout_assigned: false };

    const { getByTestId } = renderContainer(api, storage);

    await waitFor(() =>
      expect(JSON.parse(getByTestId("prefs").props.children)).toEqual({
        workout_assigned: false,
      }),
    );
    // no first-open default write enqueued
    expect(storage.getPendingMutations()).toHaveLength(0);
  });

  it("toggles optimistically and enqueues the partial POST", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheNotificationPreferences({ goal_milestone: true });

    const { getByTestId } = renderContainer(api, storage);
    fireEvent.press(getByTestId("toggle"));

    await waitFor(() =>
      expect(
        JSON.parse(getByTestId("prefs").props.children).goal_milestone,
      ).toBe(false),
    );
    const partial = storage
      .getPendingMutations()
      .map((m) => JSON.parse(m.payload));
    expect(partial).toContainEqual({ goal_milestone: false });
  });

  it("surfaces permission-off to the presenter", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { getByTestId } = renderContainer(api, storage, "denied");
    await waitFor(() =>
      expect(getByTestId("granted").props.children).toBe("false"),
    );
  });

  it("re-reads permission on app foreground (banner clears after granting in Settings)", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const addSpy = jest.spyOn(AppState, "addEventListener").mockClear();

    const { getByTestId, notifications } = renderContainer(
      api,
      storage,
      "denied",
    );
    // Flush all mount async (prefs refresh + initial permission read).
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(getByTestId("granted").props.children).toBe("false");

    // User flips notifications ON in OS Settings and returns to the app.
    notifications.getPermissionStatus.mockImplementation(async () => "granted");
    // This container's listener is the most-recent "change" registration.
    const changeCalls = addSpy.mock.calls.filter((c) => c[0] === "change");
    const change = changeCalls[changeCalls.length - 1]?.[1] as (
      s: string,
    ) => void;
    expect(change).toBeDefined();
    await act(async () => {
      change("active");
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(getByTestId("granted").props.children).toBe("true");
    addSpy.mockRestore();
  });

  it("opens device settings from the banner handler", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { getByTestId } = renderContainer(api, storage, "denied");
    fireEvent.press(getByTestId("open-settings"));
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    await settle();
  });

  it("keeps the cached prefs when a refresh fails", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheNotificationPreferences({ workout_assigned: true });
    api.shouldFail = true;

    const { getByTestId } = renderContainer(api, storage);
    await waitFor(() =>
      expect(getByTestId("granted").props.children).toBe("true"),
    );
    expect(JSON.parse(getByTestId("prefs").props.children)).toEqual({
      workout_assigned: true,
    });
  });

  it("cancels pending async work on unmount", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    storage.cacheNotificationPreferences({ workout_assigned: true });

    const { unmount } = renderContainer(api, storage);
    unmount();
    // let the in-flight refresh + permission reads resolve post-unmount;
    // the `cancelled` guard short-circuits their setState
    await new Promise((r) => setTimeout(r, 0));
  });

  it("navigates back", async () => {
    const api = new InMemoryApiAdapter();
    const storage = new InMemoryStorageAdapter();
    const { getByTestId } = renderContainer(api, storage);
    fireEvent.press(getByTestId("back"));
    expect(mockBack).toHaveBeenCalledTimes(1);
    await settle();
  });
});
