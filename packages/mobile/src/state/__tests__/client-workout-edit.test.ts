import { useClientWorkoutEdit } from "../client-workout-edit";

const result = {
  clientId: "c",
  changeId: "ch",
  workoutId: "w",
  workoutName: "W",
  scope: "client" as const,
  changes: [],
};
const store = () => useClientWorkoutEdit.getState();

describe("client workout hand-off (PER-262)", () => {
  beforeEach(() => store().reset());
  const begin = () =>
    store().begin({ clientId: "c", ask: null, origin: "messages" });

  it("gives the opener the result once, then forgets the visit", () => {
    const key = begin();
    const other = begin();
    expect(key).not.toBe(other);
    store().finish(key, result);
    expect(store().takeResult(key)).toEqual(result);
    expect(store().takeResult(key)).toBeNull();
    expect(Object.keys(store().contexts)).toEqual([other]);
  });

  it("forgets the client's words when nothing was saved", () => {
    const key = begin();
    expect(store().takeResult(key)).toBeNull();
    expect(store().contexts).toEqual({});
  });
});
