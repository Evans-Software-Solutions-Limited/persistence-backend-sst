import { Text } from "react-native";
import { act } from "@testing-library/react-native";
import type { Workout } from "@/domain/models/workout";
import { chatHarness, ME } from "@/ui/containers/__tests__/chatTestKit";
import { useExerciseNameOf } from "../useExerciseNameOf";
import { useWorkoutExercises } from "../useWorkoutExercises";

const workout = (id: string, exercises: [string, string][]) =>
  ({
    id,
    name: id,
    exercises: exercises.map(([exerciseId, name], sortOrder) => ({
      id: `${id}-${sortOrder}`,
      exerciseId,
      sortOrder,
      exercise: { id: exerciseId, name },
    })),
  }) as unknown as Workout;

const IDS = ["new", "saved", "gone"];
function Probe({ enabled = true }: { enabled?: boolean }) {
  const byId = useWorkoutExercises(IDS, enabled);
  const nameOf = useExerciseNameOf();
  return (
    <Text testID="out">
      {JSON.stringify([...byId].map(([id, e]) => [id, e.map((x) => x.name)]))}
      {String(nameOf("e1"))}
    </Text>
  );
}
const shown = (v: ReturnType<ReturnType<typeof chatHarness>["render"]>) =>
  (v.getByTestId("out").props.children as string[]).join(" ");

describe("useWorkoutExercises", () => {
  const setup = () => {
    const h = chatHarness();
    h.api.workouts = [
      workout("new", [
        ["e1", "Row"],
        ["e1", "Row"],
        ["e2", "Dip"],
      ]),
    ];
    h.storage.cacheWorkoutDetail(ME, workout("saved", [["e3", "Squat"]]));
    return h;
  };

  it("reads what the phone doesn't have, keeps it, and leaves out what can't be read", async () => {
    const h = setup();
    h.storage.cacheExercises([{ id: "e1", name: "Rudern" } as never]);
    const read = jest.spyOn(h.api, "getWorkout");
    const v = h.render(<Probe />);
    await act(async () => {});
    await act(async () => {});
    expect(shown(v)).toBe('[["new",["Row","Dip"]],["saved",["Squat"]]] Rudern');
    expect(read.mock.calls.map(([id]) => id)).toEqual(["new", "gone"]);
    expect(h.storage.getCachedWorkoutDetail(ME, "new")).not.toBeNull();
  });

  it("reads nothing until it's asked to", async () => {
    const h = setup();
    const read = jest.spyOn(h.api, "getWorkout");
    const v = h.render(<Probe enabled={false} />);
    await act(async () => {});
    expect(shown(v)).toBe("[] undefined");
    expect(read).not.toHaveBeenCalled();
  });
});
