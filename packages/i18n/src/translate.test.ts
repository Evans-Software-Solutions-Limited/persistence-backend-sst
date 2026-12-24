import { afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  currentLanguage,
  downloadWhenLoaded,
  loadLanguage,
  onLanguageChange,
  readWhenUsed,
  setCurrentLanguage,
  t,
  translator,
} from "./translate";

beforeAll(async () => {
  await import("./web");
  await import("./webCoach");
  await loadLanguage("de");
});
afterEach(() => setCurrentLanguage("en"));

it("gives text in one language, whatever is on screen", () => {
  expect(translator("de")("close")).toBe("Schließen");
  expect(translator("en")("webCoach:menu.billing")).toBe("Billing");
  expect(currentLanguage()).toBe("en");
});

it("fills in values as they are", () => {
  expect(t("inProgress", { label: "Save & <go>" })).toBe(
    "Save & <go> in progress",
  );
});

it("follows the language on screen, and tells whoever is listening once", () => {
  const listener = vi.fn();
  const stop = onLanguageChange(listener);
  expect(t("tabs.fuel")).toBe("Fuel");
  setCurrentLanguage("de");
  setCurrentLanguage("de");
  expect(t("tabs.fuel")).toBe("Ernährung");
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
  setCurrentLanguage("en");
  expect(listener).toHaveBeenCalledTimes(1);
});

it("reads text on the device once, and only when it is used", () => {
  const read = vi.fn().mockReturnValue({ together: { read: "Gelesen" } });
  readWhenUsed("de", read);
  expect(t("close")).toBe("Close");
  expect(read).not.toHaveBeenCalled();
  const de = translator("de") as unknown as (key: string) => string;
  expect(de("together:read")).toBe("Gelesen");
  translator("de");
  expect(read).toHaveBeenCalledTimes(1);
});

it("fetches each part once, and tries a failed one again", async () => {
  const good = vi.fn().mockResolvedValue({ train: { loaded: "Geladen" } });
  const bad = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ fuel: { loaded: "Auch geladen" } });
  downloadWhenLoaded("de", good);
  downloadWhenLoaded("de", bad);
  await expect(loadLanguage("de")).rejects.toThrow("offline");
  await loadLanguage("de");
  await loadLanguage("de");
  const de = translator("de") as unknown as (key: string) => string;
  expect(de("train:loaded")).toBe("Geladen");
  expect(de("fuel:loaded")).toBe("Auch geladen");
  expect(good).toHaveBeenCalledTimes(1);
  expect(bad).toHaveBeenCalledTimes(2);
});

it("also waits for a part that is added while it is fetching", async () => {
  let arrive = () => {};
  downloadWhenLoaded("de", async () => {
    await new Promise<void>((resolve) => (arrive = resolve));
    return { train: { first: "Erstens" } };
  });
  const ready = loadLanguage("de");
  // The coach workspace arrives while the page's own German is on its way.
  downloadWhenLoaded("de", async () => ({ fuel: { late: "Später" } }));
  arrive();
  await ready;
  const de = translator("de") as unknown as (key: string) => string;
  expect(de("train:first")).toBe("Erstens");
  expect(de("fuel:late")).toBe("Später");
});
