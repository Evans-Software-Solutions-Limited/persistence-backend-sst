import { beforeEach, expect, it, vi } from "vitest";
import { APP_AREAS, NAMESPACES } from "./areas";
import { catalogues } from "./catalogues";
import { flatten } from "./checks";

type Say = (key: string) => string;
beforeEach(() => vi.resetModules());

/** The areas a language shows text for, out of those that have any. */
async function shown(language: "en" | "de") {
  const { translator } = await import("./translate");
  const say = translator(language) as unknown as Say;
  return NAMESPACES.filter((area) => {
    const other = new Map(
      flatten(catalogues[language === "en" ? "de" : "en"][area]),
    );
    // One that reads differently in the two languages.
    const [key, text] =
      flatten(catalogues[language][area]).find(
        ([k, value]) => other.get(k) !== value,
      ) ?? [];
    return key !== undefined && say(`${area}:${key}`) === text;
  });
}
const withText = (areas: readonly string[]) =>
  NAMESPACES.filter(
    (area) => areas.includes(area) && flatten(catalogues.en[area]).length > 0,
  );

it("the web has its own areas, and German only once fetched", async () => {
  await import("./web");
  expect(await shown("en")).toEqual(withText(APP_AREAS.web));
  expect(await shown("de")).toEqual([]);
  const { loadLanguage } = await import("./translate");
  await loadLanguage("de");
  expect(await shown("de")).toEqual(withText(APP_AREAS.web));

  await import("./webCoach");
  await loadLanguage("de");
  const both = withText([...APP_AREAS.web, ...APP_AREAS.webCoach]);
  expect(await shown("en")).toEqual(both);
  expect(await shown("de")).toEqual(both);
});

it("the app reads German the first time it is used, without waiting", async () => {
  await import("./mobile");
  const { translator } = await import("./translate");
  expect(translator("en")("close")).toBe("Close");
  expect(translator("de")("close")).toBe("Schließen");
  expect(await shown("de")).toEqual(withText(APP_AREAS.mobile));
});

it("the server has every language, for its own areas only", async () => {
  await import("./server");
  expect(await shown("en")).toEqual(withText(APP_AREAS.server));
  expect(await shown("de")).toEqual(withText(APP_AREAS.server));
});
