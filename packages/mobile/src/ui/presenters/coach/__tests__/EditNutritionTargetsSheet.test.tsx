import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TamaguiProvider } from "@tamagui/core";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import config from "../../../../../tamagui.config";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useEditNutritionTargetsSheet } from "@/state/edit-nutrition-targets-sheet";
import {
  EditNutritionTargetsSheet,
  parseBodyStat,
  parseTargetField,
  weightKgFromInput,
} from "@/ui/presenters/coach/EditNutritionTargetsSheet";
import { computeFuelTargetsPreview } from "@/domain/services/nutrition.service";

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));

function makeAdapters(): { adapters: Adapters; api: InMemoryApiAdapter } {
  const api = new InMemoryApiAdapter();
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "tok",
    refreshToken: "rtok",
    userId: "u-1",
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const adapters: Adapters = {
    api,
    auth,
    storage: new InMemoryStorageAdapter(),
    health: new StubHealthAdapter(),
    notifications: new StubNotificationsAdapter(),
    netInfo: new InMemoryNetInfoAdapter(),
  };
  return { adapters, api };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <TamaguiProvider config={config} defaultTheme="dark">
        <QueryClientProvider client={queryClient}>
          <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
        </QueryClientProvider>
      </TamaguiProvider>
    </SafeAreaProvider>
  );
}

beforeEach(() => {
  useEditNutritionTargetsSheet.setState({
    open: false,
    clientId: null,
    initial: null,
    onSaved: null,
  });
});

describe("parseTargetField", () => {
  it("parses whole numbers, rejects blank/negative/decimals", () => {
    expect(parseTargetField("2400")).toBe(2400);
    expect(parseTargetField("2,400")).toBe(2400);
    expect(parseTargetField("0")).toBe(0);
    expect(parseTargetField("")).toBeNull();
    expect(parseTargetField("  ")).toBeNull();
    expect(parseTargetField("-5")).toBeNull();
    expect(parseTargetField("18.5")).toBeNull();
    expect(parseTargetField("abc")).toBeNull();
  });
});

describe("parseBodyStat", () => {
  it("accepts positive decimals, rejects blank/zero/negative/junk", () => {
    expect(parseBodyStat("80")).toBe(80);
    expect(parseBodyStat("72.5")).toBe(72.5);
    expect(parseBodyStat("")).toBeNull();
    expect(parseBodyStat("0")).toBeNull();
    expect(parseBodyStat("-5")).toBeNull();
    expect(parseBodyStat("abc")).toBeNull();
  });
});

describe("EditNutritionTargetsSheet", () => {
  it("is hidden when the store is closed", () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    expect(screen.queryByTestId("edit-nutrition-targets-sheet")).toBeNull();
  });

  it("seeds calories from the initial + writes on save, closing + calling onSaved", async () => {
    const { adapters, api } = makeAdapters();
    const onSaved = jest.fn();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet(
        "client-9",
        {
          dailyKcal: 2400,
          proteinG: null,
          carbsG: null,
          fatG: null,
          waterCups: null,
        },
        onSaved,
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-target-dailyKcal")).toBeTruthy(),
    );
    // Seeded calories.
    expect(screen.getByTestId("edit-target-dailyKcal").props.value).toBe(
      "2400",
    );
    // Fill the remaining required fields. Water defaults to LITRES display
    // (device-QA follow-up) — "2" L converts to 8 cups on save (2 / 0.25).
    fireEvent.changeText(screen.getByTestId("edit-target-proteinG"), "180");
    fireEvent.changeText(screen.getByTestId("edit-target-carbsG"), "250");
    fireEvent.changeText(screen.getByTestId("edit-target-fatG"), "70");
    fireEvent.changeText(screen.getByTestId("edit-target-waterCups"), "2");
    await act(async () => {
      fireEvent.press(screen.getByTestId("edit-nutrition-targets-submit"));
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(api.setClientNutritionTargetCalls[0]).toEqual({
      clientId: "client-9",
      input: {
        dailyKcal: 2400,
        proteinG: 180,
        carbsG: 250,
        fatG: 70,
        waterCups: 8,
      },
    });
    expect(useEditNutritionTargetsSheet.getState().open).toBe(false);
  });

  it("water defaults to litres display + round-trips: stored cups shown as litres, typed litres saved as cups", async () => {
    const { adapters, api } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet("client-9", {
        dailyKcal: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 60,
        waterCups: 6, // stored cups → 1.5 L displayed (6 * 0.25)
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-target-waterCups")).toBeTruthy(),
    );
    expect(screen.getByTestId("edit-target-waterCups").props.value).toBe("1.5");

    // Re-typing a litres value round-trips back to cups on save.
    fireEvent.changeText(screen.getByTestId("edit-target-waterCups"), "3");
    await act(async () => {
      fireEvent.press(screen.getByTestId("edit-nutrition-targets-submit"));
    });
    expect(api.setClientNutritionTargetCalls[0].input.waterCups).toBe(12); // 3 / 0.25
  });

  it("shows + saves cups directly for an imperial client", async () => {
    const { adapters, api } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet(
        "client-9",
        {
          dailyKcal: 2000,
          proteinG: 150,
          carbsG: 200,
          fatG: 60,
          waterCups: 6,
        },
        undefined,
        "cups",
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-target-waterCups")).toBeTruthy(),
    );
    // Imperial client — the stored cups value is shown verbatim, no conversion.
    expect(screen.getByTestId("edit-target-waterCups").props.value).toBe("6");

    fireEvent.changeText(screen.getByTestId("edit-target-waterCups"), "9");
    await act(async () => {
      fireEvent.press(screen.getByTestId("edit-nutrition-targets-submit"));
    });
    expect(api.setClientNutritionTargetCalls[0].input.waterCups).toBe(9);
  });

  it("keeps Save disabled until every field is a valid whole number", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet("client-9", null);
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-nutrition-targets-submit")).toBeTruthy(),
    );
    expect(
      screen.getByTestId("edit-nutrition-targets-submit").props
        .accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it("surfaces an error on a failed write + keeps the sheet open", async () => {
    const { adapters, api } = makeAdapters();
    api.shouldFail = true;
    api.failError = { kind: "api", code: "server", message: "boom" };
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet("client-9", {
        dailyKcal: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 60,
        waterCups: 6,
      });
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-nutrition-targets-submit")).toBeTruthy(),
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId("edit-nutrition-targets-submit"));
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-nutrition-targets-error")).toBeTruthy(),
    );
    expect(useEditNutritionTargetsSheet.getState().open).toBe(true);
  });

  it("calculator mode derives targets from the client's stats and saves them", async () => {
    const { adapters, api } = makeAdapters();
    const onSaved = jest.fn();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet(
        "client-9",
        {
          dailyKcal: null,
          proteinG: null,
          carbsG: null,
          fatG: null,
          waterCups: null,
          ageYears: 30,
          heightCm: 180,
        },
        onSaved,
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-nutrition-mode-calculator")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("edit-nutrition-mode-calculator"));

    // Age + height prefill from the client header; the coach adds sex + weight.
    expect(screen.getByTestId("edit-calc-age").props.value).toBe("30");
    expect(screen.getByTestId("edit-calc-height").props.value).toBe("180");
    // Save is disabled until the profile + water are complete.
    expect(
      screen.getByTestId("edit-nutrition-targets-submit").props
        .accessibilityState,
    ).toMatchObject({ disabled: true });

    fireEvent.press(screen.getByTestId("edit-calc-sex-male"));
    fireEvent.changeText(screen.getByTestId("edit-calc-weight"), "80");
    // Water defaults to litres display — "2" L → 8 cups on save.
    fireEvent.changeText(screen.getByTestId("edit-calc-water"), "2");

    await waitFor(() =>
      expect(screen.getByTestId("edit-calc-preview")).toBeTruthy(),
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("edit-nutrition-targets-submit"));
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));

    // The saved numbers are exactly what the shared TDEE engine computes for
    // the defaults (moderate activity, maintain goal, recommended split).
    const expected = computeFuelTargetsPreview(
      { sex: "male", age: 30, heightCm: 180, weightKg: 80 },
      "moderate",
      0,
      "recommended",
      { proteinPct: 30, carbsPct: 45, fatPct: 25 },
    );
    expect(api.setClientNutritionTargetCalls[0]).toEqual({
      clientId: "client-9",
      input: {
        dailyKcal: expected.kcal,
        proteinG: expected.macroGrams?.proteinG,
        carbsG: expected.macroGrams?.carbsG,
        fatG: expected.macroGrams?.fatG,
        waterCups: 8,
        preset: "recommended",
      },
    });
    expect(useEditNutritionTargetsSheet.getState().open).toBe(false);
  });

  it("calculator weight is typed in the coach's lb preference and converted to kg (PER-98)", async () => {
    const { adapters } = makeAdapters();
    render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    act(() => {
      useEditNutritionTargetsSheet.getState().openSheet(
        "client-9",
        {
          dailyKcal: null,
          proteinG: null,
          carbsG: null,
          fatG: null,
          waterCups: null,
          ageYears: 30,
          heightCm: 180,
        },
        undefined,
        undefined,
        "lb",
      );
    });
    await waitFor(() =>
      expect(screen.getByTestId("edit-nutrition-mode-calculator")).toBeTruthy(),
    );
    fireEvent.press(screen.getByTestId("edit-nutrition-mode-calculator"));
    expect(screen.getByText("Weight · lb")).toBeTruthy();
    fireEvent.press(screen.getByTestId("edit-calc-sex-male"));
    // 176.37 lb = 80 kg: the preview matches the 80 kg calculation.
    fireEvent.changeText(screen.getByTestId("edit-calc-weight"), "176.37");
    const expected = computeFuelTargetsPreview(
      { sex: "male", age: 30, heightCm: 180, weightKg: 80 },
      "moderate",
      0,
      "recommended",
      { proteinPct: 30, carbsPct: 45, fatPct: 25 },
    );
    await waitFor(() =>
      expect(screen.getByTestId("edit-calc-preview")).toBeTruthy(),
    );
    expect(screen.getByTestId("edit-calc-preview-kcal").props.children).toEqual(
      [expected.kcal, " kcal / day"],
    );
  });

  it("weightKgFromInput reads kg as-is and converts lb", () => {
    expect(weightKgFromInput("80", "kg")).toBe(80);
    expect(weightKgFromInput("176.37", "lb")).toBeCloseTo(80, 2);
    expect(weightKgFromInput("", "lb")).toBeNull();
  });
});

describe("EditNutritionTargetsSheet in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("follows the language, and an open field keeps its number", async () => {
    const { adapters, api } = makeAdapters();
    act(() =>
      useEditNutritionTargetsSheet.getState().openSheet("c-1", {
        dailyKcal: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 60,
        waterCups: 10,
      } as never),
    );
    const v = render(
      <Wrapper adapters={adapters}>
        <EditNutritionTargetsSheet />
      </Wrapper>,
    );
    fireEvent.changeText(v.getByTestId("edit-target-waterCups"), "2.125");
    expect(leftAfterGerman(v)).toEqual([]);
    // German would read "2.125" as two thousand litres.
    expect(v.getByTestId("edit-target-waterCups").props.value).toBe("2,125");
    expect(v.getByText("Wasser · l / Tag")).toBeTruthy();
    expect(v.getByText("Eiweiß · g / Tag")).toBeTruthy();
    backToEnglish();
    fireEvent.press(v.getByTestId("edit-nutrition-mode-calculator"));
    expect(leftAfterGerman(v)).toEqual([]);
    expect(v.getByText("Weiblich")).toBeTruthy();
    const save = jest
      .spyOn(api, "setClientNutritionTarget")
      .mockResolvedValue({ ok: false, error: { kind: "api" } } as never);
    backToEnglish();
    fireEvent.press(v.getByTestId("edit-nutrition-mode-manual"));
    await act(async () => {
      fireEvent.press(v.getByText("Save targets"));
    });
    expect(save).toHaveBeenCalled();
    expect(leftAfterGerman(v)).toEqual([]);
    expect(v.getByText(/^Die Ziele konnten nicht/)).toBeTruthy();
  });
});
