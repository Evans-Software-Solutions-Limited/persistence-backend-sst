/**
 * PER-246 H1–H10 in the chat: the client is asked once, nothing is translated
 * until the server has saved a yes, and the coach is only told it isn't on.
 */
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { act, fireEvent, waitFor, within } from "@testing-library/react-native";
import { setCurrentLanguage, t } from "@persistence/i18n";

import {
  signedTranslation,
  TEST_TRANSLATION_KEY,
} from "@/adapters/chat/__tests__/signedTranslation";
import type { ChatMessage } from "@/domain/models/chat";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import { ok } from "@/shared/errors";
import { useUserMode } from "@/state/user-mode";
import { ChatThreadContainer } from "@/ui/containers/ChatThreadContainer";
import { useChatStatus } from "@/ui/hooks/useChatSession";
import { TranslationConsentSheet } from "@/ui/presenters/translation/TranslationConsentSheet";
import { channel, chatHarness, ME, message } from "./chatTestKit";
import { agreedOn, consentOf } from "./translationConsentKit";

let mockFocus: (() => void) | null = null;
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ channelId: "coach-rel-1" }),
  useFocusEffect: (focus: () => void) => {
    mockFocus = focus;
  },
}));
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => ({ mine: { workouts: [] } }),
}));
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => ({ cache: { mine: [] } }),
}));
jest.mock("@/ui/hooks/useCoachForms", () => ({
  useCoachFormsLibrary: () => ({ data: { forms: [] } }),
}));

const GERMAN = "Wie hat sich dein Knie angefühlt?";
const ENGLISH = "How did your knee feel?";
const translation = {
  status: "translated" as const,
  language: "en",
  sourceLanguage: "de",
  text: ENGLISH,
};
const theirs = (over: Partial<ChatMessage> = {}) =>
  message("m1", "coach-1", 1, {
    text: GERMAN,
    senderLanguage: "de",
    ...over,
  });

beforeEach(() => {
  mockFocus = null;
  useChatStatus.setState({ status: "idle", openChannelId: null });
  useUserMode.setState({ mode: "athlete" });
});
afterEach(() => act(() => setCurrentLanguage("en")));

async function open(
  consents: TranslationConsent[],
  opts: {
    messages?: ChatMessage[];
    online?: boolean;
    key?: string | null;
    state?: "active" | "frozen";
    name?: string | null;
  } = {},
) {
  const messages = opts.messages ?? [theirs({ translation })];
  const name = opts.name === undefined ? "Jordan Reid" : opts.name;
  const h = chatHarness({
    online: opts.online,
    channels: [
      channel({
        state: opts.state ?? "active",
        otherParty: { id: "coach-1", name, avatarUrl: null },
      }),
    ],
  });
  h.api.chatToken = {
    ...h.api.chatToken,
    translationKey: opts.key === undefined ? TEST_TRANSLATION_KEY : opts.key,
  };
  h.api.translationConsents = consents;
  if (opts.online === false) {
    h.storage.cacheTranslationConsents(ME, consents);
    h.storage.cacheChatThreads(ME, [
      {
        ...h.api.chatChannels[0]!,
        lastMessage: null,
        unread: 0,
        otherLastReadAt: null,
      },
    ]);
    h.storage.cacheChatMessages(ME, "coach-rel-1", messages);
  }
  h.chat.server.set("coach-rel-1", messages);
  const v = h.render(<ChatThreadContainer />);
  await act(async () => {});
  return { h, v };
}

const press = (el: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => void fireEvent.press(el));
const queuedNo = (h: { storage: ReturnType<typeof chatHarness>["storage"] }) =>
  h.storage
    .getUncompletedMutations()
    .filter((e) => e.entityType === "translation_consent")
    .map((e) => JSON.parse(e.payload).choice);

describe("the client (H1–H5, H10)", () => {
  it("is asked, and sees everything as written until then", async () => {
    const { v } = await open([consentOf()]);
    expect(v.getByText("Jordan writes in German")).toBeTruthy();
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();
    expect(v.queryByTestId("translation-off-line")).toBeNull();
  });

  it("a coach with no name isn't called by the first word of a fallback", async () => {
    const { v } = await open([consentOf({ other: { name: null } })], {
      name: null,
    });
    expect(
      v.getByText(
        t("account:translationConsent.prompt.writes.de", {
          name: t("together:chat.yourCoach"),
        }),
      ),
    ).toBeTruthy();
  });

  it("agreeing takes the tick, and shows translations once it is saved", async () => {
    const { h, v } = await open([consentOf()]);
    await press(v.getByTestId("translation-prompt-turn-on"));
    // Opening the sheet isn't agreeing, and nor is pressing without a tick.
    const confirm = () => v.getByTestId("translation-consent-confirm");
    await press(confirm());
    expect(h.api.translationChoices).toEqual([]);

    let answer!: () => void;
    const reached = new Promise<void>((r) => (answer = r));
    const save = h.api.saveTranslationConsent.bind(h.api);
    h.api.saveTranslationConsent = async (...a) => {
      await reached;
      return save(...a);
    };
    await press(v.getByTestId("translation-consent-checkbox"));
    await press(confirm());
    // On its way: still as written, and closing isn't a no.
    expect(v.queryByText(ENGLISH)).toBeNull();
    await press(v.getByTestId("translation-consent-dismiss"));
    expect(v.getByTestId("translation-consent-sheet")).toBeTruthy();
    await act(async () => answer());
    expect(h.api.translationChoices).toEqual([
      { relationshipId: "rel-1", choice: "agree", source: "chat" },
    ]);
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.queryByTestId("translation-prompt")).toBeNull();
    await waitFor(() =>
      expect(v.queryByTestId("translation-consent-sheet")).toBeNull(),
    );
    expect(queuedNo(h)).toEqual([]);
  });

  it("the sheet says earlier messages count, and its buttons scroll with the text", async () => {
    const { v } = await open([consentOf()]);
    await press(v.getByTestId("translation-prompt-turn-on"));
    // At large text sizes the text is taller than the sheet.
    const body = within(v.UNSAFE_getByType(BottomSheetScrollView));
    expect(
      body.getByText(/This includes up to 100 of your most recent messages\.$/),
    ).toBeTruthy();
    for (const id of ["checkbox", "confirm", "dismiss"])
      expect(body.getByTestId(`translation-consent-${id}`)).toBeTruthy();
  });

  it("the tick starts empty every time the sheet opens", async () => {
    const { v } = await open([consentOf({ state: "off" })]);
    const ticked = () =>
      v.getByTestId("translation-consent-checkbox").props.accessibilityState
        .checked;
    await press(v.getByTestId("translation-off-turn-on"));
    expect(ticked()).toBe(false);
    await press(v.getByTestId("translation-consent-checkbox"));
    expect(ticked()).toBe(true);
    await press(v.getByTestId("translation-consent-dismiss"));
    await press(v.getByTestId("translation-off-turn-on"));
    expect(ticked()).toBe(false);
  });

  it.each(["translation-prompt-not-now", "translation-consent-dismiss"])(
    "%s: only the quiet line is left, now and after a refresh",
    async (button) => {
      const { h, v } = await open([consentOf()], { online: false });
      if (button === "translation-consent-dismiss") {
        await press(v.getByTestId("translation-prompt-turn-on"));
      }
      await press(v.getByTestId(button));
      expect(v.queryByTestId("translation-prompt")).toBeNull();
      expect(v.getByText("Translation is off")).toBeTruthy();
      expect(queuedNo(h)).toEqual(["not_now"]);
      // The server hasn't had it yet; the answer still stands.
      await act(async () => h.netInfo.setConnected(true));
      expect(v.queryByTestId("translation-prompt")).toBeNull();
      expect(v.getByTestId("translation-off-line")).toBeTruthy();
    },
  );

  it("offline: agreeing fails, says so, keeps the tick, and translates nothing", async () => {
    const { h, v } = await open([consentOf()]);
    h.api.translationChoiceErrors = [
      { kind: "api", code: "network", message: "offline" },
      { kind: "api", code: "server", status: 409, message: "wording" },
    ];
    await press(v.getByTestId("translation-prompt-turn-on"));
    await press(v.getByTestId("translation-consent-checkbox"));
    await press(v.getByTestId("translation-consent-confirm"));
    expect(
      v.getByText(t("account:translationConsent.sheet.failed")),
    ).toBeTruthy();
    expect(
      v.getByTestId("translation-consent-checkbox").props.accessibilityState
        .checked,
    ).toBe(true);
    expect(v.queryByText(ENGLISH)).toBeNull();
    expect(h.storage.getCachedTranslationConsents(ME)![0]!.state).toBe("ask");

    // The wording changed on the server: nothing to agree to here.
    await press(v.getByTestId("translation-consent-confirm"));
    expect(v.getByText(t("errors:consent_wording_changed"))).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
  });

  it.each([
    ["ask", { code: "network" }, ["not_now"]],
    ["off", { code: "network" }, ["not_now"]],
    ["off", { code: "server", status: 500 }, ["not_now"]],
    // Refused outright: they had already said no, and still have.
    ["off", { code: "server", status: 409 }, []],
  ] as const)(
    "from %s, Not now after a yes that failed (%j) says %j",
    async (state, error, said) => {
      const { h, v } = await open([consentOf({ state })]);
      h.api.translationChoiceErrors = [
        { kind: "api", message: "failed", ...error },
      ];
      await press(
        v.getByTestId(
          state === "ask"
            ? "translation-prompt-turn-on"
            : "translation-off-turn-on",
        ),
      );
      await press(v.getByTestId("translation-consent-checkbox"));
      await press(v.getByTestId("translation-consent-confirm"));
      await press(v.getByTestId("translation-consent-dismiss"));
      expect(queuedNo(h)).toEqual(said);
      expect(v.getByText("Translation is off")).toBeTruthy();
    },
  );

  it("swiped away while a yes is on its way: a no only if it fails", async () => {
    for (const works of [true, false]) {
      const { h, v } = await open([consentOf()]);
      let answer!: () => void;
      const reached = new Promise<void>((r) => (answer = r));
      const save = h.api.saveTranslationConsent.bind(h.api);
      h.api.saveTranslationConsent = async (...a) => {
        await reached;
        if (!works) throw new Error("lost");
        return save(...a);
      };
      await press(v.getByTestId("translation-prompt-turn-on"));
      await press(v.getByTestId("translation-consent-checkbox"));
      await press(v.getByTestId("translation-consent-confirm"));
      await act(async () =>
        v.UNSAFE_getByType(TranslationConsentSheet).props.onClose(),
      );
      expect(queuedNo(h)).toEqual([]);
      await act(async () => answer());
      expect(queuedNo(h)).toEqual(works ? [] : ["not_now"]);
      expect(v.queryByTestId("translation-prompt")).toBeNull();
      v.unmount();
    }
  });

  it("someone who also coaches their coach is asked about their own side", async () => {
    const { v } = await open([
      agreedOn({ relationshipId: "rel-2", role: "coach" }),
      consentOf(),
    ]);
    expect(v.getByTestId("translation-prompt")).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
  });

  it("isn't asked once coaching has ended", async () => {
    const { v } = await open([consentOf()], { state: "frozen" });
    expect(v.queryByTestId("translation-prompt")).toBeNull();
  });

  it("switched off: no prompt, no line, and nothing is asked of the server", async () => {
    for (const state of ["ask", "off"] as const) {
      const { h, v } = await open([consentOf({ state })], { key: null });
      expect(v.queryByTestId("translation-prompt")).toBeNull();
      expect(v.queryByTestId("translation-off-line")).toBeNull();
      expect(h.api.translationConsentsCalls).toBe(0);
      v.unmount();
    }
  });

  it("not knowing means not translated", async () => {
    const { h, v } = await open([]);
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
    // Agreed with another coach: that isn't this one.
    h.api.translationConsents = [
      agreedOn({ relationshipId: "rel-2", other: { id: "coach-2" } }),
    ];
    await act(async () => {
      mockFocus!();
      mockFocus!();
    });
    expect(h.api.translationConsentsCalls).toBeGreaterThan(1);
    expect(v.queryByText(ENGLISH)).toBeNull();
  });

  it("earlier messages wait from the moment they agreed, not from when they were sent", async () => {
    const { v } = await open([agreedOn({ since: new Date().toISOString() })], {
      messages: [theirs()],
    });
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();
  });
});

describe("the coach (H9)", () => {
  const coach = (over: Partial<TranslationConsent> = {}) =>
    consentOf({ role: "coach", state: "off", ...over });
  beforeEach(() => useUserMode.setState({ mode: "coach" }));

  it("reads it as written, is told so, and has nothing to press", async () => {
    const { v } = await open([coach()], {
      messages: [
        theirs({ translation }),
        theirs({ id: "m2", text: "👍" }),
        message("m3", ME, 3, { text: "Thanks" }),
      ],
    });
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
    expect(v.getByText("Translation not turned on")).toBeTruthy();
    expect(v.getAllByText("Not translated")).toHaveLength(1);
    expect(v.queryByText("Turn on")).toBeNull();
    expect(v.queryByText("Try again")).toBeNull();
    expect(v.queryByTestId("translation-prompt")).toBeNull();
    expect(v.queryByTestId("translation-off-line")).toBeNull();
  });

  it("sees translations once the client turns it on while the thread is open", async () => {
    const { h, v } = await open([coach()], { messages: [theirs()] });
    expect(v.getByText("Not translated")).toBeTruthy();
    h.api.translationConsents = [coach({ state: "on" })];
    const send = (m: ChatMessage) =>
      act(async () =>
        h.chat.emit({ type: "updated", channelId: "coach-rel-1", message: m }),
      );
    await send(theirs({ translation }));
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.queryByText("Not translated")).toBeNull();

    // And as written again when they turn it off, from the removal alone.
    h.api.translationConsents = [coach()];
    await send(theirs());
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.getByText("Not translated")).toBeTruthy();
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();
  });

  it("a Try again that fails checks whether it is still agreed", async () => {
    const waiting = theirs();
    const { h, v } = await open([coach({ state: "on" })], {
      messages: [waiting],
    });
    h.api.translationConsents = [coach()];
    await press(v.getByText("Try again"));
    expect(v.getByText("Not translated")).toBeTruthy();
    expect(v.queryByText("Try again")).toBeNull();
  });

  it("a Try again that works leaves the agreement alone", async () => {
    const waiting = theirs();
    const { h, v } = await open([coach({ state: "on" })], {
      messages: [waiting],
    });
    const before = h.api.translationConsentsCalls;
    h.api.chatTranslationResults.push(
      ok({
        status: "translated",
        translation: signedTranslation(waiting, translation),
      }),
    );
    await press(v.getByText("Try again"));
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(h.api.translationConsentsCalls).toBe(before);
  });
});
