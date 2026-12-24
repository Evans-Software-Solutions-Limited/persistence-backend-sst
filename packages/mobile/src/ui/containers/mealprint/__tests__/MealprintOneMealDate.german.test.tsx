import { act } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { Adapters } from "@/shared/types";
import { ok } from "@/shared/errors";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { MealprintHomeProps } from "@/ui/presenters/mealprint/MealprintHomePresenter";
import { MealprintOneMealContainer } from "../MealprintOneMealContainer";
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";

const mockProbe: { home: MealprintHomeProps | null } = { home: null };
jest.mock("@/ui/presenters/mealprint/MealprintHomePresenter", () => ({
  MealprintHomePresenter: (p: MealprintHomeProps) => {
    mockProbe.home = p;
    return null;
  },
}));
jest.mock("expo-router", () => ({
  __esModule: true,
  router: { back: jest.fn(), push: jest.fn() },
}));
jest.mock("@/ui/hooks/useMealprintGate", () => ({
  useMealprintGate: () => ({ allowed: true, isResolved: true }),
}));
jest.mock("@/ui/hooks/useOnlineStatus", () => ({
  useOnlineStatus: () => true,
}));

describe("Mealprint One meal on another day", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("dates the label in the language on screen", async () => {
    useFuelSheets.getState().setDate("2026-11-23");
    const storage = new InMemoryStorageAdapter();
    void storage.initialize();
    const adapters = {
      api: new InMemoryApiAdapter(),
      auth: {
        getSession: jest.fn(async () => ok(null)),
        onAuthStateChange: jest.fn(() => () => {}),
        getAccessToken: jest.fn(async () => "t"),
      },
      storage,
      health: {},
      notifications: {},
      netInfo: {},
    } as unknown as Adapters;
    renderWithTheme(
      <AdapterProvider adapters={adapters}>
        <MealprintOneMealContainer
          onTab={jest.fn()}
          onClose={jest.fn()}
          slot={null}
          userMealId={null}
        />
      </AdapterProvider>,
    );
    await settle();
    expect(mockProbe.home!.meal!.leftLabel).toBe("Left on Mon 23 Nov");
    act(() => setCurrentLanguage("de"));
    expect(mockProbe.home!.meal!.leftLabel).toBe("Übrig am Mo., 23. Nov.");
  });
});
