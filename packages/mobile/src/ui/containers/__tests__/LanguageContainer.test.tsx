import {
  currentLanguage,
  setCurrentLanguage,
  TRANSLATION_CONSENT_VERSION,
} from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { ok } from "@/shared/errors";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { LanguageContainer } from "../LanguageContainer";
import { agreedOn, consentOf } from "./translationConsentKit";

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
let mockFocus: (() => void) | null = null;
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack }),
  useFocusEffect: (focus: () => void) => {
    mockFocus = focus;
  },
}));
jest.mock("@/ui/hooks/useAdapters");
jest.mock("@/ui/hooks/useAuth");
jest.mock("@/ui/hooks/useOnlineStatus");

const USER = "user-1";
let storage: InMemoryStorageAdapter;
let api: InMemoryApiAdapter;
const auth = { getAccessToken: jest.fn(async () => null) };

beforeEach(() => {
  jest.useFakeTimers();
  storage = new InMemoryStorageAdapter();
  api = new InMemoryApiAdapter();
  storage.cacheProfilePage(USER, PROFILE_PAGE_FIXTURE);
  setCurrentLanguage("en");
  mockExtra.appVariant = "staging";
  (useAdapters as jest.Mock).mockReturnValue({ storage, api, auth });
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: USER } });
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  setCurrentLanguage("en");
});

async function open() {
  const view = renderWithTheme(<LanguageContainer />);
  await act(async () => {});
  return view;
}

/** Also waits for the choice to be sent. */
const press = (el: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => void fireEvent.press(el));

const checked = (el: { props: Record<string, any> }) =>
  el.props.accessibilityState.checked;

it("lists both languages with the one in use picked", async () => {
  const view = await open();
  expect(view.getByText("Language")).toBeTruthy();
  expect(view.getByText("English (UK)")).toBeTruthy();
  expect(view.getByText("German")).toBeTruthy();
  expect(checked(view.getByTestId("language-en"))).toBe(true);
  expect(checked(view.getByTestId("language-de"))).toBe(false);
  expect(view.getByTestId("language-footer").props.children).toContain(
    "Your phone’s language is used until you pick one.",
  );
});

it("switches the page at once, says so, and saves it to the account", async () => {
  const view = await open();
  await press(view.getByTestId("language-de"));

  expect(currentLanguage()).toBe("de");
  expect(view.getByText("Sprache")).toBeTruthy();
  expect(view.getByText("Persistence ist jetzt auf Deutsch")).toBeTruthy();
  expect(
    view.getByText(
      "Mitteilungen und E-Mails kommen ab jetzt auch auf Deutsch.",
    ),
  ).toBeTruthy();
  expect(view.queryByTestId("language-offline")).toBeNull();
  expect(checked(view.getByTestId("language-de"))).toBe(true);
  expect(storage.getCachedProfilePage(USER)?.payload.profile.language).toBe(
    "de",
  );
  const [entry] = storage.getQueuedEntriesForEntity("profile", USER);
  expect(JSON.parse(entry!.payload)).toEqual({ language: "de" });

  act(() => void jest.runAllTimers());
  expect(view.queryByText("Persistence ist jetzt auf Deutsch")).toBeNull();
});

it("switches offline too, and says what follows later", async () => {
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  const view = await open();
  expect(view.queryByTestId("language-offline")).toBeNull();
  await press(view.getByTestId("language-de"));
  expect(view.getByTestId("language-offline")).toBeTruthy();
  expect(view.getByText(/Übungsnamen folgen/)).toBeTruthy();
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toHaveLength(1);
});

it("does nothing when the language in use is pressed", async () => {
  const view = await open();
  await press(view.getByTestId("language-en"));
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toHaveLength(0);
  expect(view.queryByText("Persistence is now in English")).toBeNull();
});

/** Its own language could arrive later and replace the one on screen. */
it.each([
  ["has another language", "de"],
  ["has none", null],
] as const)(
  "saves the language in use when the account %s",
  async (_name, held) => {
    storage.cacheProfilePage(USER, {
      ...PROFILE_PAGE_FIXTURE,
      profile: { ...PROFILE_PAGE_FIXTURE.profile, language: held },
    });
    const view = await open();
    await press(view.getByTestId("language-en"));
    const entries = storage.getQueuedEntriesForEntity("profile", USER);
    expect(entries.map((e) => JSON.parse(e.payload))).toEqual([
      { language: "en" },
    ]);
    expect(storage.getCachedProfilePage(USER)?.payload.profile.language).toBe(
      "en",
    );
    expect(currentLanguage()).toBe("en");
    // Nothing switched, so nothing says so.
    expect(view.queryByText("Persistence is now in English")).toBeNull();
  },
);

it("sends a language again when the app had stopped trying to", async () => {
  const view = await open();
  await press(view.getByTestId("language-de"));
  // Still on its way, so pressing it again adds nothing.
  await press(view.getByTestId("language-de"));
  const [refused, ...others] = storage.getPendingMutations();
  expect(others).toEqual([]);
  storage.markMutationPermanentlyFailed(refused!.id, "refused");
  expect(storage.getPendingMutations()).toEqual([]);

  await press(view.getByTestId("language-de"));
  expect(
    storage.getPendingMutations().map((e) => JSON.parse(e.payload)),
  ).toEqual([{ language: "de" }]);
  expect(storage.getFailedExhaustedEntries()).toEqual([]);
});

it("saves the language in use when the account isn't loaded yet", async () => {
  storage = new InMemoryStorageAdapter();
  (useAdapters as jest.Mock).mockReturnValue({ storage, api, auth });
  const view = await open();
  await press(view.getByTestId("language-en"));
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toHaveLength(1);
});

it("saves nothing signed out, or while German is hidden", async () => {
  storage = new InMemoryStorageAdapter();
  (useAdapters as jest.Mock).mockReturnValue({ storage, api, auth });
  const enqueue = jest.spyOn(storage, "enqueueMutation");
  mockExtra.appVariant = "production";
  const hidden = renderWithTheme(<LanguageContainer />);
  await press(hidden.getByTestId("language-en"));
  hidden.unmount();
  mockExtra.appVariant = "staging";
  (useAuth as jest.Mock).mockReturnValue({ session: null });
  const signedOut = renderWithTheme(<LanguageContainer />);
  await press(signedOut.getByTestId("language-en"));
  expect(enqueue).not.toHaveBeenCalled();
});

it("goes back", async () => {
  const view = await open();
  fireEvent.press(view.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

describe("With your coach (PER-246, H7 and H8)", () => {
  const queuedNo = () =>
    storage
      .getUncompletedMutations()
      .filter((e) => e.entityType === "translation_consent")
      .map((e) => [e.endpoint, JSON.parse(e.payload)]);

  it.each([
    ["translation is switched off, or both use one language", []],
    ["the reader is the coach", [consentOf({ role: "coach", state: "off" })]],
  ])("shows nothing when %s", async (_why, consents) => {
    api.translationConsents = consents;
    const view = await open();
    expect(view.queryByTestId("language-coach-translation")).toBeNull();
    expect(view.queryByText("With your coach")).toBeNull();
  });

  it("the switch opens the agreement, and turns on only once it is saved", async () => {
    api.translationConsents = [consentOf({ state: "off" })];
    const view = await open();
    expect(view.getByText("With your coach")).toBeTruthy();
    const toggle = () => view.getByTestId("language-translate-rel-1");
    expect(checked(toggle())).toBe(false);
    fireEvent.press(toggle());
    expect(view.getByTestId("translation-consent-sheet")).toBeTruthy();
    expect(checked(toggle())).toBe(false);
    expect(api.translationChoices).toEqual([]);

    fireEvent.press(view.getByTestId("translation-consent-checkbox"));
    await act(async () => {
      fireEvent.press(view.getByTestId("translation-consent-confirm"));
    });
    expect(api.translationChoices).toEqual([
      { relationshipId: "rel-1", choice: "agree", source: "language" },
    ]);
    expect(checked(toggle())).toBe(true);
    expect(view.getByText(/24 Dec 2026/)).toBeTruthy();
  });

  it("turning off asks first; keeping it on changes nothing", async () => {
    api.translationConsents = [agreedOn()];
    const view = await open();
    fireEvent.press(view.getByTestId("language-translate-rel-1"));
    fireEvent.press(view.getByTestId("translation-off-keep"));
    expect(queuedNo()).toEqual([]);
    expect(checked(view.getByTestId("language-translate-rel-1"))).toBe(true);

    fireEvent.press(view.getByTestId("language-translate-rel-1"));
    await act(async () => {
      fireEvent.press(view.getByTestId("translation-off-confirm"));
    });
    expect(checked(view.getByTestId("language-translate-rel-1"))).toBe(false);
    expect(queuedNo()).toEqual([
      [
        "/clients/me/relationships/rel-1/translation-consent",
        {
          choice: "turn_off",
          source: "language",
          version: TRANSLATION_CONSENT_VERSION,
        },
      ],
    ]);
  });

  it("can still be turned off once both use the same language", async () => {
    api.translationConsents = [agreedOn({ differs: false })];
    const view = await open();
    expect(checked(view.getByTestId("language-translate-rel-1"))).toBe(true);
  });

  it("several coaches each get their own switch, by name", async () => {
    api.translationConsents = [
      agreedOn(),
      consentOf({
        relationshipId: "rel-2",
        state: "off",
        other: { id: "coach-2", name: null },
      }),
    ];
    const view = await open();
    expect(view.getByText("With Jordan")).toBeTruthy();
    expect(checked(view.getByTestId("language-translate-rel-1"))).toBe(true);
    expect(checked(view.getByTestId("language-translate-rel-2"))).toBe(false);
  });

  it("follows a change of language here, without leaving the page", async () => {
    const view = await open();
    expect(view.queryByText("Mit deinem Coach")).toBeNull();
    api.translationConsents = [consentOf({ other: { language: "en" } })];
    await press(view.getByTestId("language-de"));
    expect(view.getByText("Mit deinem Coach")).toBeTruthy();
    act(() => setCurrentLanguage("en"));
  });

  it("follows one made while the list is still being read", async () => {
    let answer!: () => void;
    const reached = new Promise<void>((r) => (answer = r));
    const read = api.getTranslationConsents.bind(api);
    // The first answer was worked out with the old language.
    api.getTranslationConsents = async () => {
      api.getTranslationConsents = read;
      await reached;
      return ok([]);
    };
    api.translationConsents = [consentOf({ other: { language: "en" } })];
    const view = await open();
    await press(view.getByTestId("language-de"));
    await act(async () => answer());
    expect(view.getByText("Mit deinem Coach")).toBeTruthy();
    act(() => setCurrentLanguage("en"));
  });

  it("asks again on coming back to the page", async () => {
    const view = await open();
    api.translationConsents = [consentOf()];
    await act(async () => {
      mockFocus!();
      mockFocus!();
    });
    expect(view.getByText("With your coach")).toBeTruthy();
  });
});
