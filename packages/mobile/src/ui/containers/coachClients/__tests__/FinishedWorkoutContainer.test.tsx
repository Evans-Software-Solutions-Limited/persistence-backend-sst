import { act, fireEvent } from "@testing-library/react-native";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../../__tests__/coachLeftInEnglish";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { StubHealthAdapter } from "@/adapters/health";
import { StubNotificationsAdapter } from "@/adapters/notifications";
import { InMemoryNetInfoAdapter } from "@/adapters/netInfo/__tests__/InMemoryNetInfoAdapter";
import {
  finishedExercise,
  finishedWorkout,
} from "@/domain/models/__tests__/clientWorkoutFixtures";
import type { FinishedWorkout } from "@/domain/models/clientWorkout";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { FinishedWorkoutContainer } from "../FinishedWorkoutContainer";

const mockRouter = { back: jest.fn(), push: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
const mockFocus: (() => void)[] = [];
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => mockRouter,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (run: () => void) => {
      useEffect(() => {
        mockFocus.push(run);
        run();
      }, [run]);
    },
  };
});

function setup(
  workout: FinishedWorkout | null = finishedWorkout(),
  before?: (api: InMemoryApiAdapter) => void,
  name: string | null = "Sam Patel",
) {
  const api = new InMemoryApiAdapter();
  if (workout) api.clientFinishedWorkouts.set("s-1", workout);
  before?.(api);
  const editKey = useClientWorkoutEdit
    .getState()
    .begin({ clientId: "c-sam", ask: null, origin: "training" });
  mockParams = {
    id: "c-sam",
    sessionId: "s-1",
    editKey,
    ...(name ? { name } : {}),
  };
  const view = renderWithTheme(
    <AdapterProvider
      adapters={{
        api,
        auth: new InMemoryAuthAdapter(),
        storage: new InMemoryStorageAdapter(),
        health: new StubHealthAdapter(),
        notifications: new StubNotificationsAdapter(),
        netInfo: new InMemoryNetInfoAdapter(true),
      }}
    >
      <FinishedWorkoutContainer />
    </AdapterProvider>,
  );
  return { api, view, editKey };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFocus.length = 0;
  useClientWorkoutEdit.getState().reset();
});
afterEach(() => {
  backToEnglish();
});

describe("a finished workout (PER-262, C14g)", () => {
  it("shows the day, the totals, each exercise beside its plan and the note", async () => {
    const { view } = setup();
    expect(await view.findByText("Upper B")).toBeTruthy();
    expect(view.getByText("Sam Patel · Thu 22 Oct")).toBeTruthy();
    expect(view.getByLabelText("Lifted, 8.9 t")).toBeTruthy();
    expect(view.getByText("Planned 12, 12")).toBeTruthy();
    expect(
      view.getByText("Sam: “Elbow was sore, stopped early.”"),
    ).toBeTruthy();
    expect(view.getByTestId("finished-workout-legend")).toBeTruthy();
    expect(leftAfterGerman(view)).toEqual([]);
  });

  it("explains orange only when there is some", async () => {
    const { view } = setup(
      finishedWorkout({ exercises: [finishedExercise()] }),
    );
    await view.findByText("Upper B");
    expect(view.queryByTestId("finished-workout-legend")).toBeNull();
  });

  it("Change opens what the client has now, and steps aside once saved", async () => {
    const { view, editKey } = setup(
      finishedWorkout({ currentWorkoutId: "w-sam" }),
    );
    await view.findByText("Upper B");
    fireEvent.press(view.getByTestId("finished-workout-change"));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]/quick-edit",
      params: {
        id: "c-sam",
        editKey,
        name: "Sam Patel",
        workoutName: "Upper B",
        workoutId: "w-sam",
      },
    });
    useClientWorkoutEdit.getState().finish(editKey, {
      clientId: "c-sam",
      changeId: "ch",
      workoutId: "w-sam",
      workoutName: "Upper B",
      scope: "client",
      changes: [],
    });
    act(() => mockFocus.at(-1)!());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("stays when the coach comes back without saving", async () => {
    const { view } = setup();
    await view.findByText("Upper B");
    fireEvent.press(view.getByTestId("finished-workout-change"));
    act(() => mockFocus.at(-1)!());
    expect(mockRouter.back).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId("finished-workout-back"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("without a name, says 'Client' and still opens the workout it ran", async () => {
    const { view, editKey } = setup(
      finishedWorkout({ currentWorkoutId: null }),
      undefined,
      null,
    );
    await view.findByText("Upper B");
    expect(view.getByText("Client · Thu 22 Oct")).toBeTruthy();
    fireEvent.press(view.getByTestId("finished-workout-change"));
    expect(mockRouter.push.mock.calls[0]![0].params).toEqual({
      id: "c-sam",
      editKey,
      workoutName: "Upper B",
      workoutId: "w-ub",
    });
  });

  it("an answer that lands after leaving is ignored", async () => {
    const { view } = setup();
    view.unmount();
    await act(async () => {});
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("an empty workout off any plan has nothing to change", async () => {
    const { view } = setup(
      finishedWorkout({ workoutId: null, currentWorkoutId: null }),
    );
    await view.findByText("Upper B");
    expect(view.queryByTestId("finished-workout-change")).toBeNull();
  });

  it("not shared says so; a failure can be tried again", async () => {
    const refused = setup(finishedWorkout(), (a) => {
      a.clientWorkoutFailures = [
        {
          kind: "api",
          code: "forbidden",
          message: "",
          status: 403,
          serverCode: "not_shared",
        } as never,
      ];
    });
    await refused.view.findByTestId("finished-workout-problem");
    expect(refused.view.queryByTestId("finished-workout-retry")).toBeNull();
    refused.view.unmount();

    const { view } = setup(finishedWorkout(), (a) => {
      a.clientWorkoutFailures = [
        { kind: "api", code: "server", message: "", status: 500 } as never,
      ];
    });
    fireEvent.press(await view.findByTestId("finished-workout-retry"));
    expect(await view.findByText("Upper B")).toBeTruthy();
  });
});
