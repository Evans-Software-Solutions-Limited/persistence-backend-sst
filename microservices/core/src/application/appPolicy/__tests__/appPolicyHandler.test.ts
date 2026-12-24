import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appPolicyHandler } from "../appPolicyHandler";
import { forgetAppStoreRelease } from "../appStoreRelease";
import { lookup } from "./lookup.fixture";
afterEach(() => vi.unstubAllEnvs());
it("publishes the release floor without authentication or Together activation", async () => {
  vi.stubEnv("APP_MIN_IOS_VERSION", "");
  vi.stubEnv("APP_MIN_ANDROID_VERSION", "");
  vi.stubEnv("TOGETHER_ENABLED", "false");
  const r = await appPolicyHandler.handle(
    new Request("http://localhost/app-policy"),
  );
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("no-store");
  expect(await r.json()).toEqual({
    iosMinimumVersion: "1.1.3",
    androidMinimumVersion: "1.1.3",
  });
});
it("supports independent platform rollout floors", async () => {
  vi.stubEnv("APP_MIN_IOS_VERSION", "1.2.0");
  vi.stubEnv("APP_MIN_ANDROID_VERSION", "2.0.1");
  expect(
    await (
      await appPolicyHandler.handle(new Request("http://localhost/app-policy"))
    ).json(),
  ).toEqual({ iosMinimumVersion: "1.2.0", androidMinimumVersion: "2.0.1" });
});
it.each([
  ["bad", "1.1.3"],
  ["1.1.3", "1.2"],
  ["01.2.3", "1.2.3"],
])("rejects malformed operator policy %s/%s", async (ios, android) => {
  vi.stubEnv("APP_MIN_IOS_VERSION", ios);
  vi.stubEnv("APP_MIN_ANDROID_VERSION", android);
  const r = await appPolicyHandler.handle(
    new Request("http://localhost/app-policy"),
  );
  expect(r.status).toBe(503);
  expect(await r.json()).toEqual({
    error: "App version policy is unavailable",
  });
});

describe("iPhones and the App Store (PER-164)", () => {
  const apple = vi.fn<typeof fetch>();
  const NOW = Date.parse("2026-12-24T12:00:00Z");
  const HOUR = 60 * 60 * 1000;
  const iPhone = (version: string) => ({
    "x-app-platform": "ios",
    "x-os-version": version,
  });
  /** 1.3.0 and earlier: only iOS's own User-Agent. */
  const olderApp = (darwin: string) => ({
    "user-agent": `Persistence/212 CFNetwork/1408.0.4 Darwin/${darwin}`,
  });
  const ask = async (headers: Record<string, string> = {}) => {
    const r = await appPolicyHandler.handle(
      new Request("http://localhost/app-policy", { headers }),
    );
    expect(r.status).toBe(200);
    const body = (await r.json()) as Record<string, string>;
    expect(Object.keys(body).sort()).toEqual([
      "androidMinimumVersion",
      "iosMinimumVersion",
    ]);
    return body;
  };
  const minimum = async (headers?: Record<string, string>) =>
    (await ask(headers)).iosMinimumVersion;
  const live = (over: Record<string, unknown> = {}) =>
    apple.mockImplementation(async () => Response.json(lookup(over)));

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", apple);
    apple.mockReset();
    live();
    forgetAppStoreRelease();
    vi.stubEnv("APP_MIN_IOS_VERSION", "1.1.3");
    vi.stubEnv("APP_MIN_ANDROID_VERSION", "1.2.0");
    vi.stubEnv("APP_MIN_IOS_FROM_APP_STORE", "1");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("requires the live version of phones that can install it, new app or old", async () => {
    expect(await ask(iPhone("16.4"))).toEqual({
      iosMinimumVersion: "1.4.0",
      androidMinimumVersion: "1.2.0",
    });
    expect(await minimum(iPhone("26.1"))).toBe("1.4.0");
    expect(await minimum(olderApp("22.4.0"))).toBe("1.4.0");
    expect(await minimum(olderApp("24.5.0"))).toBe("1.4.0");
  });

  it("never asks a phone for a version it can't install", async () => {
    for (const phone of [
      iPhone("15.8.5"),
      iPhone("16.3.1"),
      olderApp("21.6.0"),
      olderApp("22.3.0"),
      {},
    ])
      expect(await minimum(phone)).toBe("1.1.3");
    live({ version: "2.0.0", minimumOsVersion: "18.0" });
    forgetAppStoreRelease();
    expect(await minimum(iPhone("17.7"))).toBe("1.1.3");
    expect(await minimum(iPhone("18.0"))).toBe("2.0.0");
    // Nor on Apple's word alone.
    live({ version: "1.4.0", minimumOsVersion: "15.1" });
    forgetAppStoreRelease();
    expect(await minimum(iPhone("15.8.5"))).toBe("1.1.3");
  });

  it("applies the same check to APP_MIN_IOS_VERSION above 1.3.0", async () => {
    for (const on of ["1", ""]) {
      vi.stubEnv("APP_MIN_IOS_FROM_APP_STORE", on);
      vi.stubEnv("APP_MIN_IOS_VERSION", "1.5.0");
      expect(await minimum(iPhone("16.4"))).toBe("1.5.0");
      expect(await minimum(iPhone("15.8.5"))).toBe("1.3.0");
      expect(await minimum(olderApp("21.6.0"))).toBe("1.3.0");
      expect(await minimum()).toBe("1.3.0");
      vi.stubEnv("APP_MIN_IOS_VERSION", "1.3.0");
      vi.stubEnv("APP_MIN_IOS_FROM_APP_STORE", "");
      expect(await minimum(iPhone("15.8.5"))).toBe("1.3.0");
    }
  });

  it("waits until the release is more than 24 hours old", async () => {
    const released = (ago: number) =>
      live({ currentVersionReleaseDate: new Date(NOW - ago).toISOString() });
    released(24 * HOUR);
    expect(await minimum(iPhone("18.0"))).toBe("1.1.3");
    // The kept answer comes of age without asking Apple again.
    vi.setSystemTime(NOW + 1);
    expect(await minimum(iPhone("18.0"))).toBe("1.4.0");
    expect(apple).toHaveBeenCalledTimes(1);
    released(-HOUR);
    forgetAppStoreRelease();
    expect(await minimum(iPhone("18.0"))).toBe("1.1.3");
  });

  it("keeps the higher of the two", async () => {
    live({ version: "1.3.0", minimumOsVersion: "15.1" });
    vi.stubEnv("APP_MIN_IOS_VERSION", "1.3.1");
    expect(await minimum(iPhone("18.0"))).toBe("1.3.1");
  });

  it("answers from the variable when Apple can't", async () => {
    apple.mockRejectedValue(new TypeError("fetch failed"));
    vi.stubEnv("APP_MIN_IOS_VERSION", "1.2.0");
    expect(await minimum(iPhone("18.0"))).toBe("1.2.0");
  });

  it("never asks Apple when switched off, or for Android and unknown phones", async () => {
    await minimum({ "x-app-platform": "android", "x-os-version": "36" });
    await minimum({ "user-agent": "okhttp/4.12.0" });
    vi.stubEnv("APP_MIN_IOS_FROM_APP_STORE", "");
    expect(await minimum(iPhone("18.0"))).toBe("1.1.3");
    expect(apple).not.toHaveBeenCalled();
  });
});
