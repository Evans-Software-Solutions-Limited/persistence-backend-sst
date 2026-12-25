import AsyncStorage from "@react-native-async-storage/async-storage";
import { clientWorkout } from "@/domain/models/__tests__/clientWorkoutFixtures";
import { draftOf } from "@/domain/services/clientWorkoutDraft.service";
import {
  keptClientWorkouts,
  type KeptClientWorkout,
  workoutIds,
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

  it("is found whichever programme brings the workout next", async () => {
    const before = kept("sam", "w-ub");
    await keptClientWorkouts.keep("coach", before);
    // Since then: their own version, and another programme's turn.
    const now = kept("sam", "w-new").read;
    now.programme = {
      programmeId: "p-2",
      programmeAssignmentId: "pa-2",
      name: "Cut",
    };
    expect(
      await keptClientWorkouts.read("coach", "sam", workoutIds(now)),
    ).toEqual(before);
  });

  it("the id it was opened with only helps find it, never replaces or drops it", async () => {
    // Went back from w-old to the Library copy, then edited that.
    const live = { ...kept("sam", "w-ub"), openedId: "w-old" };
    await keptClientWorkouts.keep("coach", live);
    const find = (userId: string, clientId: string, id: string) =>
      keptClientWorkouts.read(userId, clientId, [id]);
    expect((await find("coach", "sam", "w-old"))?.read.workout.id).toBe("w-ub");
    expect(await find("coach", "jade", "w-old")).toBeNull();
    expect(await find("other", "sam", "w-old")).toBeNull();

    await keptClientWorkouts.drop("coach", "sam", ["w-old"]);
    expect(await find("coach", "sam", "w-ub")).not.toBeNull();

    // One made on w-old itself, its Library copy deleted: both stay, and each
    // id gives its own.
    const old = kept("sam", "w-old");
    old.read.library = null;
    await keptClientWorkouts.keep("coach", old);
    expect((await find("coach", "sam", "w-old"))?.read.workout.id).toBe(
      "w-old",
    );
    expect((await find("coach", "sam", "w-ub"))?.read.workout.id).toBe("w-ub");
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

  it("one that fails doesn't stop the next", async () => {
    await keptClientWorkouts.keep("coach", kept("sam"));
    await expect(
      keptClientWorkouts.keep("coach", { clientId: "sam" } as never),
    ).rejects.toThrow();
    expect(
      await keptClientWorkouts.read("coach", "sam", ["w-sam"]),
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
