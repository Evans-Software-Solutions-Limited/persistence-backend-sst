import { clientWorkout } from "@/domain/models/__tests__/clientWorkoutFixtures";
import { draftOf } from "@/domain/services/clientWorkoutDraft.service";
import {
  applyWorkoutErrors,
  clientWorkoutResolver,
  type ClientWorkoutValues,
} from "../clientWorkoutForm";

const exercises = draftOf(clientWorkout().workout);
const values = (
  over: Partial<ClientWorkoutValues> = {},
): ClientWorkoutValues => ({
  exercises,
  scope: "client",
  alsoSwap: [],
  ...over,
});
const errors = async (v: ClientWorkoutValues) =>
  JSON.stringify(
    (
      await clientWorkoutResolver(v, undefined, {
        fields: {},
        shouldUseNativeValidation: false,
      } as never)
    ).errors,
  );

describe("the client workout form (PER-262)", () => {
  it("takes a workout as it was read", async () => {
    expect(await errors(values())).toBe("{}");
  });

  it("holds the API's limits", async () => {
    const [first, ...rest] = exercises;
    const bad = (over: object) =>
      errors(values({ exercises: [{ ...first!, ...over }, ...rest] }));
    expect(await bad({ sets: [{ min: 0, max: 101 }] })).toContain("1");
    expect(await bad({ sets: [] })).not.toBe("{}");
    expect(await bad({ exerciseId: "" })).toContain("exercise");
    expect(await bad({ note: "x".repeat(2001) })).not.toBe("{}");
    expect(await errors(values({ exercises: [] }))).not.toBe("{}");
  });

  it("puts a 422 on the exercise it names, and nowhere otherwise", () => {
    const setError = jest.fn();
    const apply = (e: object) =>
      applyWorkoutErrors({ status: 422, ...e } as never, exercises, setError);
    expect(apply({ serverCode: "invalid_reps_range", index: 1 })).toBe(true);
    expect(setError).toHaveBeenLastCalledWith(
      "exercises.1.exerciseId",
      expect.objectContaining({ type: "server" }),
    );
    expect(
      apply({ serverCode: "exercise_not_found", exerciseIds: ["ex-plank"] }),
    ).toBe(true);
    expect(setError.mock.calls[1]![0]).toBe("exercises.2.exerciseId");
    setError.mockClear();
    expect(apply({ serverCode: "invalid_reps_range", index: 9 })).toBe(false);
    expect(apply({ serverCode: "exercise_not_found" })).toBe(false);
    expect(apply({ serverCode: "no_changes" })).toBe(false);
    expect(apply({ status: 500 })).toBe(false);
    expect(setError).not.toHaveBeenCalled();
  });
});
