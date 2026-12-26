import AsyncStorage from "@react-native-async-storage/async-storage";
import { currentLanguage, setCurrentLanguage } from "@persistence/i18n";
import { getLocales } from "expo-localization";

import {
  followAccountLanguage,
  languagesOffered,
  restoreLanguage,
  showLanguage,
} from "../language";

// The off state: production while `release.json` has German switched off.
jest.mock("../../../../i18n/src/release.json", () => ({
  germanInProduction: false,
  germanFoodsInProduction: false,
}));

const mockExtra: { appVariant?: string } = {};
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));

const stage = (appVariant?: string) => {
  mockExtra.appVariant = appVariant;
};
const phone = (languageTag: string) =>
  (getLocales as jest.Mock).mockReturnValue([{ languageTag }]);
const getItem = AsyncStorage.getItem as jest.Mock;
const setItem = AsyncStorage.setItem as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  getItem.mockResolvedValue(null);
  setItem.mockResolvedValue(undefined);
  setCurrentLanguage("en");
  stage("staging");
  phone("de-DE");
});
afterAll(() => {
  phone("en-GB");
  setCurrentLanguage("en");
});

describe("in production, while German is hidden", () => {
  // An unknown or missing variant counts as production.
  it.each(["production", undefined, "other"])(
    "stays in English and saves nothing (%s)",
    async (variant) => {
      stage(variant);
      getItem.mockResolvedValue("de");
      await restoreLanguage();
      expect(languagesOffered()).toEqual(["en"]);
      expect(currentLanguage()).toBe("en");
      showLanguage("de");
      expect(currentLanguage()).toBe("en");
      expect(followAccountLanguage(null)).toBeNull();
      expect(followAccountLanguage("de")).toBeNull();
      expect(currentLanguage()).toBe("en");
      expect(setItem).not.toHaveBeenCalled();
    },
  );
});

describe("before the first screen", () => {
  it("uses the phone's language the first time", async () => {
    await restoreLanguage();
    expect(currentLanguage()).toBe("de");
  });

  it("uses the last language chosen, over the phone's", async () => {
    getItem.mockResolvedValue("en");
    await restoreLanguage();
    expect(currentLanguage()).toBe("en");
  });

  it("still opens when the saved language can't be read", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getItem.mockRejectedValue(new Error("locked"));
    await restoreLanguage();
    expect(currentLanguage()).toBe("de");
    warn.mockRestore();
  });
});

describe("showLanguage", () => {
  it("switches now and remembers it", () => {
    showLanguage("de");
    expect(currentLanguage()).toBe("de");
    expect(setItem).toHaveBeenCalledWith("persistence.language", "de");
  });

  it("switches even when it can't be remembered", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    setItem.mockRejectedValue(new Error("full"));
    showLanguage("de");
    await Promise.resolve();
    expect(currentLanguage()).toBe("de");
    warn.mockRestore();
  });
});

describe("followAccountLanguage", () => {
  it("shows the phone's language for an account with none, to be saved", () => {
    expect(followAccountLanguage(null)).toBe("de");
    expect(currentLanguage()).toBe("de");
  });

  it("shows the account's language, with nothing to save", () => {
    setCurrentLanguage("de");
    expect(followAccountLanguage("en")).toBeNull();
    expect(currentLanguage()).toBe("en");
  });

  it("changes nothing when the account's language wasn't sent", () => {
    expect(followAccountLanguage(undefined)).toBeNull();
    expect(currentLanguage()).toBe("en");
  });
});
