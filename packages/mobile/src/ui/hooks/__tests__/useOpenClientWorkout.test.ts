import { act, renderHook } from "@testing-library/react-native";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import {
  clientSessionHref,
  useOpenClientWorkout,
} from "../useOpenClientWorkout";

const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  mockRouter.push.mockClear();
  useClientWorkoutEdit.getState().reset();
});

describe("useOpenClientWorkout (PER-262)", () => {
  it("opens the client's next workout when none is named, keeping their words out of the route", () => {
    const { result } = renderHook(() => useOpenClientWorkout());
    let key = "";
    act(() => {
      key = result.current.openWorkout({
        clientId: "c-sam",
        clientName: null,
        origin: "messages",
        ask: { kind: "message", text: "My elbow hurts" },
      });
    });
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: "/(app)/clients/[id]/quick-edit",
      params: { id: "c-sam", editKey: key },
    });
    expect(useClientWorkoutEdit.getState().contexts[key]).toMatchObject({
      origin: "messages",
      ask: { text: "My elbow hurts" },
    });
  });

  it("opens a finished workout, from Training unless told, and carries a visit on", () => {
    const { result } = renderHook(() => useOpenClientWorkout());
    let key = "";
    act(() => {
      key = result.current.openFinished({
        clientId: "c-sam",
        clientName: "Sam Patel",
        sessionId: "s-1",
      });
    });
    expect(mockRouter.push).toHaveBeenLastCalledWith({
      pathname: "/(app)/clients/[id]/finished/[sessionId]",
      params: {
        id: "c-sam",
        sessionId: "s-1",
        editKey: key,
        name: "Sam Patel",
      },
    });
    expect(useClientWorkoutEdit.getState().contexts[key]).toMatchObject({
      origin: "training",
      ask: null,
    });
    act(() => {
      expect(
        result.current.openFinished({
          clientId: "c-sam",
          clientName: null,
          sessionId: "s-2",
          key,
        }),
      ).toBe(key);
    });
  });

  it("a session has initials even without a name", () => {
    const params = (clientName: string | null) =>
      (
        clientSessionHref({
          workoutId: "w",
          clientId: "c",
          clientName,
        }) as { params: Record<string, string> }
      ).params;
    expect(params("Sam Patel").clientInitials).toBe("SP");
    expect(params(null)).toMatchObject({
      clientName: "",
      clientInitials: "?",
    });
  });
});
