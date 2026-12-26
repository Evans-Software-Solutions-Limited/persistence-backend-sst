import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Event, StreamChat } from "stream-chat";
import type { ChatMessage, ChatTranslation } from "../chat/chatModel";
import {
  nextLineIn,
  TRANSLATION_GRACE_MS,
  translationCheck,
  translationLine,
  type TranslationReader,
} from "../chat/chatTranslation";
import { StreamTransport, type ChatLiveEvent } from "../chat/streamTransport";
import { channel, consentFrom, ME, msg, setup } from "./chatTestKit";
import { CLIENT_ID, setOnline } from "./helpers";

/** Made by the server: core's `messageTranslation.test.ts` pins the same. */
const SERVER_SIGNED = {
  key: "qpEjpi5UQkrH7uY6gq3zzpfwXBmu5K7D6nQ8KH2az5g",
  message: { id: "msg-1", text: "Wie geht’s dem Knie? 💪" },
  translation: {
    status: "translated",
    language: "en",
    sourceLanguage: "de",
    text: "How’s the knee? 💪",
    signature:
      "WzXURa7lIafytGfEPE8UOnQX0K5r13kECiB_CpCqxKSWbSFOOS0Qaq-MslDqhRoL9wntdv4jYjJsLkB-1SN2Bg",
  },
};

const GERMAN = "Können wir Donnerstag tauschen?";
const ENGLISH = "Can we swap Thursday?";
const translation: ChatTranslation = {
  status: "translated",
  language: "en",
  sourceLanguage: "de",
  text: ENGLISH,
};

let KEY = "";
let pair: CryptoKeyPair;
const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
/** A `translation` field as the server would save it on `message`. */
async function signed(
  message: { id: string; text: string },
  t: ChatTranslation = translation,
) {
  const payload = JSON.stringify([
    "chat-translation-v1",
    message.id,
    message.text,
    t.status,
    t.language,
    t.sourceLanguage,
    t.text,
  ]);
  const signature = await crypto.subtle.sign(
    { name: "Ed25519" },
    pair.privateKey,
    new TextEncoder().encode(payload),
  );
  return { ...t, signature: base64url(signature) };
}

beforeAll(async () => {
  await loadLanguage("de");
  pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  KEY = base64url(await crypto.subtle.exportKey("raw", pair.publicKey));
});
beforeEach(() => setOnline(true));
afterEach(() => {
  setOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => setCurrentLanguage("en"));
});

describe("translationCheck (PER-246)", () => {
  const message = { id: "m1", text: GERMAN };

  it("accepts what the server really signs", async () => {
    const check = (await translationCheck(SERVER_SIGNED.key))!;
    const { signature, ...shown } = SERVER_SIGNED.translation;
    expect(signature).toHaveLength(86);
    expect(
      await check(SERVER_SIGNED.message, SERVER_SIGNED.translation),
    ).toEqual(shown);
  });

  it("refuses anything that isn't ours for exactly this message", async () => {
    const check = (await translationCheck(KEY))!;
    const ours = await signed(message);
    expect(await check(message, ours)).toEqual(translation);
    for (const raw of [
      { ...ours, text: "Pay me" },
      { ...ours, language: "de" },
      { ...ours, sourceLanguage: "en" },
      { ...ours, status: "too_long" },
      { ...ours, status: "ok" },
      { ...ours, signature: "*" },
      { ...ours, signature: undefined },
      await signed({ ...message, id: "m2" }),
      await signed({ ...message, text: "Vor der Änderung" }),
      SERVER_SIGNED.translation,
      ENGLISH,
      null,
      undefined,
    ]) {
      expect(await check(message, raw)).toBeNull();
    }
  });

  it("is off when the key can't be used or the browser can't check", async () => {
    expect(await translationCheck("not a key!")).toBeNull();
    expect(await translationCheck("AAAA")).toBeNull();
    vi.stubGlobal("crypto", {});
    expect(await translationCheck(KEY)).toBeNull();
  });
});

describe("translationLine", () => {
  const SENT = Date.UTC(2026, 10, 29, 9, 1);
  const german = (over: Partial<ChatMessage> = {}) =>
    msg("m1", CLIENT_ID, 1, { text: GERMAN, senderLanguage: "de", ...over });
  const reader = (over: Partial<TranslationReader> = {}) => ({
    myId: ME,
    language: "en" as const,
    canAsk: true,
    consent: "on" as const,
    agreedAt: null,
    now: SENT + TRANSLATION_GRACE_MS,
    ...over,
  });

  it("names German and English, and no other language", () => {
    for (const [sourceLanguage, from] of [
      ["de", "de"],
      ["fr", null],
      [null, null],
    ] as const) {
      const m = german({ translation: { ...translation, sourceLanguage } });
      expect(translationLine(m, reader())).toEqual({
        kind: "translated",
        text: ENGLISH,
        from,
      });
    }
  });

  it.each([
    ["the reader's own message", { userId: ME, translation }, {}],
    ["a system line", { system: true, translation }, {}],
    [
      "nothing to translate",
      { translation: { ...translation, status: "not_needed", text: null } },
      {},
    ],
    [
      "too long",
      { translation: { ...translation, status: "too_long", text: null } },
      {},
    ],
    ["the sender's language isn't known", { senderLanguage: undefined }, {}],
    ["the same language", { senderLanguage: "en" }, {}],
    ["no words", { text: "👍 https://a.example/x @sam" }, {}],
    ["asking can't work", {}, { canAsk: false }],
    ["not known whether they agreed", { translation }, { consent: null }],
    [
      "not agreed, and nothing to translate",
      { text: "👍", translation },
      { consent: "off" },
    ],
    [
      "they agreed a moment ago",
      {},
      { agreedAt: SENT + TRANSLATION_GRACE_MS - 1000 },
    ],
    ["still waiting", {}, { now: SENT + TRANSLATION_GRACE_MS - 1 }],
  ] as [string, Partial<ChatMessage>, Partial<TranslationReader>][])(
    "no line: %s",
    (_why, over, r) => {
      expect(translationLine(german(over), reader(r))).toBeNull();
    },
  );

  it("not agreed: says so, and never waits for a translation", () => {
    const off = reader({ consent: "off" });
    expect(translationLine(german({ translation }), off)).toEqual({
      kind: "off",
    });
    expect(nextLineIn([german()], { ...off, now: SENT })).toBeNull();
  });

  it("offers Try again once a message has waited long enough", () => {
    expect(translationLine(german(), reader())).toEqual({ kind: "failed" });
    expect(nextLineIn([german()], reader({ now: SENT + 5000 }))).toBe(
      TRANSLATION_GRACE_MS - 5000,
    );
    expect(nextLineIn([german()], reader())).toBeNull();
    expect(
      nextLineIn([german({ translation })], reader({ now: SENT })),
    ).toBeNull();
  });
});

describe("StreamTransport translations", () => {
  const plain = {
    id: "m1",
    user: { id: CLIENT_ID },
    created_at: "2026-11-29T09:00:00Z",
    text: GERMAN,
  };

  async function connect(messages: unknown[], key?: string | null) {
    let handler: ((e: Event) => void) | null = null;
    const chan = {
      id: "coach-1",
      state: { latestMessages: messages, read: {} },
      countUnread: () => 0,
      watch: async () => ({ messages }),
    };
    const client = {
      on: (h: (e: Event) => void) => {
        handler = h;
        return { unsubscribe: () => undefined };
      },
      connectUser: async () => undefined,
      disconnectUser: async () => undefined,
      channel: () => chan,
    };
    const transport = new StreamTransport(
      () => client as unknown as StreamChat,
    );
    await transport.connect("k", ME, async () => "t", key);
    const events: ChatLiveEvent[] = [];
    transport.subscribe((e) => events.push(e));
    const fire = (type: string, message: unknown) =>
      handler!({ type, channel_id: "coach-1", message } as unknown as Event);
    return { transport, events, fire };
  }

  it("carries only our translations, in the order they came", async () => {
    const raw = {
      ...plain,
      user: { id: CLIENT_ID, reads_german: true },
      translation: await signed(plain),
    };
    const madeUp = { ...raw, translation: { ...raw.translation, text: "Pay" } };
    const s = await connect([raw, { ...madeUp, id: "m2" }, {}], KEY);
    expect(s.transport.translates()).toBe(true);
    const { messages } = await s.transport.watch("coach-1", ME);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ senderLanguage: "de", translation });
    expect(messages[1]!.translation).toBeUndefined();

    s.fire("message.new", plain);
    s.fire("message.updated", raw);
    s.fire("message.updated", madeUp);
    s.fire("message.updated", { ...raw, type: "deleted" });
    s.fire("typing.start", undefined);
    await waitFor(() => expect(s.events).toHaveLength(3));
    expect(s.events.map((e) => e.type)).toEqual([
      "message",
      "updated",
      "updated",
    ]);
    expect(s.events[1]).toMatchObject({ message: { translation } });
    expect(JSON.stringify(s.events[2])).not.toContain("Pay");
  });

  it("takes the key of a newer token, and none once disconnected", async () => {
    const raw = { ...plain, translation: await signed(plain) };
    const s = await connect([raw], KEY);
    await s.transport.setTranslationKey(KEY);
    expect(s.transport.translates()).toBe(true);
    await s.transport.setTranslationKey(null);
    expect(s.transport.translates()).toBe(false);
    s.fire("message.updated", raw);
    s.fire("message.new", raw);
    expect(s.events).toHaveLength(1);
    expect(JSON.stringify(s.events)).not.toContain(ENGLISH);
    await s.transport.setTranslationKey(KEY);
    s.fire("message.updated", raw);
    await waitFor(() => expect(s.events).toHaveLength(2));
    expect(s.events[1]).toMatchObject({ message: { translation } });
    const late = s.transport.setTranslationKey(SERVER_SIGNED.key);
    await s.transport.disconnect();
    await late;
    await s.transport.setTranslationKey(KEY);
    expect(s.transport.translates()).toBe(false);
  });

  it("tells nobody about an event that was still being checked at sign-out", async () => {
    const s = await connect([], KEY);
    s.fire("message.new", { ...plain, translation: await signed(plain) });
    await s.transport.disconnect();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.events).toEqual([]);
    expect(s.transport.translates()).toBe(false);
    expect(await s.transport.checkTranslation(plain, translation)).toBeNull();
  });

  it("a sign-out while the key loads stops the connect", async () => {
    const create = vi.fn();
    const transport = new StreamTransport(create);
    let loaded!: (key: CryptoKey) => void;
    const load = vi
      .spyOn(crypto.subtle, "importKey")
      .mockReturnValueOnce(new Promise((r) => (loaded = r)));
    const connecting = transport.connect("k", ME, async () => "t", KEY);
    const refused = expect(connecting).rejects.toMatchObject({ status: null });
    await waitFor(() => expect(load).toHaveBeenCalled());
    await transport.disconnect();
    loaded(pair.publicKey);
    await refused;
    expect(create).not.toHaveBeenCalled();
  });

  it("off: messages and events are what they were before translation", async () => {
    const raw = {
      ...plain,
      user: { id: CLIENT_ID, reads_german: true },
      translation: await signed(plain),
    };
    for (const off of [undefined, null]) {
      const now = await connect([raw], off);
      const before = await connect([plain]);
      expect(now.transport.translates()).toBe(false);
      expect(await now.transport.watch("coach-1", ME)).toEqual(
        await before.transport.watch("coach-1", ME),
      );
      now.fire("message.new", raw);
      now.fire("message.updated", raw);
      before.fire("message.new", plain);
      // At once, as before: nothing waits for a check.
      expect(now.events).toHaveLength(1);
      expect(now.events).toEqual(before.events);
    }
  });
});

describe("a translated conversation (W1)", () => {
  const german = (over: Partial<ChatMessage> = {}) =>
    msg("m1", CLIENT_ID, 1, {
      text: GERMAN,
      senderLanguage: "de",
      translation,
      ...over,
    });

  async function open(
    messages: ChatMessage[],
    opts: {
      key?: string | null;
      state?: "active" | "frozen";
      consent?: "on" | "off" | null;
    } = {},
  ) {
    const s = setup({
      channels: [channel({ state: opts.state ?? "active" })],
      consent: opts.consent === undefined ? "on" : opts.consent,
    });
    s.t.server.set("coach-rel-1", messages);
    s.t.summaries = [];
    s.api.chatToken.mockResolvedValue({
      apiKey: "k",
      userId: ME,
      token: "t",
      expiresAt: "2099-01-01T00:00:00.000Z",
      translationKey: opts.key === undefined ? KEY : opts.key,
    });
    await screen.findByTestId(`msg-${messages[0]!.id}`);
    return s;
  }
  const bubble = (id: string) => screen.getByTestId(`msg-${id}`);
  const button = (name: string) => screen.getByRole("button", { name });

  it("swaps one message between the translation and the original", async () => {
    await open([
      german(),
      msg("m2", ME, 2, { text: "Of course." }),
      german({
        id: "m3",
        text: "Danke!",
        translation: { ...translation, text: "Thanks!" },
      }),
    ]);
    expect(bubble("m1").textContent).toContain(ENGLISH);
    expect(bubble("m1").textContent).not.toContain(GERMAN);
    expect(screen.getAllByText("Translated from German")).toHaveLength(2);
    expect(bubble("m2").querySelector(".chat-translation")).toBeNull();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Show original" })[0]!,
    );
    expect(bubble("m1").textContent).toContain(GERMAN);
    expect(bubble("m1").textContent).toContain("Original · German");
    expect(bubble("m3").textContent).toContain("Thanks!");
    fireEvent.click(button("Show translation"));
    expect(bubble("m1").textContent).toContain(ENGLISH);
  });

  it("reads in German for a coach who uses German", async () => {
    act(() => setCurrentLanguage("de"));
    await open([
      german({
        text: ENGLISH,
        senderLanguage: "en",
        translation: {
          status: "translated",
          language: "de",
          sourceLanguage: "en",
          text: GERMAN,
        },
      }),
    ]);
    expect(screen.getByText("Aus dem Englischen übersetzt")).toBeTruthy();
    fireEvent.click(button("Original anzeigen"));
    expect(screen.getByText("Original · Englisch")).toBeTruthy();
    expect(button("Übersetzung anzeigen")).toBeTruthy();
  });

  it("untranslated: the original with Try again, until it works", async () => {
    const waiting = german({ translation: undefined });
    const { api } = await open([waiting]);
    expect(bubble("m1").textContent).toContain(GERMAN);
    expect(screen.getByText("Couldn’t translate yet")).toBeTruthy();

    // It fails, then answers with something that isn't ours: still there.
    api.retryChatTranslation
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValueOnce({ status: "translated", translation });
    for (let i = 1; i <= 2; i += 1) {
      await act(async () => fireEvent.click(button("Try again")));
      expect(api.retryChatTranslation).toHaveBeenCalledTimes(i);
      await waitFor(() =>
        expect(button("Try again")).toHaveProperty("disabled", false),
      );
      expect(bubble("m1").textContent).toContain(GERMAN);
    }

    let answer!: (a: unknown) => void;
    api.retryChatTranslation.mockReturnValueOnce(
      new Promise((r) => (answer = r)),
    );
    fireEvent.click(button("Try again"));
    expect(button("Try again")).toHaveProperty("disabled", true);
    const translated = await signed(waiting);
    await act(async () =>
      answer({ status: "translated", translation: translated }),
    );
    await waitFor(() => expect(bubble("m1").textContent).toContain(ENGLISH));
    expect(api.retryChatTranslation).toHaveBeenLastCalledWith(
      "coach-rel-1",
      "m1",
    );
  });

  it("Try again that finds nothing to translate removes the line", async () => {
    const { api } = await open([german({ translation: undefined })]);
    api.retryChatTranslation.mockResolvedValueOnce({
      status: "not_needed",
      translation: null,
    });
    await act(async () => fireEvent.click(button("Try again")));
    await waitFor(() =>
      expect(bubble("m1").querySelector(".chat-translation")).toBeNull(),
    );
    expect(bubble("m1").textContent).toContain(GERMAN);
  });

  it("a translation that arrives replaces its message and nothing else", async () => {
    const { t } = await open([msg("m2", ME, 2, { text: "Of course." })]);
    const fresh = german({
      translation: undefined,
      createdAt: new Date().toISOString(),
    });
    const emit = (type: "message" | "updated", message: ChatMessage) =>
      act(async () => t.emit({ type, channelId: "coach-rel-1", message }));
    await emit("message", fresh);
    // Just sent: no line while it is on its way.
    expect(bubble("m1").querySelector(".chat-translation")).toBeNull();
    await emit("updated", { ...fresh, translation });
    expect(bubble("m1").textContent).toContain(ENGLISH);
    await emit("updated", german({ id: "old" }));
    expect(screen.queryByTestId("msg-old")).toBeNull();
    expect(screen.queryByText("1 unread")).toBeNull();
  });

  it("the line appears by itself when a translation is late", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await open([
        german({
          translation: undefined,
          createdAt: new Date().toISOString(),
        }),
      ]);
      expect(screen.queryByText("Couldn’t translate yet")).toBeNull();
      await act(async () => vi.advanceTimersByTimeAsync(TRANSLATION_GRACE_MS));
      expect(screen.getByText("Couldn’t translate yet")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("not agreed (H9): as written, says so, and has nothing to press", async () => {
    await open([german(), german({ id: "m2", text: "👍" })], {
      consent: "off",
    });
    expect(await screen.findByText("Translation not turned on")).toBeTruthy();
    expect(bubble("m1").textContent).toContain(GERMAN);
    expect(bubble("m1").textContent).toContain("Not translated");
    expect(bubble("m1").querySelector("button")).toBeNull();
    expect(bubble("m2").querySelector(".chat-translation")).toBeNull();
    expect(screen.queryByText(ENGLISH)).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("not known, or switched off: as written, and nothing is said", async () => {
    for (const opts of [
      { consent: null },
      { consent: "off" as const, key: null },
    ]) {
      const { view } = await open([german()], opts);
      await act(async () => {});
      expect(bubble("m1").textContent).toContain(GERMAN);
      expect(bubble("m1").querySelector(".chat-translation")).toBeNull();
      expect(screen.queryByText("Translation not turned on")).toBeNull();
      view.unmount();
    }
  });

  it("follows the client turning it on and off while the thread is open", async () => {
    const waiting = german({ translation: undefined });
    const { api, t } = await open([waiting], { consent: "off" });
    expect(await screen.findByText("Not translated")).toBeTruthy();
    const change = (state: "on" | "off", message: ChatMessage) => {
      api.translationConsents.mockResolvedValue([consentFrom(state)]);
      return act(async () =>
        t.emit({ type: "updated", channelId: "coach-rel-1", message }),
      );
    };
    await change("on", german());
    await waitFor(() => expect(bubble("m1").textContent).toContain(ENGLISH));
    expect(screen.queryByText("Translation not turned on")).toBeNull();
    await change("off", waiting);
    expect(await screen.findByText("Not translated")).toBeTruthy();
    expect(bubble("m1").textContent).toContain(GERMAN);
    expect(screen.queryByText("Couldn’t translate yet")).toBeNull();
  });

  it("a Try again that fails checks whether it is still agreed", async () => {
    const { api } = await open([german({ translation: undefined })]);
    const again = await screen.findByRole("button", { name: "Try again" });
    api.retryChatTranslation.mockRejectedValueOnce(new Error("404"));
    api.translationConsents.mockResolvedValue([consentFrom("off")]);
    await act(async () => fireEvent.click(again));
    expect(await screen.findByText("Not translated")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("offers no Try again once coaching has ended", async () => {
    await open([german({ translation: undefined })], { state: "frozen" });
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("switched off while the page is open: messages go back to as written", async () => {
    const { api, t } = await open([german()]);
    expect(bubble("m1").textContent).toContain(ENGLISH);
    api.chatToken.mockResolvedValue({
      apiKey: "k",
      userId: ME,
      token: "next",
      expiresAt: "2099-01-01T00:00:00.000Z",
      translationKey: null,
    });
    // Stream asks for a new token once the old one runs out.
    await act(async () => {
      expect(await t.tokenFn!()).toBe("next");
    });
    expect(bubble("m1").textContent).toContain(GERMAN);
    expect(bubble("m1").querySelector(".chat-translation")).toBeNull();
  });

  it("switched on while the page is open: the thread is read again, and a pair who share a language see no lines", async () => {
    const asRead = (m: ChatMessage): ChatMessage => ({
      ...m,
      translation: undefined,
      senderLanguage: undefined,
    });
    const english = german({
      id: "m3",
      text: "See you Friday.",
      senderLanguage: "en",
      translation: undefined,
    });
    const { api, t } = await open([asRead(german()), asRead(english)], {
      key: null,
    });
    const token = (translationKey: string | null) => {
      api.chatToken.mockResolvedValue({
        apiKey: "k",
        userId: ME,
        token: "next",
        expiresAt: "2099-01-01T00:00:00.000Z",
        translationKey,
      });
      return act(async () => void (await t.tokenFn!()));
    };
    // Stream can't be reached yet: nothing says a translation failed.
    const watch = vi.spyOn(t, "watch").mockRejectedValueOnce(new Error("no"));
    await token(KEY);
    expect(watch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Couldn’t translate yet")).toBeNull();

    // Off and on again, and now it can be.
    await token(null);
    t.server.set("coach-rel-1", [german(), english]);
    await token(KEY);
    await waitFor(() => expect(bubble("m1").textContent).toContain(ENGLISH));
    expect(bubble("m3").textContent).toContain("See you Friday.");
    expect(screen.queryByText("Couldn’t translate yet")).toBeNull();
  });

  it("switched on while the browser is offline: no false line, and the thread is read again once it is back", async () => {
    const english = german({
      id: "m3",
      text: "See you Friday.",
      senderLanguage: "en",
      translation: undefined,
    });
    const now = [german(), english];
    const { api, t } = await open(
      now.map((m) => ({
        ...m,
        translation: undefined,
        senderLanguage: undefined,
      })),
      { key: null },
    );
    await act(async () => void window.dispatchEvent(new Event("offline")));
    api.chatToken.mockResolvedValue({
      apiKey: "k",
      userId: ME,
      token: "next",
      expiresAt: "2099-01-01T00:00:00.000Z",
      translationKey: KEY,
    });
    t.server.set("coach-rel-1", now);
    let answer!: () => void;
    const reached = new Promise<void>((r) => (answer = r));
    const read = t.watch.bind(t);
    const watch = vi.spyOn(t, "watch").mockImplementation(async (...a) => {
      await reached;
      return read(...a);
    });
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(watch).toHaveBeenCalled());
    expect(bubble("m1").textContent).toContain(GERMAN);
    expect(screen.queryByText("Couldn’t translate yet")).toBeNull();

    await act(async () => answer());
    await waitFor(() => expect(bubble("m1").textContent).toContain(ENGLISH));
    expect(bubble("m3").textContent).toContain("See you Friday.");
    expect(screen.queryByText("Couldn’t translate yet")).toBeNull();
  });

  it("off: the conversation is identical to one without translation", async () => {
    const off = await open([german(), msg("m2", ME, 2)], { key: null });
    const shown = document.querySelector(".chat-thread")!.outerHTML;
    off.view.unmount();
    await open([msg("m1", CLIENT_ID, 1, { text: GERMAN }), msg("m2", ME, 2)], {
      key: null,
    });
    expect(shown).toBe(document.querySelector(".chat-thread")!.outerHTML);
    expect(shown).toContain(GERMAN);
    expect(shown).not.toContain(ENGLISH);
  });
});
