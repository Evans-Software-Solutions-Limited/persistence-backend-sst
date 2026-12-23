import { act, render, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { FuelTargetsPresenterProps } from "@/ui/presenters/FuelTargetsPresenter";
import { FuelTargetsContainer } from "../FuelTargetsContainer";

const mockProbe: { last: FuelTargetsPresenterProps | null } = { last: null };
jest.mock("@/ui/presenters/FuelTargetsPresenter", () => ({
  FuelTargetsPresenter: (props: FuelTargetsPresenterProps) => {
    mockProbe.last = props;
    return null;
  },
}));
jest.mock("@/ui/hooks/useMealprintGate", () => ({
  useMealprintGate: () => ({ allowed: false }),
}));
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, push: jest.fn() }),
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-de";
const KEY = `persistence.fuel.calculator.v1:${USER}`;
const SESSION: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: USER,
  email: "alex@example.com",
  expiresAt: Date.now() + 60_000,
};

function mount() {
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
    netInfo: {} as Adapters["netInfo"],
  };
  return render(
    <AdapterProvider adapters={adapters}>
      <FuelTargetsContainer />
    </AdapterProvider>,
  );
}

const store = new Map<string, string>();
jest
  .mocked(AsyncStorage.getItem)
  .mockImplementation(async (key) => store.get(key) ?? null);
jest.mocked(AsyncStorage.setItem).mockImplementation(async (key, value) => {
  store.set(key, value);
});

const record = (manualKcalText: string) =>
  JSON.stringify({
    activityId: "moderate",
    goal: 0,
    calorieMode: "manual",
    manualKcalText,
    macroMode: "balanced",
    customSplit: { proteinPct: 30, carbsPct: 40, fatPct: 30 },
  });

async function reopened() {
  mount();
  await waitFor(() => expect(mockProbe.last?.calorieMode).toBe("manual"));
  return mockProbe.last!;
}

async function typeAndSave(text: string) {
  const view = mount();
  await waitFor(() => expect(mockProbe.last).not.toBeNull());
  act(() => mockProbe.last?.onCalorieModeChange("manual"));
  act(() => mockProbe.last?.onManualKcalTextChange(text));
  await act(async () => {
    await mockProbe.last?.onSave();
  });
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  view.unmount();
  mockProbe.last = null;
}

beforeEach(() => {
  mockProbe.last = null;
  mockBack.mockClear();
  store.clear();
});
afterEach(() => act(() => setCurrentLanguage("en")));

describe("FuelTargetsContainer manual calories across languages (PER-246)", () => {
  it('keeps "2,000" typed in English as 2000 when reopened in German', async () => {
    await typeAndSave("2,000");
    expect(await AsyncStorage.getItem(KEY)).toContain('"2,000"');

    setCurrentLanguage("de");
    const props = await reopened();
    expect(props.manualKcalText).toBe("2000");
    expect(props.kcal).toBe(2000);
  });

  it('reads an old saved "2,000" as 2000 in German', async () => {
    await AsyncStorage.setItem(KEY, record("2,000"));
    setCurrentLanguage("de");
    const props = await reopened();
    expect(props.manualKcalText).toBe("2000");
    expect(props.kcal).toBe(2000);
  });

  it('keeps "2.000" typed in German as 2000 in English', async () => {
    setCurrentLanguage("de");
    await typeAndSave("2.000");
    act(() => setCurrentLanguage("en"));
    const props = await reopened();
    expect(props.manualKcalText).toBe("2000");
    expect(props.kcal).toBe(2000);
  });

  it("rewrites the open field when the language changes, both ways", async () => {
    mount();
    await waitFor(() => expect(mockProbe.last).not.toBeNull());
    act(() => mockProbe.last?.onCalorieModeChange("manual"));
    act(() => mockProbe.last?.onManualKcalTextChange("1,800"));

    act(() => setCurrentLanguage("de"));
    expect(mockProbe.last?.manualKcalText).toBe("1800");
    expect(mockProbe.last?.kcal).toBe(1800);

    act(() => mockProbe.last?.onManualKcalTextChange("2.100"));
    act(() => setCurrentLanguage("en"));
    expect(mockProbe.last?.manualKcalText).toBe("2100");
    expect(mockProbe.last?.kcal).toBe(2100);
  });
});
