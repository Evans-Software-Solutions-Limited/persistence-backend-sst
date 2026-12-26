import { expect, it } from "vitest";
import { iosVersionOf } from "../phoneOs";
import { atLeast } from "../versions";

const from = (headers: Record<string, string>) =>
  iosVersionOf(new Headers(headers));
const agent = (darwin: string) => ({
  "user-agent": `Persistence/212 CFNetwork/1408.0.4 Darwin/${darwin}`,
});

it.each(["16.4", "18.6.2", "26"])("takes iOS %s from the app", (version) => {
  expect(from({ "x-app-platform": "ios", "x-os-version": version })).toBe(
    version,
  );
});

it.each<[string, Record<string, string>]>([
  ["Android", { "x-app-platform": "android", "x-os-version": "36" }],
  ["no version", { "x-app-platform": "ios" }],
  ["a malformed version", { "x-app-platform": "ios", "x-os-version": "18.x" }],
  ["an oversized version", { "x-app-platform": "ios", "x-os-version": "1e9" }],
])("doesn't guess for %s, even beside an iPhone User-Agent", (_, headers) => {
  expect(from({ ...headers, ...agent("24.5.0") })).toBeNull();
});

it.each([
  ["22.3.0", "16.3"],
  ["22.4.0", "16.4"],
  ["22.6.0", "16.6"],
  ["23.0.0", "17.0"],
  ["24.5.0", "18.5"],
  ["25.1.0", "26.1"],
  ["27.0.0", "27.0"],
])("reads Darwin %s from versions before 1.4.0 as iOS %s", (darwin, ios) => {
  expect(from(agent(darwin))).toBe(ios);
});

it.each([
  ["iOS 15", agent("21.6.0")["user-agent"]],
  ["an unlisted kernel", agent("26.0.0")["user-agent"]],
  ["Android", "okhttp/4.12.0"],
  ["a browser", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)"],
  ["Darwin without CFNetwork", "curl/8.7.1 (Darwin/24.5.0)"],
])("leaves %s unknown", (_, userAgent) => {
  expect(from({ "user-agent": userAgent })).toBeNull();
});

it("leaves a request with no headers unknown", () => {
  expect(from({})).toBeNull();
});

it("compares versions by number, counting missing parts as 0", () => {
  expect(atLeast("16.4", "16.4.0")).toBe(true);
  expect(atLeast("26", "16.4")).toBe(true);
  expect(atLeast("16.10", "16.4")).toBe(true);
  expect(atLeast("16", "16.4")).toBe(false);
  expect(atLeast("1.3.0", "1.4.0")).toBe(false);
});
