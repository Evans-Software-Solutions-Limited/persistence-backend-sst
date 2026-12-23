import { APP_AREAS } from "../src/areas";
import { type BuiltChunk, bundledTextProblems } from "./bundledText";

const text = (language: string, ...areas: readonly string[]) =>
  areas.map(
    (area) => `/repo/packages/i18n/catalogues/${language}/${area}.json`,
  );
const chunk = (
  fileName: string,
  moduleIds: string[],
  over: Partial<BuiltChunk> = {},
): BuiltChunk => ({
  fileName,
  isEntry: false,
  imports: [],
  moduleIds,
  ...over,
});
const page = (...more: string[]) =>
  chunk("index.js", [...text("en", ...APP_AREAS.web), ...more], {
    isEntry: true,
  });
const coach = (...more: string[]) =>
  chunk("CoachApp.js", [...text("en", ...APP_AREAS.webCoach), ...more], {
    imports: ["index.js", "lib.js"],
  });
const german = chunk("web.de.js", [
  "/repo/packages/i18n/src/text/web.de.ts",
  ...text("de", ...APP_AREAS.web),
]);

it("passes English pages with German in its own file", () => {
  expect(bundledTextProblems([page(), coach(), german])).toEqual([]);
});

it("names text that comes along unasked", () => {
  expect(
    bundledTextProblems([
      page("/repo/packages/i18n/reviewed/de/common.json"),
      coach(...text("en", "train")),
      chunk("lib.js", text("de", "common")),
      german,
    ]),
  ).toEqual([
    "reviewed/de/common.json is for the tools, and is in index.js",
    "catalogues/en/train.json isn't web text, and is in CoachApp.js",
    "reviewed/de/common.json is for the tools, and is in CoachApp.js",
    "catalogues/de/common.json comes with CoachApp.js",
    "catalogues/de/common.json comes with lib.js",
  ]);
});

it("keeps the coach's text off the public pages, and notices it missing", () => {
  expect(bundledTextProblems([page(...text("en", "webCoach"))])).toEqual([
    "catalogues/en/webCoach.json comes with every page (index.js)",
    "catalogues/en/webCoachTools.json isn't in any file",
    "catalogues/en/errors.json isn't in any file",
    "catalogues/en/reference.json isn't in any file",
  ]);
});
