import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import {
  currentLanguage,
  onLanguageChange,
  setCurrentLanguage,
} from "@persistence/i18n";
// Not for apps to call, so the package does not export it.
import { downloadWhenLoaded } from "../../../../i18n/src/translate";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { MarketingFooter } from "@/marketing/MarketingFooter";
import { languagesOffered, restoreLanguage } from "@/lib/language";
import { renderPage } from "@/test-utils";
import { saveSession } from "../api/coachAuth";
import type { CoachProfile } from "../api/types";
import { coachKeys } from "../hooks/coachQueries";
import { CoachLayout } from "../shell/CoachLayout";
import { YouApiContext, type YouApi } from "../you/api";
import { currentPath, fakeApi, renderCoach, setOnline } from "./helpers";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const COACH: CoachProfile = {
  id: "coach-1",
  fullName: "Ellie Hart",
  avatarUrl: null,
  role: "personal_trainer",
  language: "en",
};
const browser = (...languages: string[]) =>
  vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);

function open({
  updateProfile = vi.fn().mockResolvedValue(COACH),
  management = vi.fn().mockResolvedValue(null),
  translationConsents = vi.fn().mockResolvedValue([]),
  ...profile
}: {
  updateProfile?: ReturnType<typeof vi.fn>;
  management?: ReturnType<typeof vi.fn>;
  translationConsents?: ReturnType<typeof vi.fn>;
  language?: CoachProfile["language"];
} = {}) {
  const { queryClient } = renderCoach(
    <YouApiContext.Provider
      value={{ updateProfile, management } as unknown as YouApi}
    >
      <CoachLayout />
    </YouApiContext.Provider>,
    {
      route: "/coach/clients",
      path: "/coach/clients",
      api: fakeApi({
        translationConsents,
        profile: vi.fn().mockResolvedValue({ ...COACH, ...profile }),
      }),
    },
  );
  return { updateProfile, management, queryClient };
}
const openMenu = async () => {
  const button = await screen.findByRole("button", { name: /Ellie Hart/ });
  fireEvent.click(button);
  return button;
};

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
  setCurrentLanguage("en");
  vi.stubEnv("VITE_SHOW_UNRELEASED_LANGUAGES", "1");
  browser("en-GB");
  const part = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  saveSession({
    accessToken: `${part({})}.${part({ exp: 9_999_999_999 })}.s`,
    refreshToken: null,
    expiresAt: 9_999_999_999,
    email: "ellie@example.com",
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  act(() => setCurrentLanguage("en"));
  document.documentElement.lang = "en";
});

describe("in production, while German is hidden", () => {
  beforeEach(() => vi.stubEnv("VITE_SHOW_UNRELEASED_LANGUAGES", ""));

  it("stays in English with no menu, and saves nothing", async () => {
    browser("de-DE");
    localStorage.setItem("persistence.language", "de");
    await restoreLanguage();
    const { updateProfile } = open({ language: null });
    expect(await screen.findByText("Ellie Hart")).toBeTruthy();
    expect(languagesOffered()).toEqual(["en"]);
    expect(currentLanguage()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(screen.queryByRole("button", { name: /Ellie Hart/ })).toBeNull();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("shows no language list in the marketing footer", () => {
    renderPage(<MarketingFooter />);
    expect(screen.queryByText("Language")).toBeNull();
    expect(screen.queryByRole("button", { name: "Deutsch" })).toBeNull();
  });
});

describe("the page's language", () => {
  it("starts from the browser, then from the last one used", async () => {
    browser("de-DE");
    await restoreLanguage();
    expect(currentLanguage()).toBe("de");
    expect(document.documentElement.lang).toBe("de");
    localStorage.setItem("persistence.language", "en");
    await restoreLanguage();
    expect(currentLanguage()).toBe("en");
  });

  it("still opens and switches when storage is blocked", async () => {
    renderPage(<MarketingFooter />);
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    await restoreLanguage();
    expect(currentLanguage()).toBe("en");
    fireEvent.click(screen.getByRole("button", { name: "Deutsch" }));
    expect(await screen.findByText("Sprache")).toBeTruthy();
    expect(currentLanguage()).toBe("de");
  });

  it("follows the coach's account", async () => {
    const { updateProfile } = open({ language: "de" });
    expect(await screen.findByText("Kunden")).toBeTruthy();
    expect(document.documentElement.lang).toBe("de");
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("saves the browser's to an account with none, once", async () => {
    browser("de-DE");
    const { updateProfile } = open({ language: null });
    expect(await screen.findByText("Kunden")).toBeTruthy();
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({ language: "de" }),
    );
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });

  it("changes nothing when the server didn't send one", async () => {
    browser("de-DE");
    const { updateProfile } = open({ language: undefined });
    expect(await screen.findByText("Clients")).toBeTruthy();
    expect(updateProfile).not.toHaveBeenCalled();
  });
});

describe("the account menu (canvas W2)", () => {
  it("holds settings, billing, both languages and sign out", async () => {
    open({
      management: vi.fn().mockResolvedValue({
        link: {
          managementUrl: "https://apps.apple.com/account/subscriptions",
          store: "app_store",
        },
        webPlan: null,
      }),
    });
    await openMenu();
    expect(
      screen
        .getByRole("menuitem", { name: "Account settings" })
        .getAttribute("href"),
    ).toBe("/coach/you");
    const billing = screen.getByRole("menuitem", { name: "Billing" });
    expect(billing.getAttribute("href")).toBe(COACH_PLANS_PATH);
    await waitFor(() =>
      expect(billing.getAttribute("href")).toBe(
        "https://apps.apple.com/account/subscriptions",
      ),
    );
    expect(
      screen
        .getByRole("menuitemradio", { name: /English/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(currentPath()).toBe("/coach/login"));
  });

  it("sends Billing to the You place for a plan bought on the website", async () => {
    open({
      management: vi.fn().mockResolvedValue({
        link: null,
        webPlan: {
          id: "row-1",
          periodEndsAt: null,
          cancelled: false,
          pastDue: false,
        },
      }),
    });
    await openMenu();
    const billing = screen.getByRole("menuitem", { name: "Billing" });
    await waitFor(() =>
      expect(billing.getAttribute("href")).toBe("/coach/you"),
    );
  });

  it("switches and saves", async () => {
    const { updateProfile } = open();
    await openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Deutsch/ }));
    expect(await screen.findByText("Kunden")).toBeTruthy();
    expect(localStorage.getItem("persistence.language")).toBe("de");
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({ language: "de" }),
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Deutsch/ }));
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });

  it("asks again which clients use another language (PER-246)", async () => {
    const translationConsents = vi.fn().mockResolvedValue([]);
    open({ translationConsents });
    await waitFor(() => expect(translationConsents).toHaveBeenCalled());
    const before = translationConsents.mock.calls.length;
    await openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Deutsch/ }));
    await waitFor(() =>
      expect(translationConsents.mock.calls.length).toBeGreaterThan(before),
    );
  });

  it("goes back, and says so, when it can't be saved", async () => {
    open({ updateProfile: vi.fn().mockRejectedValue(new Error("down")) });
    await openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Deutsch/ }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We couldn't save your language. Try again.",
    );
    expect(screen.getByText("Clients")).toBeTruthy();
    // Nothing brings the German back afterwards.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(currentLanguage()).toBe("en");
    expect(screen.getByText("Clients")).toBeTruthy();
  });

  it("works from the keyboard", async () => {
    open();
    const button = await openMenu();
    const menu = screen.getByRole("menu", { name: "Your account" });
    const on = () => document.activeElement?.textContent;
    expect(on()).toBe("Account settings");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(on()).toBe("Billing");
    fireEvent.keyDown(menu, { key: "End" });
    expect(on()).toBe("Sign out");
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(on()).toBe("Account settings");
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(on()).toBe("Sign out");
    fireEvent.keyDown(menu, { key: "Home" });
    fireEvent.keyDown(menu, { key: "a" });
    expect(on()).toBe("Account settings");
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("closes on a press outside and on Tab, not inside", async () => {
    open();
    await openMenu();
    fireEvent.pointerDown(screen.getByText("Language"));
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    await openMenu();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));

/** A server whose saves end when told to, and what it holds. */
async function start({
  held = null,
  germanLoads = false,
}: { held?: CoachProfile["language"]; germanLoads?: boolean } = {}) {
  browser("de-DE");
  let arrive = () => {};
  if (germanLoads) {
    const text = new Promise<object>((resolve) => (arrive = () => resolve({})));
    downloadWhenLoaded("de", () => text);
  }
  const account = { language: held };
  const sent: { language: string; end: (ok: boolean) => Promise<void> }[] = [];
  const updateProfile = vi.fn(
    ({ language }: { language: "en" | "de" }) =>
      new Promise((resolve, reject) => {
        sent.push({
          language,
          end: async (ok) => {
            if (ok) account.language = language;
            if (ok) resolve(COACH);
            else reject(new Error("down"));
            await settle();
          },
        });
      }),
  );
  const { queryClient } = open({ language: held, updateProfile });
  expect(
    await screen.findByText(germanLoads ? "Clients" : "Kunden"),
  ).toBeTruthy();
  await openMenu();
  const shown: string[] = [];
  const stop = onLanguageChange(() => shown.push(currentLanguage()));
  onTestFinished(stop);
  const pick = async (name: RegExp) => {
    fireEvent.click(screen.getByRole("menuitemradio", { name }));
    await settle();
  };
  const cached = () =>
    queryClient.getQueryData<CoachProfile>(coachKeys.profile)?.language;
  const german = async () => {
    arrive();
    await settle();
  };
  return { account, sent, shown, pick, cached, german, queryClient };
}

/**
 * A coach with no saved language and a German browser: the workspace saves
 * "de" by itself, and the coach picks English. The menu's save waits for the
 * browser's, so these are the only orders of the four outcomes that can happen:
 *
 * 1. browser's ends, then the pick, then the pick's save ends (2 x 2)
 * 2. the pick, then the browser's ends, then the pick's save ends (2 x 2)
 *
 * The pick's save ending first can't happen: it hasn't been sent.
 */
describe("the browser's language and a choice in the menu", () => {
  const ORDERS = [true, false].flatMap((pickedFirst) =>
    [true, false].flatMap((browserOk) =>
      [true, false].map((menuOk) => ({ pickedFirst, browserOk, menuOk })),
    ),
  );
  it.each(ORDERS)(
    "agree at the end: picked first $pickedFirst, browser's saved $browserOk, choice saved $menuOk",
    async ({ pickedFirst, browserOk, menuOk }) => {
      const { account, sent, shown, pick, cached } = await start();
      if (pickedFirst) {
        await pick(/English/);
        expect(screen.getByText("Clients")).toBeTruthy();
        // Not sent until the browser's has ended.
        expect(sent.map((s) => s.language)).toEqual(["de"]);
        await sent[0].end(browserOk);
        // The browser's changed neither the page nor the cache.
        expect(currentLanguage()).toBe("en");
        expect(cached()).toBeNull();
      } else {
        await sent[0].end(browserOk);
        expect(cached()).toBe(browserOk ? "de" : null);
        await pick(/English/);
      }
      expect(sent.map((s) => s.language)).toEqual(["de", "en"]);
      await sent[1].end(menuOk);

      const held = menuOk ? "en" : browserOk ? "de" : null;
      expect(account.language).toBe(held);
      expect(cached()).toBe(held);
      // With none saved, the page is back in the browser's language.
      expect(currentLanguage()).toBe(held ?? "de");
      expect(shown).toEqual(menuOk ? ["en"] : ["en", "de"]);
      expect(screen.queryByRole("alert") !== null).toBe(!menuOk);
      expect(sent).toHaveLength(2);
    },
  );

  it("keeps the last of several quick choices, and sends no other", async () => {
    const { account, sent, shown, pick, cached } = await start();
    await pick(/English/);
    await pick(/Deutsch/);
    await pick(/English/);
    await sent[0].end(true);
    expect(sent.map((s) => s.language)).toEqual(["de", "en"]);
    await sent[1].end(true);
    expect([account.language, cached(), currentLanguage()]).toEqual([
      "en",
      "en",
      "en",
    ]);
    expect(shown).toEqual(["en", "de", "en"]);
  });

  it("goes back to an earlier choice that was saved", async () => {
    const { account, sent, pick, cached } = await start();
    await sent[0].end(false);
    await pick(/English/);
    await pick(/Deutsch/);
    await sent[1].end(true);
    await sent[2].end(false);
    expect([account.language, cached(), currentLanguage()]).toEqual([
      "en",
      "en",
      "en",
    ]);
  });

  it("isn't undone by a read of the profile while it's being saved", async () => {
    const { sent, shown, pick, cached, queryClient } = await start();
    await pick(/English/);
    await sent[0].end(true);
    act(() => {
      queryClient.setQueryData<CoachProfile>(coachKeys.profile, {
        ...COACH,
        language: "de",
      });
    });
    await settle();
    expect(currentLanguage()).toBe("en");
    await sent[1].end(true);
    expect(cached()).toBe("en");
    expect(shown).toEqual(["en"]);
  });
});

/** What to compare is the language on its way, not only the one on screen. */
describe("a click while something is under way", () => {
  const NAMES = { en: /English/, de: /Deutsch/ };
  const tick = () =>
    screen.getAllByRole("menuitemradio", { checked: true })[0].textContent;

  const STATES = [
    { state: "the browser's language loads", held: null, germanLoads: true },
    { state: "the account's language loads", held: "de", germanLoads: true },
    { state: "the automatic save runs", held: null, germanLoads: false },
  ] as const;
  const CLICKS = STATES.flatMap((s) =>
    (["en", "de"] as const).flatMap((clicked) =>
      (s.germanLoads ? [true, false] : [true]).map((textFirst) => ({
        ...s,
        clicked,
        textFirst,
        ticked: (clicked === "en") === s.germanLoads,
      })),
    ),
  );
  it.each(CLICKS)(
    "keeps $clicked (ticked: $ticked) while $state, text first: $textFirst",
    async ({ held, germanLoads, clicked, textFirst, ticked }) => {
      const { account, sent, shown, pick, cached, german } = await start({
        held,
        germanLoads,
      });
      expect(NAMES[clicked].test(tick() ?? "")).toBe(ticked);
      await pick(NAMES[clicked]);
      let ended = 0;
      const endSaves = async () => {
        while (ended < sent.length) await sent[ended++].end(true);
      };
      if (!textFirst) await endSaves();
      await german();
      await endSaves();

      expect([account.language, cached(), currentLanguage()]).toEqual([
        clicked,
        clicked,
        clicked,
      ]);
      // The page went straight there, or stayed.
      expect(shown).toEqual(ticked ? [] : [clicked]);
      expect(sent.map((s) => s.language)).toEqual(
        held ? [clicked] : ["de", clicked],
      );
      expect(screen.queryByRole("alert")).toBeNull();

      // All settled: the ticked one asks for nothing more.
      await pick(NAMES[clicked]);
      expect(sent).toHaveLength(ended);
    },
  );

  it("follows the account when the ticked language can't be saved", async () => {
    const { account, sent, pick, cached, german } = await start({
      germanLoads: true,
    });
    await pick(/English/);
    await sent[0].end(true);
    await sent[1].end(false);
    await german();
    expect([account.language, cached(), currentLanguage()]).toEqual([
      "de",
      "de",
      "de",
    ]);
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("saves the ticked language to an account that still has none", async () => {
    const { account, sent, pick, cached } = await start();
    await sent[0].end(false);
    await pick(/Deutsch/);
    await sent[1].end(true);
    expect([account.language, cached()]).toEqual(["de", "de"]);
  });

  it("sends nothing for the ticked language when the server didn't say", async () => {
    const { updateProfile } = open({ language: undefined });
    await openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /English/ }));
    await settle();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("keeps the footer's ticked language too", async () => {
    let arrive = () => {};
    const text = new Promise<object>((resolve) => (arrive = () => resolve({})));
    downloadWhenLoaded("de", () => text);
    renderPage(<MarketingFooter />);
    fireEvent.click(screen.getByRole("button", { name: "Deutsch" }));
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    arrive();
    await settle();
    expect(currentLanguage()).toBe("en");
    expect(localStorage.getItem("persistence.language")).toBe("en");
  });
});
