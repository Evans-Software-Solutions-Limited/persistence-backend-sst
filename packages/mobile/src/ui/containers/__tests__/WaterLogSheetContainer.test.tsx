import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import * as Haptics from "expo-haptics";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO } from "@/shared/utils";
import type { FuelToday } from "@/domain/models/nutrition";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { WaterLogSheetProps } from "@/ui/presenters/WaterLogSheetPresenter";
import { WaterLogSheetContainer } from "../WaterLogSheetContainer";
import { useHomeSheets } from "@/state/home-sheets";

const mockProbe: { last: WaterLogSheetProps | null } = { last: null };

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/WaterLogSheetPresenter", () => ({
  WaterLogSheetPresenter: (props: WaterLogSheetProps) => {
    mockProbe.last = props;
    return null;
  },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";

function makeFuel(cups: number): FuelToday {
  return {
    date: localDayISO(),
    targets: {
      userId: USER,
      dailyKcal: 2000,
      proteinG: 150,
      carbsG: 200,
      fatG: 60,
      waterCups: 10,
      preset: "custom",
      setByUserId: null,
      setByName: null,
      updatedAt: null,
    },
    consumed: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, waterCups: cups },
    remainingKcal: 2000,
    entriesBySlot: { breakfast: [], lunch: [], snack: [], dinner: [] },
  };
}

function makeAdapters() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@b.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    storage,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {
        isConnected: async () => true,
        subscribe: () => () => {},
      } as unknown as Adapters["netInfo"],
    } as Adapters,
  };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
}

describe("WaterLogSheetContainer", () => {
  // Root-mounted now: open-state comes from the store, not props.
  beforeEach(() => {
    useHomeSheets.setState({ sheet: "water", habitsRev: 0 });
  });
  beforeEach(() => {
    mockProbe.last = null;
    jest.clearAllMocks();
  });

  it("seeds cups + goal from the cached day and logs taps", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel(4));
    render(
      <Wrapper adapters={adapters}>
        <WaterLogSheetContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.cups).toBe(4));
    expect(mockProbe.last?.goal).toBe(10);

    await act(async () => {
      mockProbe.last!.onSetCups(6);
    });
    expect(Haptics.selectionAsync as jest.Mock).toHaveBeenCalled();
    await waitFor(() =>
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.consumed.waterCups,
      ).toBe(6),
    );
  });

  it("reopened after the target is hit, another cup adds to today's total", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel(4));
    render(
      <Wrapper adapters={adapters}>
        <WaterLogSheetContainer />
      </Wrapper>,
    );
    await waitFor(() => expect(mockProbe.last?.cups).toBe(4));
    await act(async () => mockProbe.last!.onSetCups(10));
    act(() => mockProbe.last!.onClose());
    await act(async () => useHomeSheets.getState().openWater());
    expect(mockProbe.last?.cups).toBe(10);
    await act(async () => mockProbe.last!.onSetCups(mockProbe.last!.cups + 1));
    expect(
      storage.getCachedFuelToday(USER, localDayISO())?.consumed.waterCups,
    ).toBe(11);
  });

  it("left open past midnight, it starts the new day from nothing", async () => {
    const { adapters, storage } = makeAdapters();
    jest.useFakeTimers({
      now: new Date(2026, 11, 22, 23, 59, 0),
      doNotFake: ["queueMicrotask", "nextTick", "setImmediate"],
    });
    try {
      storage.cacheFuelToday(USER, "2026-12-22", makeFuel(4));
      render(
        <Wrapper adapters={adapters}>
          <WaterLogSheetContainer />
        </Wrapper>,
      );
      await act(async () => {});
      await act(async () => mockProbe.last!.onSetCups(6));
      await act(async () => jest.advanceTimersByTime(61_000));
      expect(mockProbe.last?.cups).toBe(0);
      await act(async () => mockProbe.last!.onSetCups(1));
      const cups = (day: string) =>
        storage.getCachedFuelToday(USER, day)?.consumed.waterCups;
      expect(cups("2026-12-22")).toBe(6);
      expect(cups("2026-12-23")).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });

  describe("with no copy of today", () => {
    const open = (adapters: Adapters) =>
      render(
        <Wrapper adapters={adapters}>
          <WaterLogSheetContainer />
        </Wrapper>,
      );

    it("waits for the first read, then shows what's there", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      let answer: () => void = () => {};
      jest.spyOn(api, "getFuelToday").mockReturnValue(
        new Promise((resolve) => {
          answer = () => resolve(ok(makeFuel(6)));
        }),
      );
      open(adapters);
      await act(async () => {});
      expect(mockProbe.last?.loading).toBe(true);
      await act(async () => answer());
      expect(mockProbe.last?.loading).toBe(false);
      expect(mockProbe.last?.cups).toBe(6);
    });

    it("lets water be logged when the read fails", async () => {
      const { adapters, storage } = makeAdapters();
      (adapters.api as InMemoryApiAdapter).shouldFail = true;
      open(adapters);
      await waitFor(() => expect(mockProbe.last?.loading).toBe(false));
      await act(async () => mockProbe.last!.onSetCups(1));
      expect(mockProbe.last?.cups).toBe(1);
      expect(
        storage.getCachedFuelToday(USER, localDayISO())?.consumed.waterCups,
      ).toBe(1);
    });

    it("or takes too long", async () => {
      jest.useFakeTimers();
      try {
        const { adapters } = makeAdapters();
        jest
          .spyOn(adapters.api, "getFuelToday")
          .mockReturnValue(new Promise(() => {}));
        open(adapters);
        await act(async () => jest.advanceTimersByTime(3_900));
        expect(mockProbe.last?.loading).toBe(true);
        await act(async () => jest.advanceTimersByTime(200));
        expect(mockProbe.last?.loading).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it("takes on water logged on another phone, and sends every quick tap", async () => {
    const { adapters, storage } = makeAdapters();
    storage.cacheFuelToday(USER, localDayISO(), makeFuel(4));
    let server = 7;
    const real = globalThis.fetch;
    globalThis.fetch = jest.fn(async (_url: string, init: RequestInit) => {
      if (init.method === "PATCH")
        server = (JSON.parse(init.body as string) as { cups: number }).cups;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({ data: { cups: server } }),
      };
    }) as unknown as typeof fetch;
    try {
      render(
        <Wrapper adapters={adapters}>
          <WaterLogSheetContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(mockProbe.last?.cups).toBe(4));
      await act(async () => {
        mockProbe.last!.onSetCups(5);
        await Promise.resolve();
        // Before the sheet has drawn the first tap.
        mockProbe.last!.onSetCups(5);
      });
      await waitFor(() => expect(server).toBe(9));
      await waitFor(() => expect(mockProbe.last?.cups).toBe(9));
      expect(storage.getPendingMutations()).toEqual([]);
    } finally {
      globalThis.fetch = real;
    }
  });

  // Launch fan-out reduction: this sheet is root-mounted always (feedback_
  // sheets_mount_at_root), so its fuel-today (via useGetWaterToday) and
  // dashboard reads must wait for `visible` rather than firing on every cold
  // launch.
  describe("fetch gating on `visible`", () => {
    it("does not fetch fuel-today or the dashboard while the sheet is closed", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      const getFuelSpy = jest.spyOn(api, "getFuelToday");
      const getDashboardSpy = jest.spyOn(api, "getDashboard");
      useHomeSheets.setState({ sheet: null, habitsRev: 0 });
      render(
        <Wrapper adapters={adapters}>
          <WaterLogSheetContainer />
        </Wrapper>,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(getFuelSpy).not.toHaveBeenCalled();
      expect(getDashboardSpy).not.toHaveBeenCalled();
    });

    it("fetches fuel-today and the dashboard once the sheet becomes visible", async () => {
      const { adapters } = makeAdapters();
      const api = adapters.api as InMemoryApiAdapter;
      const getFuelSpy = jest.spyOn(api, "getFuelToday");
      const getDashboardSpy = jest.spyOn(api, "getDashboard");
      useHomeSheets.setState({ sheet: null, habitsRev: 0 });
      const { rerender } = render(
        <Wrapper adapters={adapters}>
          <WaterLogSheetContainer />
        </Wrapper>,
      );
      expect(getFuelSpy).not.toHaveBeenCalled();

      act(() => {
        useHomeSheets.setState({ sheet: "water", habitsRev: 0 });
      });
      rerender(
        <Wrapper adapters={adapters}>
          <WaterLogSheetContainer />
        </Wrapper>,
      );
      await waitFor(() => expect(getFuelSpy).toHaveBeenCalled());
      await waitFor(() => expect(getDashboardSpy).toHaveBeenCalled());
    });
  });
});
