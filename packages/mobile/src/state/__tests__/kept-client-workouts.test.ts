import AsyncStorage from "@react-native-async-storage/async-storage";
import { clientWorkout } from "@/domain/models/__tests__/clientWorkoutFixtures";
import { draftOf } from "@/domain/services/clientWorkoutDraft.service";
import {
  keptClientWorkouts,
  type KeptClientWorkout,
} from "../kept-client-workouts";

const disk = new Map<string, string>();
const kept = (clientId: string, id = "w-sam"): KeptClientWorkout => {
  const read = clientWorkout();
  return {
    clientId,
    read: { ...read, workout: { ...read.workout, id } },
    week: 6,
    exercises: draftOf(read.workout),
  };
};

beforeEach(() => {
  disk.clear();
  jest
    .spyOn(AsyncStorage, "getItem")
    .mockImplementation(async (k) => disk.get(k) ?? null);
  jest.spyOn(AsyncStorage, "setItem").mockImplementation(async (k, v) => {
    disk.set(k, v);
  });
  jest.spyOn(AsyncStorage, "removeItem").mockImplementation(async (k) => {
    disk.delete(k);
  });
});

describe("changes kept offline (PER-262)", () => {
  it("found by the client's version or the Library copy, for its own account", async () => {
    await keptClientWorkouts.keep("coach", kept("sam"));
    expect(await keptClientWorkouts.read("coach", "sam", ["w-sam"])).toEqual(
      kept("sam"),
    );
    expect(
      await keptClientWorkouts.read("coach", "sam", ["w-ub"]),
    ).not.toBeNull();
    expect(await keptClientWorkouts.read("coach", "jade", ["w-ub"])).toBeNull();
    expect(await keptClientWorkouts.read("other", "sam", ["w-ub"])).toBeNull();
  });

  it("two kept at once both survive; dropping one leaves the other", async () => {
    await Promise.all([
      keptClientWorkouts.keep("coach", kept("sam")),
      keptClientWorkouts.keep("coach", kept("jade")),
    ]);
    await keptClientWorkouts.drop("coach", "sam", ["w-sam"]);
    expect(await keptClientWorkouts.read("coach", "sam", ["w-sam"])).toBeNull();
    expect(
      await keptClientWorkouts.read("coach", "jade", ["w-sam"]),
    ).not.toBeNull();
    await keptClientWorkouts.clear();
    expect(disk.size).toBe(0);
  });

  it("keeps the latest 20, one per workout", async () => {
    for (let i = 0; i < 21; i++)
      await keptClientWorkouts.keep("coach", kept(`c${i}`));
    await keptClientWorkouts.keep("coach", { ...kept("c20"), week: 7 });
    expect(await keptClientWorkouts.read("coach", "c0", ["w-sam"])).toBeNull();
    expect(
      (await keptClientWorkouts.read("coach", "c20", ["w-sam"]))?.week,
    ).toBe(7);
    expect(
      await keptClientWorkouts.read("coach", "c1", ["w-sam"]),
    ).not.toBeNull();
  });

  it("reads anything it can't use as nothing kept", async () => {
    await keptClientWorkouts.keep("coach", { clientId: "sam" } as never);
    expect(await keptClientWorkouts.read("coach", "sam", ["w-sam"])).toBeNull();
    const [key] = [...disk.keys()];
    disk.set(key!, JSON.stringify({ userId: "coach", value: "x" }));
    expect(await keptClientWorkouts.read("coach", "sam", ["w-sam"])).toBeNull();
  });
});
