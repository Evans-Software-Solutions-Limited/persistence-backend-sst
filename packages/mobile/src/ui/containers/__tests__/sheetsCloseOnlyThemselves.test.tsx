/**
 * A sheet that saves, then closes, may only close the open that saved
 * (PER-255). Two things can come between the save and the close: the 900 ms
 * "added" message, and a save that waits on a slow connection. If the person
 * has closed the sheet by then, whatever is open now must stay open.
 */
import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import type { Food, Meal } from "@/domain/models/nutrition";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO } from "@/shared/utils";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useHomeSheets } from "@/state/home-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { QuickLogSheetProps } from "@/ui/presenters/fuel/QuickLogSheetPresenter";
import type { QuickAddSheetProps } from "@/ui/presenters/QuickAddSheetPresenter";
import type { ScanBarcodeSheetProps } from "@/ui/presenters/ScanBarcodeSheetPresenter";
import type { SleepLogSheetPresenter } from "@/ui/presenters/SleepLogSheetPresenter";
import type { SnapAISheetProps } from "@/ui/presenters/SnapAISheetPresenter";
import type { WeighInSheetPresenter } from "@/ui/presenters/WeighInSheetPresenter";
import { settle } from "../../../../__tests__/settle";
import { QuickAddSheetContainer } from "../QuickAddSheetContainer";
import { QuickLogSheetContainer } from "../QuickLogSheetContainer";
import { ScanBarcodeSheetContainer } from "../ScanBarcodeSheetContainer";
import { SleepLogSheetContainer } from "../SleepLogSheetContainer";
import { SnapAISheetContainer } from "../SnapAISheetContainer";
import { WeighInSheetContainer } from "../WeighInSheetContainer";

type SleepProps = Parameters<typeof SleepLogSheetPresenter>[0];
type WeighInProps = Parameters<typeof WeighInSheetPresenter>[0];

const mockShown: {
  snap?: SnapAISheetProps;
  quickAdd?: QuickAddSheetProps;
  quickLog?: QuickLogSheetProps;
  scan?: ScanBarcodeSheetProps;
  sleep?: SleepProps;
  weighIn?: WeighInProps;
} = {};
jest.mock("@/ui/presenters/SnapAISheetPresenter", () => ({
  SnapAISheetPresenter: (p: SnapAISheetProps) => {
    mockShown.snap = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/QuickAddSheetPresenter", () => ({
  QuickAddSheetPresenter: (p: QuickAddSheetProps) => {
    mockShown.quickAdd = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/fuel/QuickLogSheetPresenter", () => ({
  QuickLogSheetPresenter: (p: QuickLogSheetProps) => {
    mockShown.quickLog = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/ScanBarcodeSheetPresenter", () => ({
  ScanBarcodeSheetPresenter: (p: ScanBarcodeSheetProps) => {
    mockShown.scan = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/SleepLogSheetPresenter", () => ({
  SleepLogSheetPresenter: (p: SleepProps) => {
    mockShown.sleep = p;
    return null;
  },
}));
jest.mock("@/ui/presenters/WeighInSheetPresenter", () => ({
  ...jest.requireActual("@/ui/presenters/WeighInSheetPresenter"),
  WeighInSheetPresenter: (p: WeighInProps) => {
    mockShown.weighIn = p;
    return null;
  },
}));
jest.mock("@/ui/hooks/useNutritionAiGate", () => ({
  useNutritionAiGate: () => ({
    allowed: true,
    gateProps: { onUpgrade: jest.fn() },
  }),
}));
// The save waits here, as it does for the server on a slow connection.
let mockSync: () => Promise<void> = async () => {};
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: () => mockSync(),
}));

const USER = "user-1";
const TODAY = localDayISO();
const FOOD: Food = {
  id: "f1",
  name: "Oatmeal",
  brand: null,
  barcode: "5012345678900",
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
const MEAL: Meal = {
  id: "m1",
  userId: USER,
  name: "Standard breakfast",
  photoUrl: null,
  totalKcal: 480,
  totalProteinG: 30,
  totalCarbsG: 50,
  totalFatG: 12,
  items: [],
};

function mount(sheet: ReactNode) {
  const api = new InMemoryApiAdapter();
  jest.spyOn(api, "getMeals").mockResolvedValue(ok([MEAL]));
  const storage = new InMemoryStorageAdapter();
  storage.cacheFoods([FOOD]);
  storage.cacheMeals(USER, [MEAL]);
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
    expiresAt: Date.now() + 60_000,
  };
  const adapters = {
    api,
    storage,
    auth: {
      getSession: async () => ok(session),
      onAuthStateChange: (cb: (s: AuthSession | null) => void) => {
        cb(session);
        return () => {};
      },
      getAccessToken: async () => "t",
    },
    health: new StubHealthAdapter(),
    notifications: {},
    netInfo: { isConnected: async () => true, subscribe: () => () => {} },
  } as unknown as Adapters;
  const view = render(
    <AdapterProvider adapters={adapters}>{sheet}</AdapterProvider>,
  );
  /** How many foods today's log holds. */
  const logged = () =>
    Object.values(
      storage.getCachedFuelToday(USER, TODAY)?.entriesBySlot ?? {},
    ).flat().length;
  return { ...view, logged };
}

const fuel = () => useFuelSheets.getState();
const home = () => useHomeSheets.getState();

const openSnap = async () => {
  act(() =>
    fuel().openSnap(
      { kind: "photo", photo: { base64: "B64", mediaType: "image/jpeg" } },
      "lunch",
    ),
  );
  await waitFor(() => expect(mockShown.snap?.stage).toBe("confirm"));
};
const openDescribed = async () => {
  act(() => fuel().openQuickAdd("lunch"));
  act(() => mockShown.quickAdd!.onDescribe());
  act(() => mockShown.quickAdd!.onDescribeTextChange("Two eggs"));
  await act(async () => mockShown.quickAdd!.onSubmitDescribe());
  await waitFor(() =>
    expect(mockShown.quickAdd?.stage).toBe("describeConfirm"),
  );
};

/** The sheets that show "added" for 900 ms before they close. */
const TIMED = [
  {
    name: "Snap",
    sheet: "snap",
    element: <SnapAISheetContainer />,
    open: openSnap,
    save: () => mockShown.snap!.onConfirm(),
    dismiss: () => mockShown.snap!.onClose(),
    added: () => mockShown.snap?.stage === "added",
  },
  {
    name: "Quick add, described",
    sheet: "quickAdd",
    element: <QuickAddSheetContainer />,
    open: openDescribed,
    save: () => mockShown.quickAdd!.onConfirmDescribe(),
    dismiss: () => mockShown.quickAdd!.onClose(),
    added: () => mockShown.quickAdd?.describeAdded === true,
  },
] as const;

/** Every sheet that waits for its save, then closes. */
const SAVING = [
  ...TIMED.map((t) => ({ ...t, state: () => fuel().sheet as string | null })),
  {
    name: "Quick add, ticked rows",
    sheet: "quickAdd",
    element: <QuickAddSheetContainer />,
    open: async () => {
      act(() => fuel().openQuickAdd("lunch"));
      await settle();
      act(() => mockShown.quickAdd!.onToggleRow("m:m1"));
      await waitFor(() => expect(mockShown.quickAdd?.canAddPicked).toBe(true));
    },
    save: () => mockShown.quickAdd!.onAddPicked(),
    dismiss: () => mockShown.quickAdd!.onClose(),
    state: () => fuel().sheet as string | null,
  },
  {
    name: "Quick add, one food",
    sheet: "quickAdd",
    element: <QuickAddSheetContainer />,
    open: async () => {
      act(() => fuel().openQuickAdd("lunch"));
      act(() => mockShown.quickAdd!.onSelect(FOOD));
      await settle();
    },
    save: () => mockShown.quickAdd!.onAdd(),
    dismiss: () => mockShown.quickAdd!.onClose(),
    state: () => fuel().sheet as string | null,
  },
  {
    name: "Quick log",
    sheet: "quickLog",
    element: <QuickLogSheetContainer />,
    open: async () => {
      act(() => fuel().openQuickLog("lunch"));
      act(() => mockShown.quickLog!.onChange("kcal", "450"));
      await waitFor(() => expect(mockShown.quickLog?.canLog).toBe(true));
    },
    save: () => mockShown.quickLog!.onLog(),
    dismiss: () => mockShown.quickLog!.onClose(),
    state: () => fuel().sheet as string | null,
  },
  {
    name: "Scan",
    sheet: "scan",
    element: <ScanBarcodeSheetContainer />,
    open: async () => {
      act(() => fuel().openScan("lunch"));
      await act(async () => mockShown.scan!.onBarcodeScanned("5012345678900"));
      await waitFor(() => expect(mockShown.scan?.stage).toBe("found"));
    },
    save: () => mockShown.scan!.onLog(),
    dismiss: () => mockShown.scan!.onClose(),
    state: () => fuel().sheet as string | null,
  },
  {
    name: "Sleep",
    sheet: "sleep",
    element: <SleepLogSheetContainer />,
    open: async () => {
      act(() => home().openSleep());
      await settle();
    },
    save: () => void mockShown.sleep!.onSave({ durationMinutes: 480 }),
    dismiss: () => mockShown.sleep!.onClose(),
    state: () => home().sheet as string | null,
  },
  {
    name: "Weigh in",
    sheet: "weighIn",
    element: <WeighInSheetContainer />,
    open: async () => {
      act(() => home().openWeighIn());
      await settle();
    },
    save: () =>
      void mockShown.weighIn!.onSave({
        weightKg: 80,
        bodyFatPercentage: null,
        day: TODAY,
        unit: "kg",
      }),
    dismiss: () => mockShown.weighIn!.onClose(),
    state: () => home().sheet as string | null,
  },
];

/** Open a different sheet of the same family. */
const openAnother = (sheet: string) =>
  act(() => {
    if (sheet === "sleep" || sheet === "weighIn") home().openWater();
    else fuel().openYourMeals();
  });
const isAnother = (s: string | null) => s === "water" || s === "yourMeals";

beforeEach(() => {
  jest.useFakeTimers();
  mockSync = async () => {};
  act(() => {
    useFuelSheets.setState({
      sheet: null,
      slot: "breakfast",
      date: TODAY,
      userMealId: null,
      snapStart: null,
    });
    useHomeSheets.setState({ sheet: null });
  });
});
afterEach(() => jest.useRealTimers());

const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

describe.each(TIMED)("$name: the 900 ms after food is logged", (s) => {
  const saved = async () => {
    const view = mount(s.element);
    await s.open();
    await act(async () => s.save());
    expect(s.added()).toBe(true);
    expect(view.logged()).toBe(1);
    return view;
  };

  it("shows it was added, then closes itself", async () => {
    const { logged } = await saved();
    await wait(899);
    expect(s.added()).toBe(true);
    expect(fuel().sheet).toBe(s.sheet);
    await wait(1);
    expect(fuel().sheet).toBeNull();
    expect(logged()).toBe(1);
  });

  it("leaves a sheet opened meanwhile open", async () => {
    const { logged } = await saved();
    await wait(400);
    act(() => s.dismiss());
    expect(fuel().sheet).toBeNull();
    openAnother(s.sheet);
    await wait(2000);
    expect(fuel().sheet).toBe("yourMeals");
    expect(logged()).toBe(1);
  });

  it("leaves the same sheet, opened again, open", async () => {
    const { logged } = await saved();
    await wait(400);
    act(() => s.dismiss());
    await s.open();
    await wait(2000);
    expect(fuel().sheet).toBe(s.sheet);
    expect(s.added()).toBe(false);
    expect(logged()).toBe(1);
  });

  it("on sign-out closes at once, and nothing that opens afterwards", async () => {
    const { unmount, logged } = await saved();
    await wait(400);
    unmount();
    // Not left open for whoever signs in next.
    expect(fuel().sheet).toBeNull();
    openAnother(s.sheet);
    await wait(2000);
    expect(fuel().sheet).toBe("yourMeals");
    expect(logged()).toBe(1);
  });
});

describe.each(SAVING)("$name: a save on a slow connection", (s) => {
  /** Save, and hold the save until `finish()`. */
  const saving = async () => {
    const view = mount(s.element);
    await s.open();
    const held: (() => void)[] = [];
    mockSync = () => new Promise<void>((resolve) => held.push(resolve));
    await act(async () => s.save());
    expect(s.state()).toBe(s.sheet);
    return {
      ...view,
      finish: async () => {
        await act(async () => held.forEach((finish) => finish()));
        await wait(2000);
      },
    };
  };

  it("closes itself once saved", async () => {
    const { finish } = await saving();
    await finish();
    expect(s.state()).toBeNull();
  });

  it("leaves a sheet opened meanwhile open", async () => {
    const { finish } = await saving();
    act(() => s.dismiss());
    openAnother(s.sheet);
    await finish();
    expect(isAnother(s.state())).toBe(true);
  });

  it("leaves the same sheet, opened again, open", async () => {
    const { finish } = await saving();
    act(() => s.dismiss());
    await s.open();
    await finish();
    expect(s.state()).toBe(s.sheet);
  });

  it("on sign-out closes at once, and nothing that opens afterwards", async () => {
    const { unmount, finish } = await saving();
    unmount();
    expect(s.state()).toBeNull();
    openAnother(s.sheet);
    await finish();
    expect(isAnother(s.state())).toBe(true);
  });
});
