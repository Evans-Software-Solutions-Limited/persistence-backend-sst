import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import {
  DUPLICATE,
  FakeChatTransport,
  FROZEN,
  OFFLINE,
} from "@/adapters/chat/__tests__/fake-chat.adapter";
import type {
  ChatChannel,
  ChatMessage,
  ChatThread,
} from "@/domain/models/chat";
import {
  signedTranslation,
  TEST_TRANSLATION_KEY,
} from "@/adapters/chat/__tests__/signedTranslation";
import { fail, ok } from "@/shared/errors";
import {
  applyChatEventCommand,
  connectChatCommand,
  discardChatMessageCommand,
  flushChatOutboxCommand,
  loadChatThreadCommand,
  markChatReadCommand,
  notifyChatChanged,
  onChatChanged,
  queueChatMessageCommand,
  refreshChatThreadsCommand,
  retryChatMessageCommand,
  retryChatTranslationCommand,
  unavailableFrom,
  type ChatDeps,
} from "../chat.command";

const COACH = "user-1";
const CH = "coach-rel-1";

const channel = (over: Partial<ChatChannel> = {}): ChatChannel => ({
  relationshipId: "rel-1",
  channelId: CH,
  otherParty: { id: "client-1", name: "Priya Shah", avatarUrl: null },
  state: "active",
  ...over,
});

function setup(channels: ChatChannel[] = [channel()]) {
  const api = new InMemoryApiAdapter();
  api.chatChannels = channels;
  const storage = new InMemoryStorageAdapter();
  const chat = new FakeChatTransport();
  let n = 0;
  const deps: ChatDeps = {
    api,
    storage,
    chat,
    now: () => new Date(Date.UTC(2026, 10, 29, 9, n)),
    newId: () => `msg-${++n}`,
  };
  return { api, storage, chat, deps };
}

async function ready(channels?: ChatChannel[]) {
  const s = setup(channels);
  await connectChatCommand(s.deps, COACH);
  await refreshChatThreadsCommand(s.deps, COACH);
  return s;
}

const draft = (text: string) => ({ text, link: null, imageUri: null });

describe("connectChatCommand", () => {
  it("connects with the server token and refetches on expiry", async () => {
    const { deps, chat, api } = setup();
    expect((await connectChatCommand(deps, COACH)).ok).toBe(true);
    expect(chat.connectCalls).toEqual([
      { apiKey: "stream-key", userId: COACH },
    ]);
    expect(api.getChatTokenCalls).toBe(1);
    // A second call while connected does nothing.
    await connectChatCommand(deps, COACH);
    expect(api.getChatTokenCalls).toBe(1);
    // Stream asks again when the token expires.
    api.chatToken = { ...api.chatToken, token: "fresh" };
    await expect(chat.tokenProvider!()).resolves.toBe("fresh");
    api.chatTokenResults.push(
      fail({ kind: "api", code: "server", status: 502, message: "nope" }),
    );
    await expect(chat.tokenProvider!()).rejects.toThrow("nope");
  });

  it("maps refusals to a reason", async () => {
    const { deps, api, chat } = setup();
    api.chatTokenResults.push(
      fail({ kind: "api", code: "server", status: 503, message: "x" }),
    );
    expect(await connectChatCommand(deps, COACH)).toEqual(
      fail("not_configured"),
    );
    api.chatTokenResults.push(ok({ ...api.chatToken, userId: "someone-else" }));
    expect(await connectChatCommand(deps, COACH)).toEqual(fail("error"));
    chat.connectResults.push(fail(OFFLINE));
    expect(await connectChatCommand(deps, COACH)).toEqual(fail("offline"));
    chat.connectResults.push(fail(FROZEN));
    expect(await connectChatCommand(deps, COACH)).toEqual(fail("error"));
  });

  it("a connect no longer wanted when the token arrives never connects", async () => {
    const { deps, api, chat } = setup();
    let wanted = true;
    const fetch = api.getChatToken.bind(api);
    api.getChatToken = async () => {
      const token = await fetch();
      wanted = false; // signed out, someone else in, while it loaded
      return token;
    };
    expect(await connectChatCommand(deps, COACH, () => wanted)).toEqual(
      fail("error"),
    );
    expect(chat.connectCalls).toEqual([]);
  });

  it("a second connect during the handshake waits for its real result", async () => {
    const { deps, api, chat } = setup();
    // The transport is still connecting as this user (isConnectedAs is
    // already true), and that handshake will fail.
    chat.isConnectedAs = (id: string) => id === COACH;
    chat.pendingConnect = (id: string) =>
      id === COACH ? Promise.resolve(fail(OFFLINE)) : null;
    expect(await connectChatCommand(deps, COACH)).toEqual(fail("offline"));
    expect(api.getChatTokenCalls).toBe(0);
    chat.pendingConnect = (id: string) =>
      id === COACH ? Promise.resolve(ok(undefined)) : null;
    expect(await connectChatCommand(deps, COACH)).toEqual(ok(undefined));
  });

  it("unavailableFrom covers each case", () => {
    expect(unavailableFrom({ kind: "api", code: "network", message: "" })).toBe(
      "offline",
    );
    expect(unavailableFrom({ kind: "api", code: "timeout", message: "" })).toBe(
      "offline",
    );
    expect(
      unavailableFrom({
        kind: "api",
        code: "server",
        status: 403,
        message: "",
      }),
    ).toBe("not_available");
    expect(
      unavailableFrom({
        kind: "api",
        code: "server",
        status: 500,
        message: "",
      }),
    ).toBe("error");
  });
});

describe("refreshChatThreadsCommand", () => {
  it("caches threads and lays Stream's summaries over them", async () => {
    const { deps, chat, storage } = setup();
    await connectChatCommand(deps, COACH);
    const last: ChatMessage = {
      id: "m1",
      channelId: CH,
      userId: "client-1",
      text: "hi",
      createdAt: "2026-11-29T08:00:00.000Z",
      attachments: [],
    };
    chat.summaries = [
      { channelId: CH, lastMessage: last, unread: 2, otherLastReadAt: null },
    ];
    const res = await refreshChatThreadsCommand(deps, COACH);
    expect(res.ok && res.value[0]).toMatchObject({
      unread: 2,
      lastMessage: last,
    });
    expect(storage.getCachedChatThreads(COACH)[0]!.unread).toBe(2);
  });

  it("keeps the list when Stream's summaries fail, and works offline from cache", async () => {
    const { deps, chat, api, storage } = setup();
    await connectChatCommand(deps, COACH);
    chat.queryResults.push(fail(OFFLINE));
    const res = await refreshChatThreadsCommand(deps, COACH);
    expect(res.ok && res.value).toHaveLength(1);
    api.chatChannelsResults.push(
      fail({ kind: "api", code: "network", message: "offline" }),
    );
    expect(await refreshChatThreadsCommand(deps, COACH)).toEqual(
      fail("offline"),
    );
    expect(storage.getCachedChatThreads(COACH)).toHaveLength(1);
  });

  it("forgets a thread the server stops listing (athlete: coaching ended)", async () => {
    const { deps, storage, api } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("hello"));
    storage.cacheChatMessages(COACH, CH, [
      {
        id: "x",
        channelId: CH,
        userId: "client-1",
        text: "x",
        createdAt: "2026-11-29T08:00:00.000Z",
        attachments: [],
      },
    ]);
    api.chatChannels = [];
    await refreshChatThreadsCommand(deps, COACH);
    expect(storage.getCachedChatThreads(COACH)).toEqual([]);
    expect(storage.getCachedChatMessages(COACH, CH)).toEqual([]);
    expect(storage.getChatOutbox(COACH)).toEqual([]);
  });

  it("doesn't ask Stream when there are no threads", async () => {
    const { deps, chat } = setup([]);
    await connectChatCommand(deps, COACH);
    chat.queryResults.push(fail(OFFLINE));
    await refreshChatThreadsCommand(deps, COACH);
    expect(chat.queryResults).toHaveLength(1);
  });
});

describe("outbox replay", () => {
  it("queues offline, then sends each message once with its own id", async () => {
    const { deps, chat, storage } = setup();
    await refreshChatThreadsCommand(deps, COACH); // threads, not connected
    const a = queueChatMessageCommand(deps, COACH, CH, draft("  first  "));
    const b = queueChatMessageCommand(deps, COACH, CH, draft("second"));
    expect(a.ok && a.value).toMatchObject({
      id: "msg-1",
      text: "first",
      status: "pending",
    });
    expect(b.ok && b.value.id).toBe("msg-2");

    // Offline: nothing goes.
    expect(await flushChatOutboxCommand(deps, COACH)).toEqual({
      sent: 0,
      failed: 0,
      waiting: 2,
    });
    expect(chat.sendCalls).toHaveLength(0);

    await connectChatCommand(deps, COACH);
    expect(await flushChatOutboxCommand(deps, COACH)).toEqual({
      sent: 2,
      failed: 0,
      waiting: 0,
    });
    expect(chat.sendCalls.map((c) => c.input.id)).toEqual(["msg-1", "msg-2"]);
    expect(chat.server.get(CH)!.map((m) => m.text)).toEqual([
      "first",
      "second",
    ]);
    expect(storage.getChatOutbox(COACH)).toEqual([]);
    expect(storage.getCachedChatMessages(COACH, CH).map((m) => m.id)).toEqual([
      "msg-1",
      "msg-2",
    ]);
    expect(storage.getCachedChatThreads(COACH)[0]!.lastMessage!.id).toBe(
      "msg-2",
    );
  });

  it("a replay after a lost reply counts as sent, never a duplicate", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("once"));
    // The message reached Stream but the reply never came back.
    await chat.sendMessage(CH, { id: "msg-1", text: "once", attachments: [] });
    chat.sendCalls = [];
    const res = await flushChatOutboxCommand(deps, COACH);
    expect(res.sent).toBe(1);
    expect(chat.sendCalls.map((c) => c.input.id)).toEqual(["msg-1"]);
    expect(chat.server.get(CH)).toHaveLength(1);
    expect(storage.getChatOutbox(COACH)).toEqual([]);
    // It stays in the thread as sent (Inspector Brad, #584).
    expect(storage.getCachedChatMessages(COACH, CH).map((m) => m.id)).toEqual([
      "msg-1",
    ]);
    expect(storage.getCachedChatThreads(COACH)[0]!.lastMessage!.id).toBe(
      "msg-1",
    );
  });

  it("a message queued while a flush is in flight goes in a second pass", async () => {
    const { deps, chat, storage } = await ready();
    let open!: () => void;
    chat.sendGate = new Promise((r) => (open = r));
    queueChatMessageCommand(deps, COACH, CH, draft("first"));
    const first = flushChatOutboxCommand(deps, COACH);
    await Promise.resolve();
    queueChatMessageCommand(deps, COACH, CH, draft("second"));
    const joined = flushChatOutboxCommand(deps, COACH);
    chat.sendGate = null;
    open();
    await Promise.all([first, joined]);
    expect(chat.sendCalls.map((c) => c.input.text)).toEqual([
      "first",
      "second",
    ]);
    expect(storage.getChatOutbox(COACH)).toEqual([]);
  });

  it("an offline pass doesn't loop on a rerun request", async () => {
    const { deps, chat } = await ready();
    let open!: () => void;
    chat.sendGate = new Promise((r) => (open = r));
    chat.sendResults.push(OFFLINE);
    queueChatMessageCommand(deps, COACH, CH, draft("one"));
    const first = flushChatOutboxCommand(deps, COACH);
    await Promise.resolve();
    void flushChatOutboxCommand(deps, COACH);
    chat.sendGate = null;
    open();
    expect((await first).waiting).toBe(1);
    expect(chat.sendCalls).toHaveLength(1);
  });

  it("a dropped connection keeps the message and the order", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("one"));
    queueChatMessageCommand(deps, COACH, CH, draft("two"));
    chat.sendResults.push(OFFLINE);
    expect(await flushChatOutboxCommand(deps, COACH)).toEqual({
      sent: 0,
      failed: 0,
      waiting: 2,
    });
    expect(chat.sendCalls).toHaveLength(1);
    const box = storage.getChatOutbox(COACH);
    expect(box.map((o) => [o.id, o.status, o.attempts])).toEqual([
      ["msg-1", "pending", 1],
      ["msg-2", "pending", 0],
    ]);
    // Back online: both go, in order, with the same ids.
    await flushChatOutboxCommand(deps, COACH);
    expect(chat.server.get(CH)!.map((m) => m.id)).toEqual(["msg-1", "msg-2"]);
  });

  it("one flush at a time: a second call joins the first", async () => {
    const { deps, chat } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("x"));
    const [r1, r2] = await Promise.all([
      flushChatOutboxCommand(deps, COACH),
      flushChatOutboxCommand(deps, COACH),
    ]);
    expect(r1).toBe(r2);
    expect(chat.sendCalls).toHaveLength(1);
  });

  it("a frozen thread refuses the send; Retry or Delete", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("late"));
    chat.sendResults.push(FROZEN);
    expect(await flushChatOutboxCommand(deps, COACH)).toEqual({
      sent: 0,
      failed: 1,
      waiting: 0,
    });
    const [item] = storage.getChatOutbox(COACH);
    expect(item).toMatchObject({
      status: "failed",
      error: "Not sent. This conversation has ended.",
    });
    // Failed items aren't sent again on their own.
    await flushChatOutboxCommand(deps, COACH);
    expect(chat.sendCalls).toHaveLength(1);
    retryChatMessageCommand(deps, COACH, item!.id);
    expect(storage.getChatOutbox(COACH)[0]).toMatchObject({
      status: "pending",
      error: null,
    });
    await flushChatOutboxCommand(deps, COACH);
    expect(storage.getChatOutbox(COACH)).toEqual([]);
    retryChatMessageCommand(deps, COACH, "missing");

    queueChatMessageCommand(deps, COACH, CH, draft("drop me"));
    discardChatMessageCommand(deps, COACH, "msg-2");
    expect(storage.getChatOutbox(COACH)).toEqual([]);
  });

  it("uploads a photo once, then sends it with the link", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, {
      text: "",
      link: { kind: "workout", id: "w1", title: "Upper B" },
      imageUri: "file:///cache/photo.jpg",
    });
    chat.sendResults.push(OFFLINE);
    await flushChatOutboxCommand(deps, COACH);
    expect(chat.uploadCalls).toHaveLength(1);
    expect(storage.getChatOutbox(COACH)[0]!.uploadedImageUrl).toBe(
      "https://cdn.stream/photo.jpg",
    );
    await flushChatOutboxCommand(deps, COACH);
    expect(chat.uploadCalls).toHaveLength(1);
    expect(chat.sendCalls[1]!.input.attachments).toEqual([
      { type: "image", image_url: "https://cdn.stream/photo.jpg" },
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w1",
        title: "Upper B",
      },
    ]);
  });

  it("a photo that can't upload waits (or fails when refused)", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, {
      text: "",
      link: null,
      imageUri: "file:///a.jpg",
    });
    chat.uploadResults.push(fail(OFFLINE));
    expect((await flushChatOutboxCommand(deps, COACH)).waiting).toBe(1);
    chat.uploadResults.push(fail(DUPLICATE));
    expect((await flushChatOutboxCommand(deps, COACH)).waiting).toBe(1);
    chat.uploadResults.push(fail({ ...FROZEN, message: "too big" }));
    expect((await flushChatOutboxCommand(deps, COACH)).failed).toBe(1);
    expect(storage.getChatOutbox(COACH)[0]!.error).toBe(
      "Not sent. Tap to retry.",
    );
    expect(chat.sendCalls).toHaveLength(0);
  });

  it("refuses an empty draft and a frozen or unknown thread", async () => {
    const { deps } = await ready([
      channel(),
      channel({ channelId: "coach-ended", state: "frozen" }),
    ]);
    expect(queueChatMessageCommand(deps, COACH, CH, draft("  "))).toEqual(
      fail("empty"),
    );
    expect(
      queueChatMessageCommand(deps, COACH, "coach-ended", draft("hi")),
    ).toEqual(fail("read_only"));
    expect(queueChatMessageCommand(deps, COACH, "nope", draft("hi"))).toEqual(
      fail("read_only"),
    );
  });

  it("uses a generated id by default", async () => {
    const s = setup();
    await refreshChatThreadsCommand(s.deps, COACH);
    const deps = { api: s.api, storage: s.storage, chat: s.chat };
    const r = queueChatMessageCommand(deps, COACH, CH, draft("x"));
    expect(r.ok && r.value.id).toMatch(/^msg-\d+-/);
  });

  it("an unexpected send status leaves the item waiting", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("x"));
    chat.sendResults.push({ ...OFFLINE, status: 503 });
    await flushChatOutboxCommand(deps, COACH);
    expect(storage.getChatOutbox(COACH)[0]!.status).toBe("pending");
  });
});

describe("coaching ends while messages are sending", () => {
  it("a refusal doesn't bring the message back, and the next isn't sent", async () => {
    const s = await ready();
    queueChatMessageCommand(s.deps, COACH, CH, draft("one"));
    queueChatMessageCommand(s.deps, COACH, CH, draft("two"));
    const send = jest
      .spyOn(s.chat, "sendMessage")
      .mockImplementation(async () => {
        s.storage.removeChatChannel(COACH, CH);
        return fail(FROZEN);
      });
    await flushChatOutboxCommand(s.deps, COACH);
    expect(send).toHaveBeenCalledTimes(1);
    expect(s.storage.getChatOutbox(COACH)).toEqual([]);
  });

  it("nor does a photo that finishes uploading afterwards", async () => {
    const s = await ready();
    queueChatMessageCommand(s.deps, COACH, CH, {
      ...draft("photo"),
      imageUri: "file:///p.jpg",
    });
    jest.spyOn(s.chat, "uploadImage").mockImplementation(async () => {
      s.storage.removeChatChannel(COACH, CH);
      return ok("https://cdn.test/p.jpg");
    });
    const send = jest.spyOn(s.chat, "sendMessage");
    await flushChatOutboxCommand(s.deps, COACH);
    expect(send).not.toHaveBeenCalled();
    expect(s.storage.getChatOutbox(COACH)).toEqual([]);
  });
});

describe("loading and reading a thread", () => {
  it("loads into the cache and clears outbox items Stream has", async () => {
    const { deps, chat, storage } = await ready();
    queueChatMessageCommand(deps, COACH, CH, draft("sent elsewhere"));
    await chat.sendMessage(CH, {
      id: "msg-1",
      text: "sent elsewhere",
      attachments: [],
    });
    const res = await loadChatThreadCommand(deps, COACH, CH);
    expect(res.ok && res.value.map((m) => m.id)).toEqual(["msg-1"]);
    expect(storage.getChatOutbox(COACH)).toEqual([]);
    expect(storage.getCachedChatThreads(COACH)[0]!.lastMessage!.id).toBe(
      "msg-1",
    );
  });

  it("is offline when not connected or the load fails", async () => {
    const { deps, chat } = setup();
    expect(await loadChatThreadCommand(deps, COACH, CH)).toEqual(
      fail("offline"),
    );
    await connectChatCommand(deps, COACH);
    chat.loadResults.push(fail(OFFLINE));
    expect(await loadChatThreadCommand(deps, COACH, CH)).toEqual(
      fail("offline"),
    );
    chat.loadResults.push(fail(FROZEN));
    expect(await loadChatThreadCommand(deps, COACH, CH)).toEqual(fail("error"));
  });

  it("marks read locally and in Stream", async () => {
    const { deps, chat, storage } = await ready();
    const [t] = storage.getCachedChatThreads(COACH);
    storage.cacheChatThreads(COACH, [{ ...t!, unread: 3 }]);
    await markChatReadCommand(deps, COACH, CH);
    expect(storage.getCachedChatThreads(COACH)[0]!.unread).toBe(0);
    expect(chat.markReadCalls).toEqual([CH]);
    await chat.disconnect();
    await markChatReadCommand(deps, COACH, CH);
    expect(chat.markReadCalls).toEqual([CH]);
  });
});

describe("live events", () => {
  const incoming = (id: string, userId: string, at: string): ChatMessage => ({
    id,
    channelId: CH,
    userId,
    text: id,
    createdAt: at,
    attachments: [],
  });

  it("records new messages, unread unless open, and clears own outbox echoes", async () => {
    const { deps, storage } = await ready();
    applyChatEventCommand(
      deps,
      COACH,
      {
        type: "message",
        channelId: CH,
        message: incoming("a", "client-1", "2026-11-29T10:00:00.000Z"),
      },
      null,
    );
    expect(storage.getCachedChatThreads(COACH)[0]!.unread).toBe(1);
    applyChatEventCommand(
      deps,
      COACH,
      {
        type: "message",
        channelId: CH,
        message: incoming("b", "client-1", "2026-11-29T10:01:00.000Z"),
      },
      CH,
    );
    expect(storage.getCachedChatThreads(COACH)[0]!.unread).toBe(1);
    queueChatMessageCommand(deps, COACH, CH, draft("mine"));
    applyChatEventCommand(
      deps,
      COACH,
      {
        type: "message",
        channelId: CH,
        message: incoming("msg-1", COACH, "2026-11-29T10:02:00.000Z"),
      },
      null,
    );
    expect(storage.getChatOutbox(COACH)).toEqual([]);
    applyChatEventCommand(
      deps,
      COACH,
      {
        type: "message",
        channelId: CH,
        message: incoming("c", COACH, "2026-11-29T10:03:00.000Z"),
      },
      null,
    );
    expect(storage.getCachedChatMessages(COACH, CH).map((m) => m.id)).toEqual([
      "a",
      "b",
      "msg-1",
      "c",
    ]);
  });

  it("tracks the other person's read time and own reads elsewhere", async () => {
    const { deps, storage } = await ready();
    const t = storage.getCachedChatThreads(COACH)[0] as ChatThread;
    storage.cacheChatThreads(COACH, [{ ...t, unread: 2 }]);
    applyChatEventCommand(
      deps,
      COACH,
      {
        type: "read",
        channelId: CH,
        userId: "client-1",
        at: "2026-11-29T10:00:00.000Z",
      },
      null,
    );
    applyChatEventCommand(
      deps,
      COACH,
      {
        type: "read",
        channelId: CH,
        userId: "client-1",
        at: "2026-11-29T09:00:00.000Z",
      },
      null,
    );
    expect(storage.getCachedChatThreads(COACH)[0]!.otherLastReadAt).toBe(
      "2026-11-29T10:00:00.000Z",
    );
    applyChatEventCommand(
      deps,
      COACH,
      { type: "read", channelId: CH, userId: COACH, at: "x" },
      null,
    );
    expect(storage.getCachedChatThreads(COACH)[0]!.unread).toBe(0);
    applyChatEventCommand(
      deps,
      COACH,
      { type: "read", channelId: "unknown", userId: "x", at: "x" },
      null,
    );
    applyChatEventCommand(
      deps,
      COACH,
      { type: "connection", online: true },
      null,
    );
  });

  it("notifies listeners and lets them unsubscribe", () => {
    const seen = jest.fn();
    const off = onChatChanged(seen);
    notifyChatChanged();
    off();
    notifyChatChanged();
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("translations (PER-246)", () => {
  const sent: ChatMessage = {
    id: "m1",
    channelId: CH,
    userId: "client-1",
    text: "Dem Knie geht es gut.",
    createdAt: "2026-11-29T09:01:00.000Z",
    attachments: [],
    senderLanguage: "de",
  };
  const newer: ChatMessage = {
    ...sent,
    id: "m2",
    text: "Bis morgen.",
    createdAt: "2026-11-29T09:02:00.000Z",
  };
  const translation = {
    status: "translated" as const,
    language: "en",
    sourceLanguage: "de",
    text: "The knee is fine.",
  };

  async function thread() {
    const s = setup();
    s.api.chatToken = {
      ...s.api.chatToken,
      translationKey: TEST_TRANSLATION_KEY,
    };
    await connectChatCommand(s.deps, COACH);
    await refreshChatThreadsCommand(s.deps, COACH);
    for (const message of [sent, newer]) {
      applyChatEventCommand(
        s.deps,
        COACH,
        { type: "message", channelId: CH, message },
        null,
      );
    }
    const stored = () => s.storage.getCachedChatMessages(COACH, CH);
    const inbox = () => s.storage.getCachedChatThreads(COACH)[0]!;
    return { ...s, stored, inbox };
  }

  it("connects with the server's key, or none while translation is off", async () => {
    const on = await thread();
    expect(on.chat.translates()).toBe(true);
    const off = await ready();
    expect(off.chat.translationKey).toBeNull();
    expect(off.chat.translates()).toBe(false);
  });

  it("lets go of the key and every saved translation once it is switched off", async () => {
    const s = await thread();
    const translated = { ...newer, translation };
    applyChatEventCommand(
      s.deps,
      COACH,
      { type: "updated", channelId: CH, message: translated },
      null,
    );
    expect(s.inbox().lastMessage).toEqual(translated);
    const plain = ({ senderLanguage: _, ...m }: ChatMessage) => m;

    // The next token, 24 hours at most after the last one.
    s.api.chatToken = { ...s.api.chatToken, translationKey: null };
    const heard = jest.fn();
    const stop = onChatChanged(heard);
    await s.chat.tokenProvider!();
    stop();
    expect(heard).toHaveBeenCalled();
    expect(s.chat.translates()).toBe(false);
    expect(s.stored()).toEqual([plain(sent), plain(newer)]);
    expect(s.inbox().lastMessage).toEqual(plain(newer));

    // Switched on again: the token after that says so.
    s.api.chatToken = {
      ...s.api.chatToken,
      translationKey: TEST_TRANSLATION_KEY,
    };
    await s.chat.tokenProvider!();
    expect(s.chat.translates()).toBe(true);
  });

  it("lets go of them on opening the app too", async () => {
    const s = await thread();
    await s.chat.disconnect();
    s.api.chatToken = { ...s.api.chatToken, translationKey: null };
    await connectChatCommand(s.deps, COACH);
    expect(JSON.stringify(s.stored())).not.toContain("senderLanguage");
    expect(s.stored()).toHaveLength(2);
  });

  it("an update replaces its message only: nothing moves or becomes unread", async () => {
    const s = await thread();
    const changed = { ...sent, translation };
    const heard = jest.fn();
    const stop = onChatChanged(heard);
    applyChatEventCommand(
      s.deps,
      COACH,
      { type: "updated", channelId: CH, message: changed },
      null,
    );
    stop();
    expect(s.stored()).toEqual([changed, newer]);
    expect(s.inbox().unread).toBe(2);
    expect(s.inbox().lastMessage).toEqual(newer);
    expect(heard).toHaveBeenCalledTimes(1);
    const last = { ...newer, text: "Bis Freitag." };
    applyChatEventCommand(
      s.deps,
      COACH,
      { type: "updated", channelId: CH, message: last },
      null,
    );
    expect(s.inbox().lastMessage).toEqual(last);
    expect(s.inbox().unread).toBe(2);
  });

  it("an update to a message this phone doesn't hold adds nothing", async () => {
    const s = await thread();
    applyChatEventCommand(
      s.deps,
      COACH,
      { type: "updated", channelId: CH, message: { ...sent, id: "old" } },
      null,
    );
    expect(s.stored().map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  const retry = (s: { deps: ChatDeps }, id = "m1") =>
    retryChatTranslationCommand(s.deps, COACH, CH, id, "en");

  it("Try again keeps the server's translation with the message", async () => {
    const s = await thread();
    s.api.chatTranslationResults.push(
      ok({
        status: "translated",
        translation: signedTranslation(sent, translation),
      }),
    );
    expect(await retry(s)).toBe(true);
    expect(s.api.chatTranslationCalls).toEqual([
      { channelId: CH, messageId: "m1" },
    ]);
    expect(s.stored()[0]).toEqual({ ...sent, translation });
  });

  it("Try again settles a message that needs no translation", async () => {
    const s = await thread();
    s.api.chatTranslationResults.push(
      ok({ status: "not_needed", translation: null }),
    );
    expect(await retry(s)).toBe(true);
    expect(s.stored()[0]!.translation).toEqual({
      status: "not_needed",
      language: "en",
      sourceLanguage: null,
      text: null,
    });
  });

  it("Try again changes nothing when it fails or the answer doesn't fit", async () => {
    const s = await thread();
    expect(await retry(s)).toBe(false);
    // Signed for the text before an edit.
    s.api.chatTranslationResults.push(
      ok({
        status: "translated",
        translation: signedTranslation({ ...sent, text: "Alt" }, translation),
      }),
      ok({ status: "translated", translation }),
      ok({ status: "not_needed", translation: null }),
    );
    expect(await retry(s)).toBe(false);
    expect(await retry(s)).toBe(false);
    expect(await retry(s, "gone")).toBe(false);
    expect(s.stored()).toEqual([sent, newer]);
  });
});
