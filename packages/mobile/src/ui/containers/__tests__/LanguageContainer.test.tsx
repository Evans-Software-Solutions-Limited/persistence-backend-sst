import { currentLanguage, setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";

import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { LanguageContainer } from "../LanguageContainer";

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

const USER = "user-1";
let storage: InMemoryStorageAdapter;

beforeEach(() => {
  jest.useFakeTimers();
  storage = new InMemoryStorageAdapter();
  storage.cacheProfilePage(USER, PROFILE_PAGE_FIXTURE);
  setCurrentLanguage("en");
  mockExtra.appVariant = "staging";
  (useAdapters as jest.Mock).mockReturnValue({ storage });
  (useAuth as jest.Mock).mockReturnValue({ session: { userId: USER } });
  (useOnlineStatus as jest.Mock).mockReturnValue(true);
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  setCurrentLanguage("en");
});

const checked = (el: { props: Record<string, any> }) =>
  el.props.accessibilityState.checked;

it("lists both languages with the one in use picked", () => {
  const view = renderWithTheme(<LanguageContainer />);
  expect(view.getByText("Language")).toBeTruthy();
  expect(view.getByText("English (UK)")).toBeTruthy();
  expect(view.getByText("German")).toBeTruthy();
  expect(checked(view.getByTestId("language-en"))).toBe(true);
  expect(checked(view.getByTestId("language-de"))).toBe(false);
  expect(view.getByTestId("language-footer").props.children).toContain(
    "Your phone’s language is used until you pick one.",
  );
});

it("switches the page at once, says so, and saves it to the account", () => {
  const view = renderWithTheme(<LanguageContainer />);
  fireEvent.press(view.getByTestId("language-de"));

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

it("switches offline too, and says what follows later", () => {
  (useOnlineStatus as jest.Mock).mockReturnValue(false);
  const view = renderWithTheme(<LanguageContainer />);
  expect(view.queryByTestId("language-offline")).toBeNull();
  fireEvent.press(view.getByTestId("language-de"));
  expect(view.getByTestId("language-offline")).toBeTruthy();
  expect(view.getByText(/Übungsnamen folgen/)).toBeTruthy();
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toHaveLength(1);
});

it("does nothing when the language in use is pressed", () => {
  const view = renderWithTheme(<LanguageContainer />);
  fireEvent.press(view.getByTestId("language-en"));
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toHaveLength(0);
  expect(view.queryByText("Persistence is now in English")).toBeNull();
});

/** Its own language could arrive later and replace the one on screen. */
it.each([
  ["has another language", "de"],
  ["has none", null],
] as const)("saves the language in use when the account %s", (_name, held) => {
  storage.cacheProfilePage(USER, {
    ...PROFILE_PAGE_FIXTURE,
    profile: { ...PROFILE_PAGE_FIXTURE.profile, language: held },
  });
  const view = renderWithTheme(<LanguageContainer />);
  fireEvent.press(view.getByTestId("language-en"));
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
});

it("sends a language again when the app had stopped trying to", () => {
  const view = renderWithTheme(<LanguageContainer />);
  fireEvent.press(view.getByTestId("language-de"));
  // Still on its way, so pressing it again adds nothing.
  fireEvent.press(view.getByTestId("language-de"));
  const [refused, ...others] = storage.getPendingMutations();
  expect(others).toEqual([]);
  storage.markMutationPermanentlyFailed(refused!.id, "refused");
  expect(storage.getPendingMutations()).toEqual([]);

  fireEvent.press(view.getByTestId("language-de"));
  expect(
    storage.getPendingMutations().map((e) => JSON.parse(e.payload)),
  ).toEqual([{ language: "de" }]);
  expect(storage.getFailedExhaustedEntries()).toEqual([]);
});

it("saves the language in use when the account isn't loaded yet", () => {
  storage = new InMemoryStorageAdapter();
  (useAdapters as jest.Mock).mockReturnValue({ storage });
  const view = renderWithTheme(<LanguageContainer />);
  fireEvent.press(view.getByTestId("language-en"));
  expect(storage.getQueuedEntriesForEntity("profile", USER)).toHaveLength(1);
});

it("saves nothing signed out, or while German is hidden", () => {
  storage = new InMemoryStorageAdapter();
  (useAdapters as jest.Mock).mockReturnValue({ storage });
  const enqueue = jest.spyOn(storage, "enqueueMutation");
  mockExtra.appVariant = "production";
  const hidden = renderWithTheme(<LanguageContainer />);
  fireEvent.press(hidden.getByTestId("language-en"));
  hidden.unmount();
  mockExtra.appVariant = "staging";
  (useAuth as jest.Mock).mockReturnValue({ session: null });
  const signedOut = renderWithTheme(<LanguageContainer />);
  fireEvent.press(signedOut.getByTestId("language-en"));
  expect(enqueue).not.toHaveBeenCalled();
});

it("goes back", () => {
  const view = renderWithTheme(<LanguageContainer />);
  fireEvent.press(view.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});
