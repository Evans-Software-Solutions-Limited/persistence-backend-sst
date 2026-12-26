import { act, renderHook } from "@testing-library/react-native";
import { getLocales } from "expo-localization";

import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { chooseMarket, savedMarket } from "@/application/foodMarket";
import type { ApiProfile } from "@/domain/ports/api.port";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { useAdapters } from "../useAdapters";
import { useAuth } from "../useAuth";
import { useFoodMarketDefault } from "../useFoodMarketDefault";
import { useOnlineStatus } from "../useOnlineStatus";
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
jest.mock("../useOnlineStatus");
jest.mock("../useProfilePage");

type Market = SupportedLocale | null | undefined;
const USER = "user-1";
let storage: InMemoryStorageAdapter;
let api: InMemoryApiAdapter;
let update: jest.SpyInstance;

/** What this phone last saw, and what the account really holds. */
function given(phone: Market, account: Market, pageOf = USER) {
  const payload = {
    ...PROFILE_PAGE_FIXTURE,
    profile: {
      ...PROFILE_PAGE_FIXTURE.profile,
      id: pageOf,
      nutritionMarket: phone,
    },
  };
  storage.cacheProfilePage(USER, payload);
  (useProfilePage as jest.Mock).mockReturnValue({ payload });
  api.profiles = [{ id: USER, nutritionMarket: account } as ApiProfile];
}
const open = async () => {
  const hook = renderHook(() => useFoodMarketDefault());
  await act(async () => {});
  return hook;
};
const region = (languageTag: string, regionCode: string | null) =>
  (getLocales as jest.Mock).mockReturnValue([{ languageTag, regionCode }]);
const queued = () =>
  storage
    .getQueuedEntriesForEntity("profile", USER)
    .map((entry) => JSON.parse(entry.payload));

beforeEach(() => {
  storage = new InMemoryStorageAdapter();
  api = new InMemoryApiAdapter();
  update = jest.spyOn(api, "updateProfile");
  mockExtra.appVariant = "staging";
  region("de-DE", "DE");
  (useAdapters as jest.Mock).mockReturnValue({ api, storage });
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: USER } });
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
});
afterAll(() => region("en-GB", "GB"));

it("gives an account with no market Germany on a phone set to Germany, once", async () => {
  given(null, null);
  const { rerender } = await open();
  rerender({});
  await act(async () => {});
  expect(update.mock.calls).toEqual([[{ nutritionMarket: "de-DE" }]]);
  expect(savedMarket(storage, USER)).toBe("de-DE");
  // Never queued: sent later, it could replace a choice made since.
  expect(queued()).toEqual([]);
});

it("goes by the phone's region, not its language", async () => {
  given(null, null);
  region("en-DE", "DE");
  await open();
  expect(update).toHaveBeenCalledTimes(1);

  update.mockClear();
  for (const [tag, code] of [
    ["de-AT", "AT"],
    ["de-GB", "GB"],
    ["de", null],
  ] as const) {
    given(null, null);
    region(tag, code);
    await open();
  }
  expect(update).not.toHaveBeenCalled();
});

it.each(["en-GB", "de-DE"] as const)(
  "leaves %s picked on another phone alone when this phone's copy is old",
  async (picked) => {
    given(null, picked);
    await open();
    expect(update).not.toHaveBeenCalled();
    expect(api.profiles[0]?.nutritionMarket).toBe(picked);
  },
);

it("leaves a market this phone knows about alone, without asking", async () => {
  given("en-GB", null);
  const get = jest.spyOn(api, "getProfile");
  await open();
  expect(get).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});

it("does nothing when an older server doesn't say what is set", async () => {
  given(null, undefined);
  await open();
  expect(update).not.toHaveBeenCalled();
});

it("does nothing offline, then asks the server once back online", async () => {
  given(null, "en-GB");
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  const get = jest.spyOn(api, "getProfile");
  const { rerender } = await open();
  expect(get).not.toHaveBeenCalled();
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
  rerender({});
  await act(async () => {});
  expect(get).toHaveBeenCalledTimes(1);
  expect(update).not.toHaveBeenCalled();
  expect(queued()).toEqual([]);
});

it("saves nothing in production while the German foods are missing", async () => {
  mockExtra.appVariant = "production";
  given(null, null);
  await open();
  expect(update).not.toHaveBeenCalled();
});

it("saves nothing when the server can't be asked, or the save fails", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  given(null, null);
  jest.spyOn(api, "getProfile").mockRejectedValueOnce(new Error("down"));
  await open();
  expect(update).not.toHaveBeenCalled();

  update.mockResolvedValueOnce({
    ok: false,
    error: { kind: "api", code: "network", message: "down" },
  });
  await open();
  expect(update).toHaveBeenCalledTimes(1);
  expect(savedMarket(storage, USER)).toBeNull();
  expect(queued()).toEqual([]);
  warn.mockRestore();
});

it("keeps a choice made while the server is being asked", async () => {
  given(null, null);
  jest.spyOn(api, "getProfile").mockImplementationOnce(async () => {
    chooseMarket(storage, USER, "en-GB");
    return { ok: true, value: api.profiles[0]! };
  });
  await open();
  expect(update).not.toHaveBeenCalled();
  expect(savedMarket(storage, USER)).toBe("en-GB");
});

it("sends a choice again when it was made while the default was on its way", async () => {
  given(null, null);
  update.mockImplementationOnce(async () => {
    chooseMarket(storage, USER, "en-GB");
    // Another drain sends the choice before the default lands.
    for (const { id } of storage.getQueuedEntriesForEntity("profile", USER))
      storage.markMutationCompleted(id);
    return { ok: true, value: api.profiles[0]! };
  });
  await open();
  expect(savedMarket(storage, USER)).toBe("en-GB");
  expect(
    storage.getPendingMutations().map((e) => JSON.parse(e.payload)),
  ).toEqual([{ nutritionMarket: "en-GB" }]);
});

it.each(["de-DE", "en-GB"] as const)(
  "queues nothing when a refresh reads %s while the default is on its way",
  async (read) => {
    given(null, null);
    update.mockImplementationOnce(async () => {
      given(read, read);
      return { ok: true, value: api.profiles[0]! };
    });
    await open();
    expect(queued()).toEqual([]);
    expect(savedMarket(storage, USER)).toBe(read);
  },
);

it("leaves an account alone when a choice made here couldn't be saved", async () => {
  given(null, null);
  chooseMarket(storage, USER, "en-GB");
  storage.markMutationPermanentlyFailed(
    storage.getPendingMutations()[0]!.id,
    "refused",
  );
  given(null, null);
  await open();
  expect(update).not.toHaveBeenCalled();
});

it("saves nothing for the next person when the account changes meanwhile", async () => {
  given(null, null);
  let answer = () => {};
  jest.spyOn(api, "getProfile").mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        answer = () => resolve({ ok: true, value: api.profiles[0]! });
      }),
  );
  const { rerender } = await open();
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: "user-2" } });
  rerender({});
  await act(async () => answer());
  expect(update).not.toHaveBeenCalled();
});

it("ignores the last person's page just after switching account", async () => {
  given(null, null, "someone-else");
  await open();
  expect(update).not.toHaveBeenCalled();
});

it("does nothing when nobody is signed in", async () => {
  given(null, null);
  (useAuth as jest.Mock).mockReturnValue({ session: null });
  await open();
  expect(update).not.toHaveBeenCalled();
});
