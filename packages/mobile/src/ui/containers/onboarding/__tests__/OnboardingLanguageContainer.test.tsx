import { currentLanguage, setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { getLocales } from "expo-localization";

import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { savedMarket } from "@/application/foodMarket";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { OnboardingLanguageContainer } from "../OnboardingLanguageContainer";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: "staging" } } },
}));
jest.mock("@/ui/hooks/useAdapters");
jest.mock("@/ui/hooks/useAuth");
jest.mock("@/ui/hooks/useOnlineStatus");
jest.mock("@/ui/hooks/useProfilePage", () => ({ useProfilePage: jest.fn() }));
jest.mock("@/adapters/api", () => ({
  getApiBaseUrl: () => "https://api.example.test",
}));

const USER = "user-1";
const realFetch = global.fetch;
let storage: InMemoryStorageAdapter;
const leave = { onContinue: jest.fn(), onSkip: jest.fn() };

const hold = (nutritionMarket: SupportedLocale | null) =>
  storage.cacheProfilePage(USER, {
    ...PROFILE_PAGE_FIXTURE,
    profile: { ...PROFILE_PAGE_FIXTURE.profile, nutritionMarket },
  });
const inRegion = (regionCode: string) =>
  (getLocales as jest.Mock).mockReturnValue([
    { languageTag: "en-GB", regionCode },
  ]);
const queued = () =>
  storage
    .getQueuedEntriesForEntity("profile", USER)
    .map((entry) => JSON.parse(entry.payload));
async function open() {
  const view = renderWithTheme(<OnboardingLanguageContainer {...leave} />);
  await act(async () => {});
  const picked = (id: string) =>
    view.getByTestId(`onboarding-choice-${id}`).props.accessibilityState
      .checked;
  const pick = (id: string) =>
    act(async () => {
      fireEvent.press(view.getByTestId(`onboarding-choice-${id}`));
    });
  return { ...view, pick, picked };
}

beforeEach(() => {
  jest.clearAllMocks();
  storage = new InMemoryStorageAdapter();
  hold(null);
  inRegion("GB");
  setCurrentLanguage("en");
  // Offline, so what is saved can be read from the queue.
  global.fetch = jest.fn(async () => {
    throw new TypeError("Network request failed");
  }) as unknown as typeof fetch;
  (useAdapters as jest.Mock).mockReturnValue({
    storage,
    auth: { getAccessToken: async () => "token" },
  });
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: USER } });
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
});
afterEach(() => {
  global.fetch = realFetch;
  setCurrentLanguage("en");
});
afterAll(() => {
  (getLocales as jest.Mock).mockReturnValue([{ languageTag: "en-GB" }]);
});

it("changes the page at once when a language is picked, and saves it", async () => {
  const view = await open();
  expect(view.picked("en")).toBe(true);
  await view.pick("de");
  expect(currentLanguage()).toBe("de");
  expect(view.getByText("Wo wohnst du?")).toBeTruthy();
  expect(view.getByText("Weiter")).toBeTruthy();
  expect(view.picked("de")).toBe(true);
  expect(queued()).toEqual([{ language: "de" }]);
});

it.each([
  ["DE", "de-DE"],
  ["GB", "en-GB"],
  ["FR", "en-GB"],
])("preselects the country of a phone in %s", async (region, market) => {
  inRegion(region);
  const view = await open();
  expect(view.picked(market)).toBe(true);
});

it("keeps the account's own country, and saves nothing on Continue", async () => {
  hold("en-GB");
  inRegion("DE");
  const view = await open();
  expect(view.picked("en-GB")).toBe(true);
  fireEvent.press(view.getByTestId("onboarding-language-continue"));
  expect(leave.onContinue).toHaveBeenCalledTimes(1);
  expect(queued()).toEqual([]);
});

it("keeps a country picked offline and says when it takes effect", async () => {
  const view = await open();
  expect(view.queryByTestId("onboarding-country-waiting")).toBeNull();
  await view.pick("de-DE");
  expect(view.picked("de-DE")).toBe(true);
  expect(savedMarket(storage, USER)).toBe("de-DE");
  expect(queued()).toEqual([{ nutritionMarket: "de-DE" }]);
  expect(
    view.getByText(
      "You're offline. Food search changes when you're back online.",
    ),
  ).toBeTruthy();
  fireEvent.press(view.getByText("Skip"));
  expect(leave.onSkip).toHaveBeenCalledTimes(1);
});

it("shows a country picked before the account has loaded", async () => {
  storage = new InMemoryStorageAdapter();
  (useAdapters as jest.Mock).mockReturnValue({
    storage,
    auth: { getAccessToken: async () => "token" },
  });
  const view = await open();
  await view.pick("de-DE");
  expect(view.picked("de-DE")).toBe(true);
  expect(view.picked("en-GB")).toBe(false);
  expect(queued()).toEqual([{ nutritionMarket: "de-DE" }]);
});

it("says so when the server refuses a country before the account has loaded", async () => {
  storage = new InMemoryStorageAdapter();
  (useAdapters as jest.Mock).mockReturnValue({
    storage,
    auth: { getAccessToken: async () => "token" },
  });
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
  global.fetch = jest.fn(
    async () => new Response("{}", { status: 400 }),
  ) as unknown as typeof fetch;
  const view = await open();
  await view.pick("de-DE");
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
  expect(global.fetch).toHaveBeenCalled();
  expect(view.getByText(/couldn't save this yet/)).toBeTruthy();
});
