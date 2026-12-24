import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  appStoreRelease,
  forgetAppStoreRelease,
  parseLookup,
} from "../appStoreRelease";
import { lookup } from "./lookup.fixture";

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-12-24T12:00:00Z");
const release = {
  version: "1.4.0",
  minimumOs: "16.4",
  releasedAt: Date.parse("2026-12-20T08:00:00Z"),
};
const answer = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "text/javascript; charset=utf-8" },
  });
const apple = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", apple);
  apple.mockReset().mockImplementation(async () => answer(lookup()));
  forgetAppStoreRelease();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("reads the live version, its minimum iOS and its release date", () => {
  expect(parseLookup(lookup())).toEqual(release);
});

it.each<[string, unknown]>([
  ["nothing", null],
  ["text", "<html>"],
  ["no app", { resultCount: 0, results: [] }],
  ["no results", { resultCount: 1 }],
  ["an empty result", { results: [null] }],
  ["two apps", { results: [...lookup().results, ...lookup().results] }],
  ["another app", lookup({ trackId: 1 })],
  ["another bundle", lookup({ bundleId: "com.example.other" })],
  ["a two-part version", lookup({ version: "1.4" })],
  ["a version with text", lookup({ version: "1.4.0 beta" })],
  ["a leading zero", lookup({ version: "01.4.0" })],
  ["a missing version", lookup({ version: undefined })],
  ["a missing minimum iOS", lookup({ minimumOsVersion: undefined })],
  ["a malformed minimum iOS", lookup({ minimumOsVersion: "iOS 16" })],
  ["a missing date", lookup({ currentVersionReleaseDate: undefined })],
  ["a malformed date", lookup({ currentVersionReleaseDate: "yesterday" })],
])("refuses %s", (_, body) => {
  expect(parseLookup(body)).toBeNull();
});

it("asks Apple for this app once an hour, with a time limit", async () => {
  expect(await appStoreRelease()).toEqual(release);
  vi.setSystemTime(NOW + HOUR - 1);
  expect(await appStoreRelease()).toEqual(release);
  expect(apple).toHaveBeenCalledTimes(1);
  const [url, init] = apple.mock.calls[0]!;
  expect(url).toMatch(/^https:\/\/itunes\.apple\.com\/lookup\?id=6755091280\b/);
  expect(init?.signal).toBeInstanceOf(AbortSignal);
  vi.setSystemTime(NOW + HOUR);
  await appStoreRelease();
  expect(apple).toHaveBeenCalledTimes(2);
});

it("gives up on a slow Apple in under a second", async () => {
  apple.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () =>
          reject(init!.signal!.reason),
        );
      }),
  );
  const started = performance.now();
  expect(await appStoreRelease()).toBeNull();
  expect(performance.now() - started).toBeLessThan(1500);
});

it.each<[string, () => Promise<Response>]>([
  ["unreachable", () => Promise.reject(new TypeError("fetch failed"))],
  ["failing", async () => answer(lookup(), 503)],
  ["not sending JSON", async () => answer("<html>")],
  ["sending nonsense", async () => answer({ results: "?" })],
])(
  "answers null when Apple is %s, and tries again in 5 minutes",
  async (_, reply) => {
    apple.mockImplementationOnce(reply);
    expect(await appStoreRelease()).toBeNull();
    vi.setSystemTime(NOW + 5 * 60 * 1000 - 1);
    expect(await appStoreRelease()).toBeNull();
    expect(apple).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + 5 * 60 * 1000);
    expect(await appStoreRelease()).toEqual(release);
  },
);
