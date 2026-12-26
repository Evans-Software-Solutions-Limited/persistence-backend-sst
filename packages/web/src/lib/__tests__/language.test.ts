import { afterEach, beforeEach, expect, it, vi } from "vitest";

const loadLanguage = vi.hoisted(() => vi.fn());
vi.mock("@persistence/i18n", async (original) => ({
  ...(await original<object>()),
  loadLanguage,
}));

import { currentLanguage, setCurrentLanguage } from "@persistence/i18n";
import {
  followAccountLanguage,
  loadCoachLanguage,
  restoreLanguage,
  showLanguage,
} from "../language";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

beforeEach(() => {
  localStorage.clear();
  setCurrentLanguage("en");
  vi.stubEnv("VITE_SHOW_UNRELEASED_LANGUAGES", "1");
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["de-DE"]);
  loadLanguage.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  setCurrentLanguage("en");
  document.documentElement.lang = "en";
});

it("waits for German before the first paint", async () => {
  let arrive = () => {};
  loadLanguage.mockReturnValue(new Promise<void>((r) => (arrive = r)));
  const painted = vi.fn();
  const ready = restoreLanguage().then(painted);
  await Promise.resolve();
  expect(painted).not.toHaveBeenCalled();
  arrive();
  await ready;
  expect(currentLanguage()).toBe("de");
  expect(document.documentElement.lang).toBe("de");
});

it("opens in English when German can't be fetched", async () => {
  loadLanguage.mockRejectedValue(new Error("offline"));
  await restoreLanguage();
  expect(currentLanguage()).toBe("en");
  expect(document.documentElement.lang).toBe("en");
});

it("opens in English when German takes too long", async () => {
  vi.useFakeTimers();
  loadLanguage.mockReturnValue(new Promise(() => {}));
  const ready = restoreLanguage();
  await vi.advanceTimersByTimeAsync(5000);
  await ready;
  expect(currentLanguage()).toBe("en");
});

it("never fetches German while it is hidden", async () => {
  vi.stubEnv("VITE_SHOW_UNRELEASED_LANGUAGES", "");
  await restoreLanguage();
  expect(await showLanguage("de")).toBe(false);
  expect(loadLanguage).not.toHaveBeenCalledWith("de");
});

it("changes and remembers nothing when a switch fails", async () => {
  loadLanguage.mockRejectedValue(new Error("offline"));
  expect(await showLanguage("de")).toBe(false);
  expect(currentLanguage()).toBe("en");
  expect(localStorage.getItem("persistence.language")).toBeNull();
});

it("keeps the last language asked for, whichever arrives first", async () => {
  let arrive = () => {};
  loadLanguage.mockImplementation((language) =>
    language === "de"
      ? new Promise<void>((r) => (arrive = r))
      : Promise.resolve(),
  );
  const german = showLanguage("de");
  await showLanguage("en");
  arrive();
  await german;
  expect(currentLanguage()).toBe("en");
  expect(localStorage.getItem("persistence.language")).toBe("en");
});

it("shows the coach workspace in one language, never half of one", async () => {
  await restoreLanguage();
  await loadCoachLanguage();
  expect(currentLanguage()).toBe("de");
  loadLanguage.mockRejectedValue(new Error("offline"));
  await loadCoachLanguage();
  expect(currentLanguage()).toBe("en");
});

it.each(["en", "de"] as const)(
  "follows an account in %s while German is on its way",
  async (account) => {
    let arrive = () => {};
    loadLanguage.mockImplementation((language) =>
      language === "de"
        ? new Promise<void>((r) => (arrive = r))
        : Promise.resolve(),
    );
    const german = showLanguage("de");
    const asked = loadLanguage.mock.calls.length;
    expect(followAccountLanguage(account)).toBeNull();
    // German already on its way isn't asked for again.
    expect(loadLanguage.mock.calls.length - asked).toBe(
      account === "de" ? 0 : 1,
    );
    arrive();
    await german;
    expect(currentLanguage()).toBe(account);
  },
);

// Google's crawler usually states no language, and must get the English site.
it.each([
  ["no language", []],
  ["English", ["en-US"]],
])("opens in English for a visitor who asks for %s", async (_, languages) => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
  await restoreLanguage();
  expect(currentLanguage()).toBe("en");
  expect(document.documentElement.lang).toBe("en");
  expect(loadLanguage).not.toHaveBeenCalledWith("de");
});
