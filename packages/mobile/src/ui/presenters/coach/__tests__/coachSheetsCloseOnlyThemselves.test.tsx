import type { ReactElement } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { holdCall } from "../../../../../__tests__/holdCall";
import { renderWithTheme, settle } from "../../../../../__tests__/test-utils";
import { StubHealthAdapter } from "@/adapters/health";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { useAssignGoalSheet } from "@/state/assign-goal-sheet";
import { useAssignWorkoutSheet } from "@/state/assign-workout-sheet";
import { useCoachNoteSheet } from "@/state/coach-note-sheet";
import { useEditNutritionTargetsSheet } from "@/state/edit-nutrition-targets-sheet";
import { useGoalSheet } from "@/state/goal-sheet";
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { useSwapWorkoutSheet } from "@/state/swap-workout-sheet";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { GoalSheet } from "@/ui/presenters/GoalSheet";
import { AssignGoalSheet } from "@/ui/presenters/coach/AssignGoalSheet";
import { AssignWorkoutSheet } from "@/ui/presenters/coach/AssignWorkoutSheet";
import { CoachNoteSheet } from "@/ui/presenters/coach/CoachNoteSheet";
import { EditNutritionTargetsSheet } from "@/ui/presenters/coach/EditNutritionTargetsSheet";
import { SendBriefSheet } from "@/ui/presenters/coach/SendBriefSheet";
import { SwapWorkoutSheet } from "@/ui/presenters/coach/SwapWorkoutSheet";

/**
 * A save can land after its sheet was closed and opened again for someone
 * else. It must not close that one. The container suites cover the Fuel sheets.
 */
const find = (id: string) => waitFor(() => screen.getByTestId(id));
// Not returned: `press` hands back the handler's promise, the held save.
const press = async (id: string) => {
  fireEvent.press(await find(id));
};
const type = async (id: string, text: string) => {
  fireEvent.changeText(await find(id), text);
};
const goal = {
  goalId: "g1",
  goalTypeName: "Build strength",
  targetDate: "2027-01-01",
  notes: null,
} as never;

type Case = {
  sheet: ReactElement;
  store: { getState: () => { open: boolean; closeSheet: () => void } };
  /** Open it for one person or another. */
  open: (who: string, saved: () => void) => void;
  /** Fill it in and press save. */
  save: () => Promise<void>;
  call: keyof InMemoryApiAdapter;
};

const CASES: [string, Case][] = [
  [
    "Goal, new",
    {
      sheet: <GoalSheet />,
      store: useGoalSheet,
      open: (_who, saved) => useGoalSheet.getState().openForCreate([], saved),
      save: async () => {
        await press("goal-sheet-type-gt-strength");
        await type("goal-sheet-target-date", "2027-12-31");
        await press("goal-sheet-submit");
      },
      call: "createGoal",
    },
  ],
  [
    "Goal, edit",
    {
      sheet: <GoalSheet />,
      store: useGoalSheet,
      open: (_who, saved) => useGoalSheet.getState().openForEdit(goal, saved),
      save: async () => {
        await type("goal-sheet-target-date", "2027-12-31");
        await press("goal-sheet-submit");
      },
      call: "updateGoal",
    },
  ],
  [
    "Assign goal, new",
    {
      sheet: <AssignGoalSheet />,
      store: useAssignGoalSheet,
      open: (who, saved) =>
        useAssignGoalSheet.getState().openForCreate(who, saved),
      save: async () => {
        await press("assign-goal-type-gt-strength");
        await press("assign-goal-submit");
      },
      call: "assignClientGoal",
    },
  ],
  [
    "Assign goal, edit",
    {
      sheet: <AssignGoalSheet />,
      store: useAssignGoalSheet,
      open: (who, saved) =>
        useAssignGoalSheet.getState().openForEdit(who, goal, saved),
      save: () => press("assign-goal-submit"),
      call: "updateClientGoal",
    },
  ],
  [
    "Assign workout",
    {
      sheet: <AssignWorkoutSheet />,
      store: useAssignWorkoutSheet,
      open: (who, saved) =>
        useAssignWorkoutSheet.getState().openSheet(who, saved),
      save: async () => {
        await press("assign-workout-w-1");
        await press("assign-workout-submit");
      },
      call: "assignWorkout",
    },
  ],
  [
    "Coach note, new",
    {
      sheet: <CoachNoteSheet />,
      store: useCoachNoteSheet,
      open: (who, saved) =>
        useCoachNoteSheet.getState().openForCreate(who, saved),
      save: async () => {
        await type("coach-note-content", "Slept badly");
        await press("coach-note-submit");
      },
      call: "createClientNote",
    },
  ],
  [
    "Coach note, delete",
    {
      sheet: <CoachNoteSheet />,
      store: useCoachNoteSheet,
      open: (who, saved) =>
        useCoachNoteSheet
          .getState()
          .openForEdit(who, { noteId: "n1", content: "x" }, saved),
      save: () => press("coach-note-delete"),
      call: "deleteClientNote",
    },
  ],
  [
    "Nutrition targets",
    {
      sheet: <EditNutritionTargetsSheet />,
      store: useEditNutritionTargetsSheet,
      open: (who, saved) =>
        useEditNutritionTargetsSheet.getState().openSheet(
          who,
          {
            dailyKcal: 2400,
            proteinG: 180,
            carbsG: 250,
            fatG: 70,
            waterCups: 8,
          },
          saved,
        ),
      save: () => press("edit-nutrition-targets-submit"),
      call: "setClientNutritionTarget",
    },
  ],
  [
    "Send brief",
    {
      sheet: <SendBriefSheet />,
      store: useSendBriefSheet,
      open: (who, saved) =>
        useSendBriefSheet.getState().openSheet(who, "Marcus", saved),
      save: async () => {
        await type("send-brief-message", "Good week");
        await press("send-brief-submit");
      },
      call: "sendClientBrief",
    },
  ],
  [
    "Swap workout",
    {
      sheet: <SwapWorkoutSheet />,
      store: useSwapWorkoutSheet,
      open: (who, saved) =>
        useSwapWorkoutSheet.getState().openSheet(who, "wa-7", "Push", saved),
      save: async () => {
        await press("swap-workout-w-1");
        await press("swap-workout-submit");
      },
      call: "swapClientWorkoutAssignment",
    },
  ],
];

function mount(sheet: ReactElement) {
  const api = new InMemoryApiAdapter();
  api.goals = [{ id: "g1", goalTypeName: "Build strength" }] as never;
  api.workouts = [{ id: "w-1", name: "Pull", createdBy: "test-user" }] as never;
  const auth = new InMemoryAuthAdapter();
  auth.currentSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: "u-1",
    email: "x@y.com",
    expiresAt: Date.now() + 3_600_000,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  renderWithTheme(
    <QueryClientProvider client={client}>
      <AdapterProvider
        adapters={{
          api,
          auth,
          storage: new InMemoryStorageAdapter(),
          health: new StubHealthAdapter(),
          notifications: new StubNotificationsAdapter(),
          netInfo: new InMemoryNetInfoAdapter(true),
        }}
      >
        {sheet}
      </AdapterProvider>
    </QueryClientProvider>,
  );
  return api;
}

describe.each(CASES)("%s", (_name, c) => {
  afterEach(() => {
    act(() => c.store.getState().closeSheet());
  });

  it("closes itself once saved", async () => {
    const api = mount(c.sheet);
    const saved = jest.fn();
    act(() => c.open("client-a", saved));
    const held = holdCall(api, c.call);
    await c.save();
    await settle();
    expect(held.calls).toHaveLength(1);
    expect(c.store.getState().open).toBe(true);
    await held.release();
    expect(c.store.getState().open).toBe(false);
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it("closed and opened again mid-save: the new one stays open", async () => {
    const api = mount(c.sheet);
    const saved = jest.fn();
    act(() => c.open("client-a", saved));
    const held = holdCall(api, c.call);
    await c.save();
    await settle();
    act(() => c.store.getState().closeSheet());
    act(() => c.open("client-b", jest.fn()));
    await held.release();
    expect(c.store.getState().open).toBe(true);
    // The first one was still saved, once.
    expect(held.calls).toHaveLength(1);
    expect(saved).toHaveBeenCalledTimes(1);
  });
});
