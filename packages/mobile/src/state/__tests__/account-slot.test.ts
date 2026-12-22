import AsyncStorage from "@react-native-async-storage/async-storage";
import { keptPartnerCode } from "../partner-code";
import { keptWorkoutUse } from "../workout-use";

const code = {
  code: "a".repeat(32),
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
};
const get = jest.spyOn(AsyncStorage, "getItem");
const holds = (value: unknown, userId = "u") =>
  get.mockResolvedValueOnce(JSON.stringify({ userId, value }));

describe("account slots", () => {
  it("gives a record back to its own account only", async () => {
    const set = jest.spyOn(AsyncStorage, "setItem");
    await keptPartnerCode.write("u", code);
    const [, raw] = set.mock.calls[0]!;
    get.mockResolvedValue(raw);
    expect(await keptPartnerCode.read("u")).toEqual(code);
    expect(await keptPartnerCode.read("v")).toBeNull();
    get.mockResolvedValue(null);
  });

  it("reads anything it can't use as nothing kept", async () => {
    for (const bad of [
      null,
      { code: code.code },
      { ...code, code: "short" },
      { ...code, expiresAt: "soon" },
      { ...code, expiresAt: "2026-01-01T00:00:00Z" },
    ]) {
      holds(bad);
      expect(await keptPartnerCode.read("u")).toBeNull();
    }
    for (const bad of [
      null,
      { syncedAt: "x" },
      { syncedAt: "x", counts: {} },
      { syncedAt: "x", counts: {}, moreIds: null },
    ]) {
      holds(bad);
      expect(await keptWorkoutUse.read("u")).toBeNull();
    }
    get.mockResolvedValueOnce("{not json");
    expect(await keptPartnerCode.read("u")).toBeNull();
  });

  it("never throws when the phone's storage fails", async () => {
    const down = new Error("disk full");
    get.mockRejectedValueOnce(down);
    jest.spyOn(AsyncStorage, "setItem").mockRejectedValueOnce(down);
    jest.spyOn(AsyncStorage, "removeItem").mockRejectedValueOnce(down);
    expect(await keptPartnerCode.read("u")).toBeNull();
    await expect(keptPartnerCode.write("u", code)).resolves.toBeUndefined();
    await expect(keptPartnerCode.clear()).resolves.toBeUndefined();
  });
});
