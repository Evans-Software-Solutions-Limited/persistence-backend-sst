import { act, render, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { FuelPresenterProps } from "@/ui/presenters/FuelPresenter";
import { FuelContainer } from "../FuelContainer";
import { settle } from "../../../../__tests__/settle";

const mockPush = jest.fn();
const mockProbe: { last: FuelPresenterProps | null } = { last: null };
// Holder so a test can re-fire the focus callback (simulate returning to Fuel).
const mockFuelFocus: { cb: (() => void | (() => void)) | null } = { cb: null };

jest.mock("expo-router", () => {
  const React = jest.requireActual("react") as typeof import("react");
  return {
    useRouter: () => ({ push: mockPush }),
    useNavigation: () => ({ addListener: () => () => {} }),
    // Capture + run once on mount (= first focus, which useRefreshOnFocus
    // skips); a test re-fires via mockFuelFocus.cb() to exercise re-entry.
    useFocusEffect: (cb: () => void | (() => void)) => {
      mockFuelFocus.cb = cb;
      React.useEffect(cb, [cb]);
    },
  };
});
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/FuelPresenter", () => ({
  FuelPresenter: (props: FuelPresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));
// The AI gate pulls react-query (useMySubscription) which needs a provider;
// the gate's own logic is unit-tested elsewhere — stub it locked for M9.
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => ({
    allowed: false,
    reason: "tier",
    gateProps: { onUpgrade: jest.fn() },
  }),
}));
// `useMealprintGate` pulls react-query; the Log's quick actions read it.
const mockMealprintGate = {
  allowed: true,
  isResolved: true,
};
jest.mock("@/ui/hooks/useMealprintGate", () => ({
  useMealprintGate: () => mockMealprintGate,
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const SESSION: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "user-de",
  email: "alex@example.com",
  expiresAt: Date.now() + 60_000,
};

afterEach(() => act(() => setCurrentLanguage("en")));

it("renames an open day's meals and week when the language changes (PER-246)", async () => {
  const auth = {
    getSession: jest.fn(async () => ok(SESSION)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(SESSION);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  const adapters: Adapters = {
    api: new InMemoryApiAdapter(),
    auth,
    storage: new InMemoryStorageAdapter(),
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {
      isConnected: async () => true,
      subscribe: () => () => {},
    } as unknown as Adapters["netInfo"],
  };
  render(
    <AdapterProvider adapters={adapters}>
      <FuelContainer />
    </AdapterProvider>,
  );
  await waitFor(() => expect(mockProbe.last).not.toBeNull());
  await settle();
  const labels = () => mockProbe.last!.slots.map((s) => s.label);
  expect(labels()).toContain("Breakfast");
  const english = mockProbe.last!.week.map((d) => d.dayName);

  act(() => setCurrentLanguage("de"));

  expect(labels()).toContain("Frühstück");
  expect(english).toContain("Mon");
  expect(mockProbe.last!.week.map((d) => d.dayName)).toContain("Mo");
  expect(mockProbe.last!.dateLabel).toMatch(/^\S+, \d+\. /);
});
