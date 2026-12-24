import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { ClientHabitsContainer } from "@/ui/containers/coachClients/ClientHabitsContainer";
import { ClientHabitsTabPresenter } from "@/ui/presenters/coach/ClientHabitsTabPresenter";
import type { CoachClientHabits } from "@/domain/models/coachClientHabits";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";

/** PER-189 (C3.5d): the coach's iPhone client Habits tab. */

type Node = { children: (Node | string)[] };
/** All the text under a rendered element, joined. */
function textOf(node: Node | string): string {
  return typeof node === "string" ? node : node.children.map(textOf).join("");
}

const days = (pattern: string) => [...pattern].map((c) => c === "x");

const HABITS: CoachClientHabits = {
  from: "2026-11-09",
  to: "2026-12-06",
  habits: [
    {
      goalId: "steps",
      category: "steps",
      label: "Steps",
      targetValue: 8000,
      unit: "steps",
      period: "daily",
      setByYou: true,
      daysDone: 24,
      days: days("xxxxxxxxxxxxxx" + "xxxx.xxx.xxxxx"),
    },
    {
      goalId: "creatine",
      category: "supplements",
      label: "Creatine",
      targetValue: null,
      unit: "",
      period: "daily",
      daysDone: 28,
      days: days("x".repeat(28)),
    },
  ],
  asOf: "2026-12-07T10:00:00Z",
};

function setup(
  over: Partial<{ notShared: boolean; refreshKey: number }> = {},
  answer?: CoachClientHabits | { status: number; message: string },
) {
  const api = new InMemoryApiAdapter();
  if (answer && "status" in answer) {
    api.coachClientHabits["c1"] = {
      kind: "api",
      code: "server",
      message: answer.message,
      status: answer.status,
    };
  } else if (answer) {
    api.coachClientHabits["c1"] = answer;
  }
  const onManageHabits = jest.fn();
  const adapters = { api } as unknown as Adapters;
  const ui = (refreshKey: number) => (
    <AdapterProvider adapters={adapters}>
      <ClientHabitsContainer
        clientId="c1"
        clientFirst="Sam"
        refreshKey={refreshKey}
        notShared={over.notShared ?? false}
        onManageHabits={onManageHabits}
      />
    </AdapterProvider>
  );
  const view = renderWithTheme(ui(over.refreshKey ?? 0));
  return {
    api,
    view,
    onManageHabits,
    rerender: (k: number) => view.rerender(ui(k)),
  };
}

describe("ClientHabitsContainer (C3.5d)", () => {
  it("shows each habit's last 14 days, the strip and both buttons", async () => {
    const { view, api, onManageHabits } = setup({}, HABITS);
    expect(view.getByTestId("habits-loading")).toBeTruthy();
    await waitFor(() =>
      expect(view.getByTestId("habit-row-steps")).toBeTruthy(),
    );
    expect(api.coachClientHabitsCalls).toEqual(["c1"]);
    expect(view.getByText("Steps 8,000")).toBeTruthy();
    expect(view.getByText("Creatine")).toBeTruthy();
    expect(view.getByTestId("habit-count-steps").props.children).toBe("12/14");
    expect(view.getByTestId("habit-count-creatine").props.children).toBe(
      "14/14",
    );
    expect(view.getByTestId("habit-day-steps-4-missed")).toBeTruthy();
    expect(view.getByTestId("habit-day-steps-0-done")).toBeTruthy();
    expect(
      view.getByLabelText("Steps 8,000: done 12 of the last 14 days"),
    ).toBeTruthy();
    // This week: steps 6 of 7 + creatine 7 of 7.
    expect(textOf(view.getByTestId("habits-this-week"))).toMatch(/13\s*\/14/);
    expect(textOf(view.getByTestId("habits-best-streak"))).toMatch(/18\s*d/);
    fireEvent.press(view.getByTestId("habits-edit"));
    fireEvent.press(view.getByTestId("habits-add"));
    expect(onManageHabits).toHaveBeenCalledTimes(2);
  });

  it("reads again when the refresh key changes", async () => {
    const { api, rerender } = setup({}, HABITS);
    await waitFor(() => expect(api.coachClientHabitsCalls).toHaveLength(1));
    rerender(1);
    await waitFor(() => expect(api.coachClientHabitsCalls).toHaveLength(2));
  });

  it("with no habits, says so and still offers both buttons", async () => {
    const { view } = setup({}, { ...HABITS, habits: [] });
    expect(textOf(await view.findByTestId("habits-empty"))).toBe(
      "No habits set for Sam yet.",
    );
    expect(view.getByTestId("habits-add")).toBeTruthy();
    expect(view.queryByTestId("habits-strip")).toBeNull();
  });

  /** The habit setup screen stays reachable from both buttons. */
  function expectSetupReachable(
    view: ReturnType<typeof setup>["view"],
    onManageHabits: jest.Mock,
  ) {
    fireEvent.press(view.getByTestId("habits-edit"));
    fireEvent.press(view.getByTestId("habits-add"));
    expect(onManageHabits).toHaveBeenCalledTimes(2);
  }

  it("Not shared from the page: no read, the PER-193 line, setup still reachable", async () => {
    const { view, api, onManageHabits } = setup({ notShared: true }, HABITS);
    expect(textOf(view.getByTestId("habits-not-shared"))).toBe(
      "Not shared. Only Sam can change this, from Train › Plan.",
    );
    await act(async () => {});
    expect(api.coachClientHabitsCalls).toEqual([]);
    expect(view.queryByTestId("habit-row-steps")).toBeNull();
    expectSetupReachable(view, onManageHabits);
  });

  it("a 403 'Not shared' from the server reads Not shared, setup still reachable", async () => {
    const { view, onManageHabits } = setup(
      {},
      { status: 403, message: "Not shared" },
    );
    expect(await view.findByTestId("habits-not-shared")).toBeTruthy();
    expectSetupReachable(view, onManageHabits);
  });

  it("any other 403 (Habits off, coaching ended) is a refusal, setup still reachable", async () => {
    const { view, onManageHabits } = setup(
      {},
      { status: 403, message: "Habits are switched off for this client" },
    );
    expect(textOf(await view.findByTestId("habits-refused"))).toBe(
      "You can't see Sam's habits right now.",
    );
    expectSetupReachable(view, onManageHabits);
  });

  it("a failed read offers Retry, which reads again; setup still reachable", async () => {
    const { view, api, onManageHabits } = setup(
      {},
      { status: 500, message: "boom" },
    );
    expect(await view.findByTestId("habits-error")).toBeTruthy();
    expectSetupReachable(view, onManageHabits);
    api.coachClientHabits["c1"] = HABITS;
    fireEvent.press(view.getByTestId("habits-error-retry"));
    expect(await view.findByTestId("habit-row-steps")).toBeTruthy();
  });
});

describe("ClientHabitsTabPresenter", () => {
  it("draws a done square green and a missed one in the surface colour", () => {
    const view = renderWithTheme(
      <ClientHabitsTabPresenter
        clientFirst="Sam"
        state={{
          kind: "ready",
          view: {
            rows: [
              {
                goalId: "w",
                title: "Water 3 L",
                squares: [true, false],
                count: "1/2",
                label: "Water 3 L: done 1 of the last 2 days",
              },
            ],
            thisWeek: { done: 1, of: 7 },
            bestStreak: 1,
          },
        }}
        onEditHabits={jest.fn()}
        onAddHabit={jest.fn()}
      />,
    );
    const style = (id: string) => {
      const s = view.getByTestId(id).props.style;
      return Object.assign({}, ...[s].flat(Infinity).filter(Boolean));
    };
    expect(style("habit-day-w-0-done").backgroundColor).toBe("#34D399");
    expect(style("habit-day-w-1-missed").backgroundColor).toBe("#1A1D29");
  });
});

describe("ClientHabitsContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the strip, the rows and the buttons follow the language", async () => {
    const { view } = setup({}, HABITS);
    await view.findByTestId("habit-row-steps");
    expect(leftAfterGerman(view)).toEqual([]);
    // The habit's name is the server's.
    expect(view.getByText("Steps 8.000")).toBeTruthy();
    expect(
      view.getByLabelText("Steps 8.000: an 12 der letzten 14 Tage erledigt"),
    ).toBeTruthy();
  });

  it("not shared says who can change it", () => {
    const { view } = setup({ notShared: true });
    expect(leftAfterGerman(view)).toEqual([]);
  });
});
