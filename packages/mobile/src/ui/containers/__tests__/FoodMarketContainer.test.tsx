import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { processSyncQueue } from "@/application/commands/sync.command";
import { chooseMarket, savedMarket } from "@/application/foodMarket";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { FoodMarketContainer } from "../FoodMarketContainer";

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
const mockBack = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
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
let send: jest.Mock;

const hold = (nutritionMarket: SupportedLocale | null) =>
  storage.cacheProfilePage(USER, {
    ...PROFILE_PAGE_FIXTURE,
    profile: { ...PROFILE_PAGE_FIXTURE.profile, nutritionMarket },
  });
const answer = (status: number) =>
  new Response(JSON.stringify({ data: {} }), { status });
const settle = () =>
  act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });
const sent = () =>
  send.mock.calls.map(([url, init]) => [
    init.method,
    url,
    JSON.parse(init.body),
  ]);
const checked = (el: { props: Record<string, any> }) =>
  el.props.accessibilityState.checked;
const IN_GERMANY = "Food search now looks in Germany first";
const OFFLINE = "You're offline. Food search changes when you're back online.";
const NOT_SAVED =
  "We couldn't save this yet. Food search changes once it's saved.";

beforeEach(() => {
  jest.useFakeTimers();
  storage = new InMemoryStorageAdapter();
  hold(null);
  send = jest.fn(async () => answer(200));
  global.fetch = send as unknown as typeof fetch;
  mockExtra.appVariant = "staging";
  (useAdapters as jest.Mock).mockReturnValue({
    storage,
    auth: { getAccessToken: async () => "token" },
  });
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: USER } });
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
});
afterEach(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
  setCurrentLanguage("en");
});

it("shows both markets, with the UK picked for an account that has none", async () => {
  const view = renderWithTheme(<FoodMarketContainer />);
  await settle();
  for (const text of [
    "Country",
    "United Kingdom",
    "Foods sold in the UK",
    "Germany",
    "Foods sold in Germany",
    "Food search looks here first, and Mealprint plans meals with these foods.",
    "Your own foods always show, and you can scan products from any country.",
  ])
    expect(view.getByText(text)).toBeTruthy();
  expect(checked(view.getByTestId("food-market-en-GB"))).toBe(true);
  expect(checked(view.getByTestId("food-market-de-DE"))).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it("sends a choice at once, and says so only when it is saved", async () => {
  let finish = (_: Response) => {};
  send.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(checked(view.getByTestId("food-market-de-DE"))).toBe(true);
  expect(sent()).toEqual([
    ["PATCH", "https://api.example.test/profile", { nutritionMarket: "de-DE" }],
  ]);
  expect(view.queryByText(IN_GERMANY)).toBeNull();

  finish(answer(200));
  await settle();
  expect(view.getByText(IN_GERMANY)).toBeTruthy();
  expect(view.queryByTestId("food-market-offline")).toBeNull();
  expect(storage.getPendingMutations()).toEqual([]);
});

it("keeps a choice it couldn't send, and doesn't say it has changed", async () => {
  send.mockRejectedValue(new TypeError("Network request failed"));
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  expect(view.getByText(NOT_SAVED)).toBeTruthy();
  expect(savedMarket(storage, USER)).toBe("de-DE");
  expect(storage.getPendingMutations()).toHaveLength(1);
});

/** A choice the server refused: the app won't send it again by itself. */
async function refused() {
  send.mockResolvedValueOnce(answer(400));
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(storage.getPendingMutations()).toEqual([]);
  return view;
}

it("still says a choice isn't saved once the app stops trying, online or not", async () => {
  const view = await refused();
  expect(view.getByText(NOT_SAVED)).toBeTruthy();
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  // Being back online won't send it, so it mustn't say so.
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  view.rerender(<FoodMarketContainer />);
  expect(view.getByText(NOT_SAVED)).toBeTruthy();
  expect(view.queryByText(OFFLINE)).toBeNull();
});

it("sends a choice the app gave up on when it is pressed again", async () => {
  const view = await refused();
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(sent().map(([, , body]) => body)).toEqual([
    { nutritionMarket: "de-DE" },
    { nutritionMarket: "de-DE" },
  ]);
  expect(view.getByText(IN_GERMANY)).toBeTruthy();
  expect(view.queryByText(NOT_SAVED)).toBeNull();
  expect(storage.getFailedExhaustedEntries()).toEqual([]);
});

it("says so too when every retry was used up", () => {
  chooseMarket(storage, USER, "de-DE");
  const { id, maxRetries } = storage.getPendingMutations()[0]!;
  for (let i = 0; i < maxRetries; i++) storage.markMutationFailed(id, "down");
  expect(storage.getPendingMutations()).toEqual([]);
  const view = renderWithTheme(<FoodMarketContainer />);
  expect(view.getByText(NOT_SAVED)).toBeTruthy();
});

it("drops the note once the phone shows the account's own market", async () => {
  const view = await refused();
  hold("en-GB");
  view.rerender(<FoodMarketContainer />);
  expect(checked(view.getByTestId("food-market-en-GB"))).toBe(true);
  expect(view.queryByText(NOT_SAVED)).toBeNull();
});

/** Goes offline, picks the UK, comes back once a retry is due, and sends it. */
async function pickUkOffline(view: ReturnType<typeof renderWithTheme>) {
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  view.rerender(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-en-GB"));
  act(() => storage.emitChange("sync_queue"));
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  const waiting = storage.getPendingMutations().map((entry) => entry.id);

  jest.setSystemTime(Date.now() + 600_000);
  send.mockImplementation(async () => answer(200));
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
  view.rerender(<FoodMarketContainer />);
  await settle();
  act(() => storage.emitChange("sync_queue"));
  expect(sent().at(-1)?.[2]).toEqual({ nutritionMarket: "en-GB" });
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toEqual([]);
  return waiting;
}

it("never announces a failed choice once another replaces it offline", async () => {
  send.mockRejectedValue(new TypeError("Network request failed"));
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  const [failed] = storage.getPendingMutations();

  // The new choice takes over the failed one's place in the queue.
  expect(await pickUkOffline(view)).toEqual([failed!.id]);
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  expect(checked(view.getByTestId("food-market-en-GB"))).toBe(true);
});

it("never announces a refused choice once another replaces it offline", async () => {
  const view = await refused();
  await pickUkOffline(view);
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  expect(checked(view.getByTestId("food-market-en-GB"))).toBe(true);
});

it("never announces a refused choice that is then discarded", async () => {
  const view = await refused();
  storage.discardEntries(
    storage.getFailedExhaustedEntries().map((entry) => entry.id),
  );
  act(() => storage.emitChange("sync_queue"));
  expect(view.queryByText(IN_GERMANY)).toBeNull();
});

it("keeps an offline choice, says it waits, and sends it once online", async () => {
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  const view = renderWithTheme(<FoodMarketContainer />);
  expect(view.queryByText(OFFLINE)).toBeNull();
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(view.getByText(OFFLINE)).toBeTruthy();
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  expect(send).not.toHaveBeenCalled();

  (useOnlineStatus as jest.Mock).mockReturnValue(true);
  view.rerender(<FoodMarketContainer />);
  await settle();
  expect(sent()).toHaveLength(1);
  expect(view.queryByText(OFFLINE)).toBeNull();
});

it("still says a choice waits when the page is opened again offline", () => {
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  chooseMarket(storage, USER, "de-DE");
  const view = renderWithTheme(<FoodMarketContainer />);
  expect(view.getByText(OFFLINE)).toBeTruthy();
});

it("sends quick changes in order, so the last one is what the account holds", async () => {
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  fireEvent.press(view.getByTestId("food-market-en-GB"));
  await settle();
  expect(sent().at(-1)?.[2]).toEqual({ nutritionMarket: "en-GB" });
  expect(savedMarket(storage, USER)).toBe("en-GB");
  expect(view.queryByText(IN_GERMANY)).toBeNull();
  expect(view.getByText("Food search now looks in the UK first")).toBeTruthy();
});

it("follows a choice the app's own sync is sending", async () => {
  let finish = (_: Response) => {};
  send.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  // The app's sync claims it first, so this page's own send finds nothing.
  void processSyncQueue(
    storage,
    (useAdapters as jest.Mock)().auth,
    "https://api.example.test",
  );
  await settle();
  expect(send).toHaveBeenCalledTimes(1);
  expect(view.queryByText(NOT_SAVED)).toBeNull();
  expect(view.queryByText(IN_GERMANY)).toBeNull();

  finish(answer(200));
  await settle();
  act(() => storage.emitChange("sync_queue"));
  expect(view.getByText(IN_GERMANY)).toBeTruthy();
  expect(view.queryByText(NOT_SAVED)).toBeNull();
});

it("saves the UK for an account with none, so no default replaces it", async () => {
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-en-GB"));
  await settle();
  expect(sent().map(([, , body]) => body)).toEqual([
    { nutritionMarket: "en-GB" },
  ]);
  // Nothing changed for them, so nothing says so.
  expect(view.queryByText("Food search now looks in the UK first")).toBeNull();
});

it("does nothing when the saved market is pressed", async () => {
  hold("de-DE");
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(send).not.toHaveBeenCalled();
});

it("offers only the UK in production while the German foods are missing", async () => {
  mockExtra.appVariant = "production";
  const view = renderWithTheme(<FoodMarketContainer />);
  expect(view.queryByTestId("food-market-de-DE")).toBeNull();
  fireEvent.press(view.getByTestId("food-market-en-GB"));
  await settle();
  expect(send).not.toHaveBeenCalled();
  expect(storage.getPendingMutations()).toEqual([]);
});

it("reads in German", async () => {
  await loadLanguage("de");
  act(() => setCurrentLanguage("de"));
  const view = renderWithTheme(<FoodMarketContainer />);
  for (const text of ["Vereinigtes Königreich", "Deutschland"])
    expect(view.getByText(text)).toBeTruthy();
  fireEvent.press(view.getByTestId("food-market-de-DE"));
  await settle();
  expect(
    view.getByText("Die Suche schaut jetzt zuerst in Deutschland"),
  ).toBeTruthy();
});

it("goes back", () => {
  const view = renderWithTheme(<FoodMarketContainer />);
  fireEvent.press(view.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});
