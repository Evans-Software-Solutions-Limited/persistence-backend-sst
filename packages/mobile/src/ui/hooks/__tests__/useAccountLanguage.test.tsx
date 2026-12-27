import { currentLanguage, setCurrentLanguage } from "@persistence/i18n";
import { renderHook } from "@testing-library/react-native";
import { getLocales } from "expo-localization";

import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { rememberPick } from "@/application/language";
import { useAccountLanguage } from "../useAccountLanguage";
import { useAdapters } from "../useAdapters";
import { useAuth } from "../useAuth";
import { useProfilePage } from "../useProfilePage";

// The off state: production while `release.json` has German switched off.
jest.mock("../../../../../i18n/src/release.json", () => ({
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

jest.mock("../useAdapters");
jest.mock("../useAuth");
jest.mock("../useProfilePage");

const USER = "user-1";
let storage: InMemoryStorageAdapter;

function open(language: "en" | "de" | null | undefined, id = USER) {
  (useProfilePage as jest.Mock).mockReturnValue({
    payload: {
      ...PROFILE_PAGE_FIXTURE,
      profile: { ...PROFILE_PAGE_FIXTURE.profile, id, language },
    },
  });
  return renderHook(() => useAccountLanguage());
}
const saved = () =>
  storage
    .getQueuedEntriesForEntity("profile", USER)
    .map((entry) => JSON.parse(entry.payload));

beforeEach(() => {
  storage = new InMemoryStorageAdapter();
  setCurrentLanguage("en");
  mockExtra.appVariant = "staging";
  (getLocales as jest.Mock).mockReturnValue([{ languageTag: "de-DE" }]);
  (useAdapters as jest.Mock).mockReturnValue({ storage });
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: USER } });
});
afterAll(() => {
  (getLocales as jest.Mock).mockReturnValue([{ languageTag: "en-GB" }]);
  setCurrentLanguage("en");
});

it("saves the phone's language to an account with none, once", () => {
  const { rerender } = open(null);
  rerender({});
  expect(currentLanguage()).toBe("de");
  expect(saved()).toEqual([{ language: "de" }]);
});

it("shows the account's language and saves nothing", () => {
  open("de");
  expect(currentLanguage()).toBe("de");
  expect(saved()).toEqual([]);
});

it("saves nothing in production while German is hidden", () => {
  mockExtra.appVariant = "production";
  open(null);
  expect(currentLanguage()).toBe("en");
  expect(saved()).toEqual([]);
});

it("ignores the last person's page just after switching account", () => {
  open(null, "someone-else");
  expect(currentLanguage()).toBe("en");
  expect(saved()).toEqual([]);
});

it("does nothing when nobody is signed in", () => {
  (useAuth as jest.Mock).mockReturnValue({ session: null });
  open(null);
  expect(currentLanguage()).toBe("en");
});

it("keeps a language picked here when an older answer has none (PER-242)", () => {
  rememberPick(USER, "en");
  open(null);
  expect(currentLanguage()).toBe("en");
  expect(saved()).toEqual([{ language: "en" }]);
});

it("doesn't give one account another's pick", () => {
  rememberPick("someone-else", "en");
  open(null);
  expect(currentLanguage()).toBe("de");
});
