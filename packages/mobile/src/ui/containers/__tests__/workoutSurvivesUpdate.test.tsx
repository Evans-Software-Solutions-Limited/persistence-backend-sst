/**
 * PER-164: a required update may be shown over a workout in progress on a fresh
 * open, because the workout is kept on the phone. This runs the real SQLite
 * adapter on a real SQLite engine whose file outlives the app, as an App Store
 * update leaves it: log a set, open to the update screen, install the new
 * version, open it, and find the workout.
 *
 * 1.4.0 declares the three workout tables exactly as 1.3.0 did.
 */
import React, { type ReactNode } from "react";
import { Alert, Platform, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { SQLiteStorageAdapter } from "@/adapters/storage";
import { fetchPolicy } from "@/adapters/appUpdate/loadPolicy";
import {
  logSetCommand,
  startSessionCommand,
} from "@/application/commands/session";
import type { OnePhoneLive } from "@/domain/services/onePhoneSession";
import type { Adapters } from "@/shared/types";
import { useActiveWorkout } from "@/state/active-workout";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useActiveWorkoutRehydration } from "@/ui/hooks/useActiveWorkoutRehydration";
import { useActiveSession } from "@/ui/hooks/useActiveSession";
import { makeWorkout, USER } from "../quickActions/__tests__/quickActionsKit";
import { AppUpdateGate } from "../AppUpdateGate";

// The phone's database file: one engine, however often the app is opened.
jest.mock("expo-sqlite", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require("node:sqlite");
  const files = new Map<string, unknown>();
  return {
    openDatabaseSync: (name: string) => {
      const known = files.get(name);
      if (known) return known;
      const raw = new DatabaseSync(":memory:");
      let depth = 0;
      const db = {
        execSync: (sql: string) => raw.exec(sql),
        getFirstSync: (sql: string, params: unknown[] = []) =>
          raw.prepare(sql).get(...params) ?? null,
        getAllSync: (sql: string, params: unknown[] = []) =>
          raw.prepare(sql).all(...params),
        runSync: (sql: string, params: unknown[] = []) =>
          raw.prepare(sql).run(...params),
        withTransactionSync: (fn: () => void) => {
          const savepoint = `sp_${depth++}`;
          raw.exec(`SAVEPOINT ${savepoint}`);
          fn();
          raw.exec(`RELEASE ${savepoint}`);
          depth--;
        },
      };
      files.set(name, db);
      return db;
    },
    addDatabaseChangeListener: () => ({ remove: () => {} }),
  };
});
const mockNative: Record<string, unknown> = {
  TogetherLan: {},
  TogetherNearby: {},
};
jest.mock("expo", () => ({
  requireOptionalNativeModule: (key: string) => mockNative[key] ?? null,
}));
// The rehydration hook can open the workout; the router is native.
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/lib/sentry", () => ({ isSentryEnabled: () => false }));
jest.mock("@/adapters/api", () => ({ getApiBaseUrl: () => "https://api" }));
jest.mock("@/adapters/appUpdate/loadPolicy", () => ({
  fetchPolicy: jest.fn(),
}));
jest.mock("@/application/language", () => ({
  restoreLanguage: jest.fn(async () => {}),
}));
jest.mock("@/ui/hooks/useLoadoutGate", () => ({
  useLoadoutGate: () => ({ allowed: true, isResolved: true }),
}));

const BACKEND = "https://backend";
const originalOS = Platform.OS;
const originalDev = __DEV__;

function Workout() {
  useActiveWorkoutRehydration();
  const { session } = useActiveSession();
  const minimised = useActiveWorkout((s) => s.active);
  const set = session?.exercises[0]?.sets.at(-1);
  if (!session || !minimised) return <Text>No workout</Text>;
  return (
    <Text>
      {`${minimised.name}: ${set?.weightKg} kg x ${set?.reps} for ${session.withClient?.name ?? "me"}`}
    </Text>
  );
}

/** The app below the gate, opening the database as `AppProviders` does. */
function App() {
  const [adapters, setAdapters] = React.useState<Adapters | null>(null);
  React.useEffect(() => {
    const auth = new InMemoryAuthAdapter();
    auth.currentSession = {
      accessToken: "tok",
      refreshToken: "rtok",
      userId: USER,
      email: "x@y.com",
      expiresAt: Date.now() + 3_600_000,
    };
    const storage = new SQLiteStorageAdapter();
    void storage
      .initialize(BACKEND)
      .then(() => setAdapters({ auth, storage } as unknown as Adapters));
  }, []);
  return adapters ? (
    <AdapterProvider adapters={adapters}>
      <Workout />
    </AdapterProvider>
  ) : null;
}

/** A fresh open of `version`: nothing is left in memory from the last one. */
async function openApp(version: string, below: ReactNode = <App />) {
  useActiveWorkout.setState({ active: null, expanded: false });
  useOnePhoneSessionStore.getState().reset();
  mockNative.ExpoApplication = {
    nativeApplicationVersion: version,
    applicationId: "com.bradleyevans96.persistence",
  };
  const r = renderWithTheme(<AppUpdateGate>{below}</AppUpdateGate>);
  await act(async () => {});
  return r;
}

beforeEach(() => {
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  Object.assign(global, { __DEV__: false });
  Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  const disk = new Map<string, string>();
  jest
    .mocked(AsyncStorage.getItem)
    .mockImplementation(async (key) => disk.get(key) ?? null);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
    disk.set(key, value);
  });
  jest.mocked(AsyncStorage.removeItem).mockImplementation(async (key) => {
    disk.delete(key);
  });
  jest.mocked(fetchPolicy).mockResolvedValue({
    iosMinimumVersion: "1.4.0",
    androidMinimumVersion: "1.1.3",
  });
});
afterEach(() => {
  Object.assign(global, { __DEV__: originalDev });
  Object.defineProperty(Platform, "OS", {
    value: originalOS,
    configurable: true,
  });
});

it.each([
  ["their own", null, "me"],
  ["a client's", { id: "c-1", name: "Sam Patel", initials: "SP" }, "Sam Patel"],
])(
  "brings back %s workout, with its sets, after a required update",
  async (_whose, withClient, who) => {
    let id = 0;
    const generateId = () => `id-${++id}`;
    const before = new SQLiteStorageAdapter();
    await before.initialize(BACKEND);
    before.clearActiveSession(USER);
    const started = startSessionCommand(
      { storage: before, userId: USER, generateId },
      {
        workout: makeWorkout("w-1", {
          name: "Push A",
          exercises: [
            {
              id: "we-1",
              exerciseId: "bench",
              sortOrder: 0,
              supersetGroup: null,
              targetSets: 0,
              targetRepsMin: 8,
              targetRepsMax: 10,
              targetDurationSeconds: null,
              restSeconds: null,
              notes: null,
              exercise: null,
            },
          ],
        }),
        withClient,
      },
    );
    if (!started.ok) throw new Error("not started");
    const logged = logSetCommand(
      { storage: before, userId: USER, generateId },
      {
        sessionExerciseId: started.value.exercises[0]!.id,
        weightKg: 82.5,
        reps: 6,
      },
    );
    expect(logged.ok).toBe(true);

    const old = await openApp("1.3.0");
    expect(old.getByTestId("app-update-required")).toBeTruthy();
    old.unmount();

    const updated = await openApp("1.4.0");
    await waitFor(() =>
      expect(updated.getByText(`Push A: 82.5 kg x 6 for ${who}`)).toBeTruthy(),
    );
    updated.unmount();
  },
);

it("brings back the partners' sets of a one-phone workout", async () => {
  const live = {
    localSessionId: "s-1",
    partners: [{ userId: "p-1", displayName: "Sam Patel" }],
    exercises: [{ id: "bench" }],
  } as unknown as OnePhoneLive;
  await useOnePhoneSessionStore.getState().begin(USER, live);

  const old = await openApp("1.3.0", <Text>App</Text>);
  expect(old.getByTestId("app-update-required")).toBeTruthy();
  old.unmount();

  const updated = await openApp("1.4.0", <Text>App</Text>);
  expect(updated.getByText("App")).toBeTruthy();
  expect(useOnePhoneSessionStore.getState().live).toBeNull();
  await useOnePhoneSessionStore.getState().load(USER);
  expect(useOnePhoneSessionStore.getState().live).toEqual(live);
});
