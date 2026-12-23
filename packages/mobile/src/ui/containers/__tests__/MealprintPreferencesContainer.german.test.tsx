import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { MealprintPreferencesContainer } from "../MealprintPreferencesContainer";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";

jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: jest.fn(), push: jest.fn() },
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));

const mockFetch = jest.fn();
mockFetch.mockResolvedValue({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
});
(globalThis as Record<string, unknown>).fetch = mockFetch;

const SESSION: AuthSession = {
  accessToken: "t",
  refreshToken: "r",
  userId: "user-1",
  email: "u@example.com",
  expiresAt: Date.now() + 60_000,
};

function mount(mode: "wizard" | "editor") {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const adapters: Adapters = {
    api,
    auth: {
      getSession: jest.fn(async () => ok(SESSION)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(SESSION);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    } as unknown as Adapters["auth"],
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
  return renderWithTheme(
    <AdapterProvider adapters={adapters}>
      <MealprintPreferencesContainer mode={mode} />
    </AdapterProvider>,
  );
}

describe("Mealprint preferences in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("pressing German chips still saves the English keys", async () => {
    setCurrentLanguage("de");
    const r = mount("editor");
    await settle();

    fireEvent.press(await r.findByText("Schalenfrüchte (Nüsse)"));
    fireEvent.press(r.getByText("Glutenfrei"));
    expect(
      r.getByLabelText("Schalenfrüchte (Nüsse), wird gemieden"),
    ).toBeTruthy();
    expect(r.getByLabelText("Fisch, wird nicht gemieden")).toBeTruthy();
    fireEvent.press(r.getByTestId("mealprint-preferences-save"));

    await waitFor(() => {
      const put = mockFetch.mock.calls.find(
        ([url, init]) =>
          String(url).endsWith("/nutrition/preferences") &&
          init?.method === "PUT",
      );
      expect(JSON.parse(put![1].body)).toMatchObject({
        avoidAllergens: ["nuts"],
        dietaryPatterns: ["gluten_free"],
        locale: "en-GB",
      });
    });
    await settle();
  });

  it("changes an open wizard, and still offers to skip", async () => {
    const r = mount("wizard");
    await settle();
    expect(await r.findByText("Skip for now")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(r.getByText("Vorerst überspringen")).toBeTruthy();
    expect(r.getByText("Allergene, die du meidest")).toBeTruthy();
    expect(r.getByText("Erdnüsse")).toBeTruthy();
    expect(r.getByText(/keine medizinische Beratung/)).toBeTruthy();
  });
});
