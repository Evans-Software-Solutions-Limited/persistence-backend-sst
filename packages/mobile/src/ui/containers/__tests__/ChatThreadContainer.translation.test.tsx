import { act, fireEvent } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { setCurrentLanguage } from "@persistence/i18n";

import * as popUps from "@/ui/components/foundation/popUpQueue";
import {
  signedTranslation,
  TEST_TRANSLATION_KEY,
} from "@/adapters/chat/__tests__/signedTranslation";
import type { ChatMessage } from "@/domain/models/chat";
import { fail, ok } from "@/shared/errors";
import { useUserMode } from "@/state/user-mode";
import { ChatThreadContainer } from "@/ui/containers/ChatThreadContainer";
import { useChatStatus } from "@/ui/hooks/useChatSession";
import { channel, chatHarness, ME, message } from "./chatTestKit";
import { agreedOn } from "./translationConsentKit";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ channelId: "coach-rel-1" }),
  useFocusEffect: jest.fn(),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
jest.mock("@/ui/hooks/useWorkouts", () => ({
  useWorkouts: () => ({ mine: { workouts: [] } }),
}));
jest.mock("@/ui/hooks/useNutritionPlans", () => ({
  useNutritionPlans: () => ({ cache: { mine: [] } }),
}));
jest.mock("@/ui/hooks/useCoachForms", () => ({
  useCoachFormsLibrary: () => ({ data: { forms: [] } }),
}));

const copy = jest.mocked(Clipboard.setStringAsync);

beforeEach(() => {
  copy.mockReset();
  copy.mockResolvedValue(true);
  useChatStatus.setState({ status: "idle", openChannelId: null });
  useUserMode.setState({ mode: "athlete" });
});
afterEach(() => act(() => setCurrentLanguage("en")));

const GERMAN = "Wie hat sich dein Knie angefühlt?";
const ENGLISH = "How did your knee feel?";
const translation = {
  status: "translated" as const,
  language: "en",
  sourceLanguage: "de",
  text: ENGLISH,
};
const fromCoach = (over: Partial<ChatMessage> = {}) =>
  message("m1", "coach-1", 1, {
    text: GERMAN,
    senderLanguage: "de",
    translation,
    ...over,
  });
const mine = message("m2", ME, 2, { text: "A bit tight." });

async function open(
  messages: ChatMessage[],
  opts: {
    key?: string | null;
    online?: boolean;
    state?: "active" | "frozen";
    name?: string | null;
  } = {},
) {
  const h = chatHarness({
    online: opts.online,
    channels: [
      channel({
        state: opts.state ?? "active",
        otherParty: {
          id: "coach-1",
          name: opts.name === undefined ? "Jordan Reid" : opts.name,
          avatarUrl: null,
        },
      }),
    ],
  });
  h.api.chatToken = {
    ...h.api.chatToken,
    translationKey: opts.key === undefined ? TEST_TRANSLATION_KEY : opts.key,
  };
  // Agreed: what happens without that is in the consent tests.
  h.api.translationConsents = [agreedOn()];
  if (opts.online === false) {
    h.storage.cacheTranslationConsents(ME, h.api.translationConsents);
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

describe("translated messages (PER-246, M1–M7)", () => {
  it("shows the translation and swaps that one message to the original and back", async () => {
    const other = fromCoach({
      id: "m3",
      text: "Guten Morgen.",
      translation: { ...translation, text: "Good morning." },
    });
    const { v } = await open([fromCoach(), mine, other]);
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.queryByText(GERMAN)).toBeNull();
    expect(v.getAllByText("Translated from German")).toHaveLength(2);
    // The reader's own message is never marked.
    expect(v.queryByTestId("chat-translation-m2")).toBeNull();

    fireEvent.press(v.getByTestId("chat-translation-action-m1"));
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
    expect(v.getByText("Original · German")).toBeTruthy();
    expect(v.getByText("Good morning.")).toBeTruthy();

    fireEvent.press(v.getByText("Show translation"));
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.queryByText(GERMAN)).toBeNull();
  });

  it("a coach reading German sees the same line in German", async () => {
    act(() => setCurrentLanguage("de"));
    useUserMode.setState({ mode: "coach" });
    const { v } = await open([
      fromCoach({
        text: "The knee was fine.",
        senderLanguage: "en",
        translation: {
          status: "translated",
          language: "de",
          sourceLanguage: "en",
          text: "Dem Knie ging es gut.",
        },
      }),
    ]);
    expect(v.getByText("Dem Knie ging es gut.")).toBeTruthy();
    expect(v.getByText("Aus dem Englischen übersetzt")).toBeTruthy();
    fireEvent.press(v.getByText("Original anzeigen"));
    expect(v.getByText("Original · Englisch")).toBeTruthy();
    expect(v.getByText("Übersetzung anzeigen")).toBeTruthy();
  });

  it("holding a translated message offers the original and a copy of what is on screen", async () => {
    const { v } = await open([fromCoach(), mine]);
    expect(v.queryByTestId("chat-translated-m2")).toBeNull();
    fireEvent(v.getByTestId("chat-translated-m1"), "longPress");
    expect(v.getByText("German, as Jordan wrote it")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByText("Copy translation"));
    });
    expect(copy).toHaveBeenLastCalledWith(ENGLISH);

    fireEvent(v.getByTestId("chat-translated-m1"), "longPress");
    fireEvent.press(v.getByTestId("chat-translation-swap"));
    expect(v.getByText(GERMAN)).toBeTruthy();
    // A screen reader opens the same options from the line's button.
    fireEvent(
      v.getByTestId("chat-translation-action-m1"),
      "accessibilityAction",
      {
        nativeEvent: { actionName: "options" },
      },
    );
    await act(async () => {
      fireEvent.press(v.getByText("Copy original"));
    });
    expect(copy).toHaveBeenLastCalledWith(GERMAN);
  });

  it("says so when copying fails", async () => {
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    copy.mockRejectedValueOnce(new Error("no clipboard"));
    const { v } = await open([fromCoach()]);
    fireEvent(v.getByTestId("chat-translated-m1"), "longPress");
    await act(async () => {
      fireEvent.press(v.getByText("Copy translation"));
    });
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("reports a translation, and says whether it was sent", async () => {
    const alert = jest
      .spyOn(popUps, "showPopUp")
      .mockImplementation(() => ({ dismiss: () => {} }));
    const { h, v } = await open([fromCoach()]);
    fireEvent(v.getByTestId("chat-translated-m1"), "longPress");
    await act(async () => {
      fireEvent.press(v.getByText("Report translation"));
    });
    expect(h.api.chatTranslationReports).toEqual([
      { channelId: "coach-rel-1", messageId: "m1" },
    ]);
    expect(alert).toHaveBeenLastCalledWith(
      "Report sent privately to the Persistence team.",
    );
    h.api.chatTranslationReportResults.push(
      fail({ kind: "api", code: "server", status: 502, message: "no" }),
    );
    fireEvent(v.getByTestId("chat-translated-m1"), "longPress");
    await act(async () => {
      fireEvent.press(v.getByText("Report translation"));
    });
    expect(alert).toHaveBeenCalledTimes(2);
    expect(alert).toHaveBeenLastCalledWith("Something went wrong");
    alert.mockRestore();
  });

  it("switched off while the app is open: the thread goes back to how it was", async () => {
    const { h, v } = await open([fromCoach(), mine]);
    expect(v.getByText(ENGLISH)).toBeTruthy();
    // Stream asks for a new token once the old one runs out.
    h.api.chatToken = { ...h.api.chatToken, translationKey: null };
    await act(async () => void (await h.chat.tokenProvider!()));
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText(ENGLISH)).toBeNull();
    expect(v.queryByTestId(/^chat-translation-/)).toBeNull();
  });

  it("switched on while a thread is open: it is read again, and a pair who share a language see no lines", async () => {
    const asRead = ({
      translation: _,
      senderLanguage: __,
      ...m
    }: ChatMessage) => m;
    const english = fromCoach({
      id: "m3",
      text: "See you Friday.",
      senderLanguage: "en",
      translation: undefined,
    });
    const { h, v } = await open([asRead(fromCoach()), asRead(english)], {
      key: null,
    });
    expect(v.getByText(GERMAN)).toBeTruthy();
    h.api.chatToken = {
      ...h.api.chatToken,
      translationKey: TEST_TRANSLATION_KEY,
    };
    // Stream can't be reached yet: nothing says a translation failed.
    const load = jest
      .spyOn(h.chat, "loadMessages")
      .mockResolvedValueOnce(
        fail({ kind: "chat", status: null, code: null, message: "offline" }),
      );
    await act(async () => void (await h.chat.tokenProvider!()));
    expect(load).toHaveBeenCalledTimes(1);
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();

    // Off and on again, and now it can be.
    h.api.chatToken = { ...h.api.chatToken, translationKey: null };
    await act(async () => void (await h.chat.tokenProvider!()));
    h.chat.server.set("coach-rel-1", [fromCoach(), english]);
    h.api.chatToken = {
      ...h.api.chatToken,
      translationKey: TEST_TRANSLATION_KEY,
    };
    await act(async () => void (await h.chat.tokenProvider!()));
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.getByText("See you Friday.")).toBeTruthy();
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();
  });

  it("switched on while the phone is offline: saved messages get no lines, and are read again once it is back", async () => {
    const english = fromCoach({
      id: "m3",
      text: "See you Friday.",
      senderLanguage: "en",
      translation: undefined,
    });
    const now = [fromCoach(), english];
    // Read and saved while translation was off.
    const saved = now.map(
      ({ translation: _, senderLanguage: __, ...m }: ChatMessage) => m,
    );
    const { h, v } = await open(saved, { online: false });
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByTestId(/^chat-translation-/)).toBeNull();

    h.chat.server.set("coach-rel-1", now);
    let answer!: () => void;
    const reached = new Promise<void>((r) => (answer = r));
    const read = h.chat.loadMessages.bind(h.chat);
    const load = jest
      .spyOn(h.chat, "loadMessages")
      .mockImplementation(async (...a) => {
        await reached;
        return read(...a);
      });
    await act(async () => h.netInfo.setConnected(true));
    // Back online and translation is on, but the thread is still the old one.
    expect(load).toHaveBeenCalled();
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();

    await act(async () => answer());
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.getByText("See you Friday.")).toBeTruthy();
    expect(v.queryByText("Couldn’t translate yet")).toBeNull();
  });

  it("a sender with no name isn't called by the first word of a fallback", async () => {
    const { v } = await open([fromCoach()], { name: null });
    fireEvent(v.getByTestId("chat-translated-m1"), "longPress");
    expect(v.queryByText(/wrote it/)).toBeNull();
    expect(
      v.getByText("Tell us it reads wrong. They aren’t told."),
    ).toBeTruthy();
  });

  it("untranslated: the original with Try again, then the translation in its place", async () => {
    const waiting = fromCoach({ translation: undefined });
    const { h, v } = await open([waiting]);
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.getByText("Couldn’t translate yet")).toBeTruthy();
    expect(v.queryByTestId("chat-translated-m1")).toBeNull();

    // It fails: still there to try once more.
    await act(async () => {
      fireEvent.press(v.getByText("Try again"));
    });
    expect(v.getByText("Couldn’t translate yet")).toBeTruthy();

    let answer!: () => void;
    const asked = new Promise<void>((r) => (answer = r));
    const real = h.api.retryChatTranslation.bind(h.api);
    h.api.retryChatTranslation = async (...a) => {
      await asked;
      return real(...a);
    };
    h.api.chatTranslationResults.push(
      ok({
        status: "translated",
        translation: signedTranslation(waiting, translation),
      }),
    );
    fireEvent.press(v.getByText("Try again"));
    // One ask at a time; the original stays readable, with no spinner.
    expect(
      v.getByTestId("chat-translation-action-m1").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(v.getByText(GERMAN)).toBeTruthy();
    await act(async () => answer());
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.getByText("Translated from German")).toBeTruthy();
  });

  it("a new message waits quietly, and a translation that arrives replaces it", async () => {
    jest.useFakeTimers({ doNotFake: ["queueMicrotask", "nextTick"] });
    try {
      const { h, v } = await open([mine]);
      const fresh = fromCoach({
        translation: undefined,
        createdAt: new Date().toISOString(),
      });
      const send = (type: "message" | "updated", m: ChatMessage) =>
        act(async () =>
          h.chat.emit({ type, channelId: "coach-rel-1", message: m }),
        );
      await send("message", fresh);
      expect(v.getByText(GERMAN)).toBeTruthy();
      expect(v.queryByTestId("chat-translation-m1")).toBeNull();
      await act(async () => jest.advanceTimersByTime(15_000));
      expect(v.getByText("Couldn’t translate yet")).toBeTruthy();
      await send("updated", { ...fresh, translation });
      expect(v.getByText(ENGLISH)).toBeTruthy();
      expect(v.queryByText("Couldn’t translate yet")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("offline: translations already here stay, new messages show as written", async () => {
    const { v } = await open(
      [
        fromCoach(),
        fromCoach({ id: "m3", text: "Bis dann.", translation: undefined }),
      ],
      { online: false },
    );
    expect(v.getByText(ENGLISH)).toBeTruthy();
    expect(v.getByText("Bis dann.")).toBeTruthy();
    expect(v.queryByText("Try again")).toBeNull();
    expect(
      v.getByText(/^You’re offline. Translations you’ve already seen/),
    ).toBeTruthy();
  });

  it("offline with nothing translated keeps the note it always had", async () => {
    const { v } = await open([message("m1", "coach-1", 1)], { online: false });
    expect(
      v.getByText("You're offline. Messages send when you're back online."),
    ).toBeTruthy();
  });

  it("offers no Try again once coaching has ended", async () => {
    const { v } = await open([fromCoach({ translation: undefined })], {
      state: "frozen",
    });
    expect(v.getByText(GERMAN)).toBeTruthy();
    expect(v.queryByText("Try again")).toBeNull();
  });

  it("the same language on both sides: no line", async () => {
    const { v } = await open([message("m1", "coach-1", 1), mine]);
    expect(v.queryByTestId(/^chat-translation-/)).toBeNull();
    expect(v.queryByTestId(/^chat-translated-/)).toBeNull();
  });

  it("off: the screen is identical to one without translation", async () => {
    // Everything translation adds, still on the phone from when it was on.
    const off = await open([fromCoach(), mine], { key: null });
    const translatedThread = JSON.stringify(off.v.toJSON());
    off.v.unmount();
    const plain = await open(
      [message("m1", "coach-1", 1, { text: GERMAN }), mine],
      {
        key: null,
      },
    );
    expect(translatedThread).toBe(JSON.stringify(plain.v.toJSON()));
    expect(translatedThread).toContain(GERMAN);
    expect(translatedThread).not.toContain(ENGLISH);
  });
});

describe("the reader's place in the thread", () => {
  const at = (y: number) => ({
    nativeEvent: {
      contentOffset: { y, x: 0 },
      contentSize: { height: 2000, width: 300 },
      layoutMeasurement: { height: 600, width: 300 },
    },
  });

  async function scrolled(messages: ChatMessage[]) {
    const { h, v } = await open(messages);
    const list = v.getByTestId("chat-thread-messages");
    const toEnd = jest.fn();
    const { ScrollView } = jest.requireActual("react-native");
    const instance = v.UNSAFE_getByType(ScrollView).instance;
    if (instance) instance.scrollToEnd = toEnd;
    // The phone's first layout, which goes to the newest message.
    fireEvent(list, "contentSizeChange", 300, 2000);
    expect(toEnd).toHaveBeenCalledTimes(1);
    toEnd.mockClear();
    return { h, v, list, toEnd, hasInstance: !!instance };
  }

  it("is kept when an older message swaps, not when a new one arrives", async () => {
    const { h, list, toEnd, hasInstance } = await scrolled([fromCoach(), mine]);
    expect(hasInstance).toBe(true);
    fireEvent(list, "scroll", at(0));
    fireEvent(list, "contentSizeChange", 300, 2020);
    expect(toEnd).not.toHaveBeenCalled();
    fireEvent(list, "scroll", at(1400));
    fireEvent(list, "contentSizeChange", 300, 2040);
    expect(toEnd).toHaveBeenCalledTimes(1);
    fireEvent(list, "scroll", at(0));
    await act(async () =>
      h.chat.emit({
        type: "message",
        channelId: "coach-rel-1",
        message: fromCoach({
          id: "m9",
          createdAt: message("m9", ME, 9).createdAt,
        }),
      }),
    );
    fireEvent(list, "contentSizeChange", 300, 2100);
    expect(toEnd).toHaveBeenCalledTimes(2);
  });

  it("without translations every change scrolls to the newest, as before", async () => {
    const { list, toEnd } = await scrolled([mine]);
    fireEvent(list, "scroll", at(0));
    fireEvent(list, "contentSizeChange", 300, 2020);
    expect(toEnd).toHaveBeenCalledTimes(1);
  });
});
