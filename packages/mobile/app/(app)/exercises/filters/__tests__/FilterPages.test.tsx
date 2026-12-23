import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { TamaguiProvider } from "@tamagui/core";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

type MockScreen = { props: { name: string; options: { title: string } } };

/**
 * The filter pages under their real layout and draft state (PER-247, canvas
 * T6 and T7): the copy, each axis, Clear, and what "Show N exercises"
 * applies. The Stack mock draws the header and the page that is open.
 */
const mockRoute = { current: "index" };
const mockRouter = {
  push: jest.fn((path: string) => {
    mockRoute.current = path.split("/").pop() ?? "index";
  }),
  back: jest.fn(() => {
    mockRoute.current = "index";
  }),
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const React = require("react");
  const PAGES: Record<string, () => { default: React.ComponentType }> = {
    index: () => require("../index"),
    muscles: () => require("../muscles"),
    equipment: () => require("../equipment"),
    difficulty: () => require("../difficulty"),
    "created-by": () => require("../created-by"),
  };
  /* eslint-enable @typescript-eslint/no-require-imports */
  function Stack(p: {
    children: MockScreen[];
    screenOptions: {
      header(h: { options: object; route: { name: string } }): React.ReactNode;
    };
  }) {
    const [, redraw] = React.useReducer((n: number) => n + 1, 0);
    React.useEffect(() => {
      mockRedraw.current = redraw;
    }, []);
    const name = mockRoute.current;
    const screen = p.children.find((c) => c.props.name === name)!;
    return React.createElement(
      React.Fragment,
      null,
      p.screenOptions.header({
        options: screen.props.options,
        route: { name },
      }),
      React.createElement(PAGES[name]!().default),
    );
  }
  Stack.Screen = () => null;
  return { Stack, useRouter: () => mockRouter };
});
const mockRedraw: { current: () => void } = { current: () => {} };

/* eslint-disable import/first */
import type { Exercise } from "@/domain/models/exercise";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  ExerciseFiltersProvider,
  useExerciseFilters,
} from "@/ui/hooks/useExerciseFilters";
import config from "../../../../../tamagui.config";
import FiltersLayout from "../_layout";
/* eslint-enable import/first */

function Applied() {
  const f = useExerciseFilters();
  return (
    <Text testID="applied">
      {JSON.stringify({
        quick: f.quickFilters,
        difficulty: f.filtersWithoutSearch.difficulties ?? [],
      })}
    </Text>
  );
}

/** Chest and Barbell to choose from, and one barbell chest exercise. */
function library() {
  const storage = new InMemoryStorageAdapter();
  storage.cacheReferenceList("muscle_groups", [
    { id: "m1", name: "Chest", displayName: null },
  ]);
  storage.cacheReferenceList("equipment", [
    { id: "q1", name: "barbell", displayName: "Barbell" },
  ]);
  storage.cacheExercises([
    {
      id: "e1",
      name: "Bench Press",
      description: null,
      instructions: null,
      category: "strength",
      difficulty: "intermediate",
      primaryMuscleGroups: ["m1"],
      secondaryMuscleGroups: [],
      equipment: ["q1"],
      videoUrl: null,
      thumbnailUrl: null,
      isCustom: false,
      createdBy: null,
    } as unknown as Exercise,
  ]);
  return storage;
}

function renderPages(storage = new InMemoryStorageAdapter()) {
  const r = render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <TamaguiProvider config={config} defaultTheme="dark">
        <AdapterProvider
          adapters={{
            api: new InMemoryApiAdapter(),
            auth: new InMemoryAuthAdapter(),
            storage,
            health: new StubHealthAdapter(),
            notifications: new StubNotificationsAdapter(),
            netInfo: new InMemoryNetInfoAdapter(),
          }}
        >
          <ExerciseFiltersProvider>
            <FiltersLayout />
            <Applied />
          </ExerciseFiltersProvider>
        </AdapterProvider>
      </TamaguiProvider>
    </SafeAreaProvider>,
  );
  const press = (id: string) => {
    fireEvent.press(r.getByTestId(id));
    act(() => mockRedraw.current());
  };
  return { ...r, press };
}

beforeEach(() => {
  mockRoute.current = "index";
  jest.clearAllMocks();
});

const row = (r: ReturnType<typeof renderPages>, key: string) =>
  r.getByTestId(`filter-section-${key}`).props.accessibilityLabel;

describe("the filter pages", () => {
  it("open with nothing chosen and Clear off", () => {
    const r = renderPages();
    expect(r.getByText("Filters")).toBeTruthy();
    expect(row(r, "muscles")).toBe("Muscle groups. Any");
    expect(row(r, "equipment")).toBe("Equipment. Any");
    expect(row(r, "difficulty")).toBe("Difficulty. Any");
    expect(row(r, "created-by")).toBe("Created by. Anyone");
    expect(
      r.getByTestId("filters-clear").props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("each row opens its checklist", async () => {
    const r = renderPages();
    r.press("filter-section-muscles");
    expect(r.getByText("Muscle groups")).toBeTruthy();
    expect(r.getByPlaceholderText("Search muscles")).toBeTruthy();
    r.press("filters-back");
    r.press("filter-section-equipment");
    expect(r.getByPlaceholderText("Search equipment")).toBeTruthy();
    await waitFor(() =>
      expect(r.getByTestId("filters-equipment")).toBeTruthy(),
    );
  });

  it("counts what is chosen, applies it, and only then", () => {
    const r = renderPages();
    r.press("filter-section-difficulty");
    r.press("filters-difficulty-row-beginner");
    r.press("filters-back");
    expect(row(r, "difficulty")).toBe("Difficulty. 1 selected");
    r.press("filter-section-difficulty");
    r.press("filters-difficulty-row-advanced");
    r.press("filters-back");
    expect(row(r, "difficulty")).toBe("Difficulty. 2 selected");
    r.press("filter-section-created-by");
    r.press("filters-created-by-row-mine");
    r.press("filters-back");
    expect(row(r, "created-by")).toBe("Created by. My exercises");
    expect(r.getByTestId("applied").props.children).toBe(
      '{"quick":["all"],"difficulty":[]}',
    );

    r.press("filters-apply-button");
    const applied = JSON.parse(r.getByTestId("applied").props.children);
    expect(applied.quick).toEqual(["mine"]);
    expect(applied.difficulty.sort()).toEqual(["advanced", "beginner"]);
  });

  it("counts the exercises that match the muscles and equipment ticked", () => {
    const r = renderPages(library());
    r.press("filter-section-muscles");
    r.press("filters-muscles-row-m1");
    r.press("filters-back");
    expect(row(r, "muscles")).toBe("Muscle groups. 1 selected");
    r.press("filter-section-equipment");
    r.press("filters-equipment-row-q1");
    expect(r.getByText("Show 1 exercise")).toBeTruthy();
    r.press("filters-back");
    r.press("filter-section-created-by");
    r.press("filters-created-by-row-mine");
    expect(r.getByText("Show 0 exercises")).toBeTruthy();
    r.press("filters-apply-button");
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/(app)/(tabs)/train");
  });

  it("Clear empties every axis", () => {
    const r = renderPages();
    r.press("filter-section-created-by");
    r.press("filters-created-by-row-system");
    r.press("filters-clear");
    r.press("filters-back");
    expect(row(r, "created-by")).toBe("Created by. Anyone");
  });
});
