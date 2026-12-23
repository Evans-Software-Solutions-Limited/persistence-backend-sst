import {
  type Language,
  currentLanguage,
  loadLanguage,
  onLanguageChange,
  setCurrentLanguage,
  translator,
} from "@persistence/i18n";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// Not for apps to call, so the package does not export it.
import { downloadWhenLoaded } from "../../../../i18n/src/translate";
import { loadCoachLanguage, showLanguage } from "../language";

/**
 * Someone picks German, then opens the coach workspace before the German has
 * arrived. The real loader runs here; only the downloads are stand-ins.
 */
const text = (key: string) =>
  (translator("de") as unknown as (key: string) => string)(key);

function download(area: "train" | "fuel", key: string) {
  let arrive = () => {};
  let fail = () => {};
  const arrived = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    fail = () => reject(new Error("offline"));
  });
  const part = { [area]: { [key]: "Da" } };
  // Asked again after a failure, it works.
  const fetch = vi
    .fn(async () => part)
    .mockImplementationOnce(() => arrived.then(() => part));
  return { arrive, fail, fetch };
}
/** Lets everything that is ready run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Every language the page showed, and whether the coach text was there. */
let shown: { language: Language; coachText: boolean }[];
let run = 0;
let stop = () => {};

async function openCoachWhileGermanLoads() {
  const [pageKey, coachKey] = [`page${++run}`, `coach${run}`];
  const page = download("train", pageKey);
  const coach = download("fuel", coachKey);
  stop = onLanguageChange(() =>
    shown.push({
      language: currentLanguage(),
      coachText: text(`fuel:${coachKey}`) === "Da",
    }),
  );
  downloadWhenLoaded("de", page.fetch);
  const german = showLanguage("de");
  downloadWhenLoaded("de", coach.fetch);
  await loadCoachLanguage();
  return { page, coach, german };
}

beforeEach(async () => {
  shown = [];
  localStorage.clear();
  vi.stubEnv("VITE_SHOW_UNRELEASED_LANGUAGES", "1");
  await loadLanguage("de");
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setCurrentLanguage("en");
  document.documentElement.lang = "en";
});

it.each(["page", "coach"] as const)(
  "turns German only with the coach text there, when the %s text is first",
  async (first) => {
    const { page, coach, german } = await openCoachWhileGermanLoads();
    (first === "page" ? page : coach).arrive();
    await settle();
    expect(currentLanguage()).toBe("en");
    (first === "page" ? coach : page).arrive();
    expect(await german).toBe(true);
    expect(shown).toEqual([{ language: "de", coachText: true }]);
  },
);

it("stays in English when the coach text can't be fetched", async () => {
  const { page, coach, german } = await openCoachWhileGermanLoads();
  coach.fail();
  page.arrive();
  expect(await german).toBe(false);
  expect(coach.fetch).toHaveBeenCalledTimes(1);
  expect(shown).toEqual([]);
});

it("stays in English when the coach text takes too long", async () => {
  vi.useFakeTimers();
  const { page, coach, german } = await openCoachWhileGermanLoads();
  page.arrive();
  await vi.advanceTimersByTimeAsync(5000);
  expect(await german).toBe(false);
  coach.arrive();
  await vi.advanceTimersByTimeAsync(0);
  expect(shown).toEqual([]);
});

it("stays in English when switched back before the German arrives", async () => {
  const { page, coach, german } = await openCoachWhileGermanLoads();
  await showLanguage("en");
  page.arrive();
  coach.arrive();
  await german;
  expect(shown).toEqual([]);
  expect(localStorage.getItem("persistence.language")).toBe("en");
});
