import { setCurrentLanguage } from "@persistence/i18n";
import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO } from "@/shared/utils";
import type { Food, NutritionEntry } from "@/domain/models/nutrition";
import { useFuelSheets } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { FoodViewSheetProps } from "@/ui/presenters/fuel/FoodViewPresenter";
import type { QuickLogSheetProps } from "@/ui/presenters/fuel/QuickLogSheetPresenter";
import type { QuickAddSheetProps } from "@/ui/presenters/QuickAddSheetPresenter";
import type { ScanBarcodeSheetProps } from "@/ui/presenters/ScanBarcodeSheetPresenter";
import { FoodViewSheetContainer } from "../FoodViewSheetContainer";
import {
  QuickAddSheetContainer,
  pastDayLabel,
} from "../QuickAddSheetContainer";
import { QuickLogSheetContainer } from "../QuickLogSheetContainer";
import { ScanBarcodeSheetContainer } from "../ScanBarcodeSheetContainer";
import { settle } from "../../../../__tests__/settle";

const mockProbe: {
  view: FoodViewSheetProps | null;
  quick: QuickLogSheetProps | null;
  add: QuickAddSheetProps | null;
  scan: ScanBarcodeSheetProps | null;
} = { view: null, quick: null, add: null, scan: null };

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/fuel/FoodViewPresenter", () => ({
  FoodViewSheetPresenter: (props: FoodViewSheetProps) => {
    mockProbe.view = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/QuickLogSheetPresenter", () => ({
  QuickLogSheetPresenter: (props: QuickLogSheetProps) => {
    mockProbe.quick = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/QuickAddSheetPresenter", () => ({
  QuickAddSheetPresenter: (props: QuickAddSheetProps) => {
    mockProbe.add = props;
    return null;
  },
}));
jest.mock("@/ui/presenters/ScanBarcodeSheetPresenter", () => ({
  ScanBarcodeSheetPresenter: (props: ScanBarcodeSheetProps) => {
    mockProbe.scan = props;
    return null;
  },
}));
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => ({
    allowed: true,
    reason: "tier",
    gateProps: { onUpgrade: jest.fn() },
  }),
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";
const TODAY = localDayISO();

const food: Food = {
  id: "f1",
  name: "Oatmeal",
  brand: null,
  barcode: "1",
  kcal: 300,
  proteinG: 10,
  carbsG: 50,
  fatG: 5,
  servingSize: 100,
  servingUnit: "g",
  servingQuantity: null,
  source: "openfoodfacts",
  createdBy: null,
};

/** A saved meal's entry: no food behind it, so it counts portions. */
const logged: NutritionEntry = {
  id: "e1",
  userId: USER,
  foodId: null,
  recipeId: null,
  mealId: "m1",
  mealSlot: "breakfast",
  servings: 1,
  kcal: 300,
  proteinG: 10,
  carbsG: 50,
  fatG: 5,
  loggedAt: `${TODAY}T08:00:00.000Z`,
  loggedByUserId: null,
  aiEstimated: false,
  aiConfidence: null,
  customName: null,
};

function setup(ui: ReactNode, api = new InMemoryApiAdapter()) {
  const storage = new InMemoryStorageAdapter();
  storage.cacheFoods([food]);
  storage.cacheFuelToday(USER, TODAY, {
    date: TODAY,
    targets: null,
    consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: 0 },
    remainingKcal: 0,
    entriesBySlot: { breakfast: [logged], lunch: [], snack: [], dinner: [] },
  });
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@b.com",
    expiresAt: Date.now() + 60_000,
  };
  const adapters = {
    api,
    storage,
    auth: {
      getSession: jest.fn(async () => ok(session)),
      onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      }),
      getAccessToken: jest.fn(async () => "t"),
    } as unknown as Adapters["auth"],
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {
      isConnected: async () => true,
      subscribe: () => () => {},
    } as unknown as Adapters["netInfo"],
  } as Adapters;
  render(<AdapterProvider adapters={adapters}>{ui}</AdapterProvider>);
  const day = () => storage.getCachedFuelToday(USER, TODAY)!.entriesBySlot;
  return { day };
}

const inGerman = () => act(() => setCurrentLanguage("de"));
const inEnglish = () => act(() => setCurrentLanguage("en"));

beforeEach(() => {
  mockProbe.view = mockProbe.quick = mockProbe.add = mockProbe.scan = null;
  act(() =>
    useFuelSheets.setState({
      sheet: null,
      slot: "breakfast",
      date: TODAY,
      userMealId: null,
      foodEntryId: null,
      foodTapped: null,
      foodTitle: "",
    }),
  );
});

afterEach(async () => {
  await settle();
  act(() => setCurrentLanguage("en"));
});

describe("Quick log's number fields across a language switch", () => {
  async function open() {
    const ctx = setup(<QuickLogSheetContainer />);
    act(() => useFuelSheets.getState().openQuickLog("lunch"));
    await waitFor(() => expect(mockProbe.quick?.visible).toBe(true));
    return ctx;
  }

  it("keeps 1.125 typed in English when saved in German", async () => {
    const { day } = await open();
    act(() => mockProbe.quick!.onChange("kcal", "1450"));
    act(() => mockProbe.quick!.onChange("protein", "1.125"));
    inGerman();
    expect(mockProbe.quick!.values.protein).toBe("1,125");
    expect(mockProbe.quick!.kcalLabel).toBe("1.450");
    expect(mockProbe.quick!.mealLabel).toBe("Mittagessen");
    act(() => mockProbe.quick!.onChange("name", "1.125"));
    await act(async () => mockProbe.quick!.onLog());
    await waitFor(() => expect(day().lunch).toHaveLength(1));
    expect(day().lunch[0]).toMatchObject({
      kcal: 1450,
      proteinG: 1.125,
      customName: "1.125",
    });
  });

  it("keeps 1,125 typed in German when saved in English", async () => {
    setCurrentLanguage("de");
    const { day } = await open();
    act(() => mockProbe.quick!.onChange("kcal", "450"));
    act(() => mockProbe.quick!.onChange("fat", "1,125"));
    expect(mockProbe.quick!.labelLine.text).toBe(
      "Oder tippe auf die Kamera, um ein Etikett zu lesen",
    );
    inEnglish();
    expect(mockProbe.quick!.values.fat).toBe("1.125");
    expect(mockProbe.quick!.labelLine.text).toBe(
      "Or tap the camera to read a label",
    );
    await act(async () => mockProbe.quick!.onLog());
    await waitFor(() => expect(day().lunch).toHaveLength(1));
    expect(day().lunch[0]).toMatchObject({ fatG: 1.125 });
  });
});

describe("the food view in German", () => {
  it("renames an unnamed entry's title when the language changes", async () => {
    setup(<FoodViewSheetContainer />);
    act(() => useFuelSheets.getState().openFood("e1", "Quick entry"));
    await waitFor(() => expect(mockProbe.view?.title).toBe("Quick entry"));
    inGerman();
    expect(mockProbe.view!.title).toBe("Schnelleintrag");
  });

  async function open() {
    const ctx = setup(<FoodViewSheetContainer />);
    act(() => useFuelSheets.getState().openFood("e1", "Porridge"));
    await waitFor(() => expect(mockProbe.view?.amountText).toBe("1"));
    return ctx;
  }

  it("counts one and two portions", async () => {
    setCurrentLanguage("de");
    await open();
    expect(mockProbe.view!.factsFor).toBe("1 Portion");
    expect(mockProbe.view!.confirmLabel).toBe("Speichern");
    act(() => mockProbe.view!.onChangeAmount("2"));
    expect(mockProbe.view!.factsFor).toBe("2 Portionen");
  });

  it("keeps an English 1.125 when saved in German", async () => {
    const { day } = await open();
    act(() => mockProbe.view!.onChangeAmount("1.125"));
    expect(mockProbe.view!.factsFor).toBe("1.13 portions");
    inGerman();
    expect(mockProbe.view!.amountText).toBe("1,125");
    expect(mockProbe.view!.mealLabel).toBe("Frühstück");
    await act(async () => mockProbe.view!.onConfirm());
    await waitFor(() => expect(day().breakfast[0]!.servings).toBe(1.125));
  });

  it("keeps a German 1,125 when saved in English", async () => {
    setCurrentLanguage("de");
    const { day } = await open();
    act(() => mockProbe.view!.onChangeAmount("1,125"));
    inEnglish();
    expect(mockProbe.view!.amountText).toBe("1.125");
    await act(async () => mockProbe.view!.onConfirm());
    await waitFor(() => expect(day().breakfast[0]!.servings).toBe(1.125));
  });
});

describe("the scanned food's amount", () => {
  it("keeps an English 1.125 when logged in German", async () => {
    const { day } = setup(<ScanBarcodeSheetContainer />);
    act(() => useFuelSheets.getState().openScan("snack"));
    await act(async () => mockProbe.scan!.onBarcodeScanned("1"));
    await waitFor(() => expect(mockProbe.scan?.stage).toBe("found"));
    act(() => mockProbe.scan!.view!.onChangeAmount("1.125"));
    inGerman();
    expect(mockProbe.scan!.view!.amountText).toBe("1,125");
    expect(mockProbe.scan!.logLabel).toBe("338 kcal für Snack erfassen");
    expect(mockProbe.scan!.view!.confirmLabel).toBe("Erfassen");
    await act(async () => mockProbe.scan!.onLog());
    await waitFor(() => expect(day().snack[0]?.servings).toBe(1.125));
  });
});

describe("the Search drawer in German", () => {
  it("writes the past day in German order", () => {
    expect(pastDayLabel("2026-12-16")).toBe("Wednesday 16 Dec");
    setCurrentLanguage("de");
    expect(pastDayLabel("2026-12-16")).toBe("Mittwoch, 16. Dez.");
  });

  it("rewrites the rows, button and a shown error when the language changes", async () => {
    const api = new InMemoryApiAdapter();
    api.estimateFromText = async () => ({
      ok: false,
      error: { kind: "api", status: 429, message: "limit" } as never,
    });
    setup(<QuickAddSheetContainer />, api);
    act(() => useFuelSheets.setState({ sheet: "quickAdd" }));
    await waitFor(() => expect(mockProbe.add?.rows).toHaveLength(1));
    expect(mockProbe.add!.rows[0]!.sub).toBe("Saved meal · 300 kcal");
    expect(mockProbe.add!.addLabel).toBe("Pick what to add");
    act(() => mockProbe.add!.onDescribeTextChange("two eggs"));
    await act(async () => mockProbe.add!.onSubmitDescribe());
    expect(mockProbe.add!.describeError).toContain("Daily AI limit reached");

    inGerman();

    expect(mockProbe.add!.rows[0]!.sub).toBe("Eigene Mahlzeit · 300 kcal");
    expect(mockProbe.add!.mealLabel).toBe("Frühstück");
    expect(mockProbe.add!.describeError).toContain("Tägliches KI-Limit");
    act(() => mockProbe.add!.onToggleRow("e:e1"));
    expect(mockProbe.add!.addLabel).toBe("1 hinzufügen · 300 kcal");
  });
});
