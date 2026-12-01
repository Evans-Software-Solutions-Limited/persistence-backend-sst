jest.mock("stream-chat", () => ({ StreamChat: jest.fn() }));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: "staging" } } },
}));

import type { Channel, Event, StreamChat } from "stream-chat";
import { StreamChat as MockStreamChat } from "stream-chat";
import {
  mapEvent,
  pushProviderName,
  StreamChatAdapter,
  summaryOf,
  toChatError,
} from "../stream-chat.adapter";
import { ok } from "@/shared/errors";

type Handler = (e: Event) => void;

function fakeChannel(over: Record<string, unknown> = {}) {
  return {
    id: "coach-1",
    state: {
      latestMessages: [
        {
          id: "m0",
          user: { id: "client" },
          created_at: "2026-11-29T09:00:00Z",
          text: "a",
        },
        {
          id: "deleted",
          type: "deleted",
          user: { id: "client" },
          created_at: "2026-11-29T10:00:00Z",
        },
      ],
      read: {
        coach: {
          last_read: new Date("2026-11-29T08:00:00Z"),
          unread_messages: 2,
        },
        client: { last_read: "2026-11-29T09:30:00Z" },
        other: { last_read: "2026-11-29T09:10:00Z" },
        bad: { last_read: "nope" },
        none: {},
      },
    },
    countUnread: jest.fn(() => 7),
    watch: jest.fn(async () => ({
      messages: [
        {
          id: "m1",
          user: { id: "client" },
          created_at: "2026-11-29T09:00:00Z",
          text: "hi",
        },
        { nope: true },
      ],
    })),
    sendMessage: jest.fn(async (m: { id: string; text: string }) => ({
      message: {
        ...m,
        user: { id: "coach" },
        created_at: "2026-11-29T11:00:00Z",
      },
    })),
    sendImage: jest.fn(async () => ({ file: "https://cdn/x.jpg" })),
    markRead: jest.fn(async () => null),
    ...over,
  };
}

function fakeClient(channel = fakeChannel()) {
  let handler: Handler | null = null;
  const unsubscribe = jest.fn();
  const client = {
    on: jest.fn((h: Handler) => {
      handler = h;
      return { unsubscribe };
    }),
    connectUser: jest.fn(async () => undefined),
    disconnectUser: jest.fn(async () => undefined),
    channel: jest.fn(() => channel),
    queryChannels: jest.fn(async () => [channel]),
    addDevice: jest.fn(async () => ({})),
    removeDevice: jest.fn(async () => ({})),
  };
  return {
    client: client as unknown as StreamChat,
    raw: client,
    channel,
    unsubscribe,
    fire: (e: Partial<Event>) => handler?.(e as Event),
  };
}

async function connected(f = fakeClient()) {
  const adapter = new StreamChatAdapter(() => f.client);
  const token = jest.fn(async () => "t");
  const res = await adapter.connect({ apiKey: "k", userId: "coach", token });
  expect(res.ok).toBe(true);
  return { adapter, f, token };
}

async function waitForCall(fn: jest.Mock) {
  for (let i = 0; i < 20 && fn.mock.calls.length === 0; i++) {
    await Promise.resolve();
  }
  expect(fn).toHaveBeenCalled();
}

describe("StreamChatAdapter", () => {
  it("connects once per user, disconnects and reconnects as another", async () => {
    const { adapter, f } = await connected();
    expect(f.raw.connectUser).toHaveBeenCalledWith(
      { id: "coach" },
      expect.any(Function),
    );
    expect(adapter.isConnectedAs("coach")).toBe(true);
    await adapter.connect({
      apiKey: "k",
      userId: "coach",
      token: async () => "t",
    });
    expect(f.raw.connectUser).toHaveBeenCalledTimes(1);
    await adapter.connect({
      apiKey: "k",
      userId: "other",
      token: async () => "t",
    });
    expect(f.raw.disconnectUser).toHaveBeenCalledTimes(1);
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(adapter.isConnectedAs("other")).toBe(true);
    f.raw.disconnectUser.mockRejectedValueOnce(new Error("closed"));
    await adapter.disconnect();
    expect(adapter.isConnectedAs("other")).toBe(false);
    await adapter.disconnect();
  });

  it("reports a failed connect and stays disconnected", async () => {
    const f = fakeClient();
    f.raw.connectUser.mockRejectedValueOnce(new Error("Network Error"));
    const adapter = new StreamChatAdapter(() => f.client);
    const res = await adapter.connect({
      apiKey: "k",
      userId: "coach",
      token: async () => "t",
    });
    expect(res).toEqual({
      ok: false,
      error: {
        kind: "chat",
        status: null,
        code: null,
        message: "Network Error",
      },
    });
    expect(adapter.isConnectedAs("coach")).toBe(false);
  });

  it("a failed connect that a newer connect replaced leaves the new client open", async () => {
    const a = fakeClient();
    const b = fakeClient();
    let rejectA: (e: Error) => void = () => undefined;
    a.raw.connectUser.mockImplementationOnce(
      () =>
        new Promise<undefined>((_, reject) => {
          rejectA = reject;
        }),
    );
    const clients = [a.client, b.client];
    const adapter = new StreamChatAdapter(() => clients.shift()!);
    const first = adapter.connect({
      apiKey: "k",
      userId: "athlete-a",
      token: async () => "ta",
    });
    await waitForCall(a.raw.connectUser);
    // B signs in while A's handshake is still in flight: A's client closes.
    const second = await adapter.connect({
      apiKey: "k",
      userId: "user-b",
      token: async () => "tb",
    });
    expect(second.ok).toBe(true);
    expect(a.raw.disconnectUser).toHaveBeenCalledTimes(1);
    // A's handshake then fails because its client was closed.
    rejectA(new Error("closed"));
    const res = await first;
    expect(res.ok).toBe(false);
    expect(adapter.isConnectedAs("user-b")).toBe(true);
    expect(b.raw.disconnectUser).not.toHaveBeenCalled();
    expect(b.unsubscribe).not.toHaveBeenCalled();
  });

  it("a same-user connect during the handshake shares its real result", async () => {
    const f = fakeClient();
    let rejectHandshake: (e: Error) => void = () => undefined;
    f.raw.connectUser.mockImplementationOnce(
      () =>
        new Promise<undefined>((_, reject) => {
          rejectHandshake = reject;
        }),
    );
    const adapter = new StreamChatAdapter(() => f.client);
    const input = { apiKey: "k", userId: "coach", token: async () => "t" };
    const first = adapter.connect(input);
    await waitForCall(f.raw.connectUser);
    expect(adapter.pendingConnect("coach")).not.toBeNull();
    expect(adapter.pendingConnect("other")).toBeNull();
    const second = adapter.connect(input);
    rejectHandshake(new Error("Network Error"));
    const [a, b] = await Promise.all([first, second]);
    expect(a.ok).toBe(false);
    expect(b).toEqual(a);
    expect(f.raw.connectUser).toHaveBeenCalledTimes(1);
    expect(adapter.pendingConnect("coach")).toBeNull();
    expect(adapter.isConnectedAs("coach")).toBe(false);
  });

  it("a same-user connect while the old client closes shares the connect", async () => {
    const a = fakeClient();
    const b = fakeClient();
    const spare = fakeClient();
    const made = [a.client, b.client, spare.client];
    const create = jest.fn(() => made.shift()!);
    const adapter = new StreamChatAdapter(create);
    await adapter.connect({ apiKey: "k", userId: "a", token: async () => "t" });
    let closed: () => void = () => undefined;
    a.raw.disconnectUser.mockImplementationOnce(
      () =>
        new Promise<undefined>(
          (resolve) => (closed = () => resolve(undefined)),
        ),
    );
    const input = { apiKey: "k", userId: "b", token: async () => "t" };
    const first = adapter.connect(input);
    await waitForCall(a.raw.disconnectUser);
    // B's rerun arrives while A's socket is still closing.
    const second = adapter.connect(input);
    closed();
    expect(await first).toEqual(ok(undefined));
    expect(await second).toEqual(ok(undefined));
    expect(create).toHaveBeenCalledTimes(2);
    expect(spare.raw.connectUser).not.toHaveBeenCalled();
    expect(adapter.isConnectedAs("b")).toBe(true);
  });

  it("a disconnect while the old client closes cancels the connect", async () => {
    const a = fakeClient();
    const b = fakeClient();
    const made = [a.client, b.client];
    const adapter = new StreamChatAdapter(() => made.shift()!);
    await adapter.connect({ apiKey: "k", userId: "a", token: async () => "t" });
    let closed: () => void = () => undefined;
    a.raw.disconnectUser.mockImplementationOnce(
      () =>
        new Promise<undefined>(
          (resolve) => (closed = () => resolve(undefined)),
        ),
    );
    const pending = adapter.connect({
      apiKey: "k",
      userId: "b",
      token: async () => "t",
    });
    await waitForCall(a.raw.disconnectUser);
    const off = adapter.disconnect();
    closed();
    await off;
    const res = await pending;
    expect(res.ok).toBe(false);
    expect(b.raw.connectUser).not.toHaveBeenCalled();
    expect(adapter.isConnectedAs("b")).toBe(false);
  });

  it("builds a real client by default", async () => {
    jest
      .mocked(MockStreamChat)
      .mockImplementation(() => fakeClient().client as never);
    const adapter = new StreamChatAdapter();
    await adapter.connect({
      apiKey: "key",
      userId: "u",
      token: async () => "t",
    });
    expect(MockStreamChat).toHaveBeenCalledWith("key", { timeout: 15_000 });
  });

  it("refuses calls before connecting", async () => {
    const adapter = new StreamChatAdapter(() => fakeClient().client);
    const res = await adapter.markRead("c");
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toMatchObject({
      status: null,
      message: "Chat isn't connected",
    });
  });

  it("queries coaching channels and summarises them", async () => {
    const { adapter, f } = await connected();
    const res = await adapter.queryThreads("coach");
    expect(f.raw.queryChannels).toHaveBeenCalledWith(
      { type: "coaching", members: { $in: ["coach"] } },
      [{ last_message_at: -1 }],
      { watch: true, state: true, message_limit: 1, limit: 30 },
    );
    expect(res.ok && res.value).toEqual([
      {
        channelId: "coach-1",
        lastMessage: expect.objectContaining({ id: "m0" }),
        unread: 2,
        otherLastReadAt: "2026-11-29T09:30:00.000Z",
      },
    ]);
  });

  it("loads, sends, uploads, marks read and adds devices on `coaching`", async () => {
    const { adapter, f } = await connected();
    const loaded = await adapter.loadMessages("coach-1", "coach", 100);
    expect(f.raw.channel).toHaveBeenCalledWith("coaching", "coach-1");
    expect(f.channel.watch).toHaveBeenCalledWith({ messages: { limit: 100 } });
    expect(loaded.ok && loaded.value.messages.map((m) => m.id)).toEqual(["m1"]);

    const sent = await adapter.sendMessage("coach-1", {
      id: "msg-1",
      text: "yo",
      attachments: [],
    });
    expect(f.channel.sendMessage).toHaveBeenCalledWith({
      id: "msg-1",
      text: "yo",
      attachments: [],
    });
    expect(sent.ok && sent.value).toMatchObject({
      id: "msg-1",
      userId: "coach",
    });

    const up = await adapter.uploadImage("coach-1", "file:///a/b/photo.jpg");
    expect(f.channel.sendImage).toHaveBeenCalledWith(
      "file:///a/b/photo.jpg",
      "photo.jpg",
      "image/jpeg",
    );
    expect(up).toEqual({ ok: true, value: "https://cdn/x.jpg" });
    await adapter.uploadImage("coach-1", "");
    expect(f.channel.sendImage).toHaveBeenLastCalledWith(
      "",
      "photo.jpg",
      "image/jpeg",
    );

    expect(await adapter.markRead("coach-1")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await adapter.addDevice("tok", "apn")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(f.raw.addDevice).toHaveBeenCalledWith(
      "tok",
      "apn",
      undefined,
      "ios-staging",
    );
    expect(await adapter.removeDevice("tok")).toEqual({
      ok: true,
      value: undefined,
    });
    expect(f.raw.removeDevice).toHaveBeenCalledWith("tok");
    f.raw.removeDevice.mockRejectedValueOnce(new Error("no"));
    expect((await adapter.removeDevice("tok")).ok).toBe(false);
  });

  it("passes Stream errors through", async () => {
    const { adapter, f } = await connected();
    f.channel.sendMessage.mockRejectedValueOnce(
      Object.assign(new Error("already exists"), { status: 400, code: 4 }),
    );
    const res = await adapter.sendMessage("coach-1", {
      id: "x",
      text: "",
      attachments: [],
    });
    expect(!res.ok && res.error).toEqual({
      kind: "chat",
      status: 400,
      code: 4,
      message: "already exists",
    });
    f.channel.sendMessage.mockResolvedValueOnce({ message: {} } as never);
    expect(
      (
        await adapter.sendMessage("coach-1", {
          id: "x",
          text: "",
          attachments: [],
        })
      ).ok,
    ).toBe(false);
    f.channel.sendImage.mockResolvedValueOnce({} as never);
    expect((await adapter.uploadImage("coach-1", "file:///x.jpg")).ok).toBe(
      false,
    );
    f.channel.sendImage.mockRejectedValueOnce(new Error("big"));
    expect((await adapter.uploadImage("coach-1", "file:///x.jpg")).ok).toBe(
      false,
    );
    f.channel.markRead.mockRejectedValueOnce(new Error("no"));
    expect((await adapter.markRead("coach-1")).ok).toBe(false);
    f.raw.addDevice.mockRejectedValueOnce(new Error("no"));
    expect((await adapter.addDevice("t", "firebase")).ok).toBe(false);
  });

  it("forwards mapped events to subscribers until they unsubscribe", async () => {
    const { adapter, f } = await connected();
    const seen = jest.fn();
    const off = adapter.subscribe(seen);
    f.fire({ type: "health.check" });
    f.fire({
      type: "message.new",
      cid: "coaching:coach-1",
      message: {
        id: "m",
        user: { id: "client" },
        created_at: "2026-11-29T09:00:00Z",
      } as never,
    });
    off();
    f.fire({ type: "connection.changed", online: true });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0][0]).toMatchObject({
      type: "message",
      channelId: "coach-1",
    });
  });
});

describe("summaryOf", () => {
  it("falls back to messages and countUnread", () => {
    const ch = fakeChannel({
      id: undefined,
      state: { messages: [], read: undefined },
    }) as unknown as Channel;
    expect(summaryOf(ch, "coach")).toEqual({
      channelId: "",
      lastMessage: null,
      unread: 7,
      otherLastReadAt: null,
    });
    const none = fakeChannel({ state: { read: {} } }) as unknown as Channel;
    expect(summaryOf(none, "coach").lastMessage).toBeNull();
  });
});

describe("mapEvent", () => {
  const base = { created_at: "2026-11-29T09:00:00Z" };
  it("maps messages, reads and connection changes", () => {
    expect(
      mapEvent({
        type: "notification.message_new",
        channel_id: "c",
        message: {
          id: "m",
          user: { id: "u" },
          created_at: "2026-11-29T09:00:00Z",
        },
      } as Event),
    ).toMatchObject({ type: "message", channelId: "c" });
    expect(mapEvent({ type: "message.new", message: {} } as Event)).toBeNull();
    expect(
      mapEvent({ type: "message.new", channel_id: "c", message: {} } as Event),
    ).toBeNull();
    expect(
      mapEvent({
        ...base,
        type: "message.read",
        channel_id: "c",
        user: { id: "u" },
      } as Event),
    ).toEqual({
      type: "read",
      channelId: "c",
      userId: "u",
      at: "2026-11-29T09:00:00.000Z",
    });
    const noTime = mapEvent({
      type: "notification.mark_read",
      cid: "coaching:c",
      user: { id: "u" },
    } as Event);
    expect(noTime).toMatchObject({ type: "read", channelId: "c" });
    expect(
      mapEvent({ type: "message.read", channel_id: "c" } as Event),
    ).toBeNull();
    expect(
      mapEvent({ type: "connection.changed", online: false } as Event),
    ).toEqual({
      type: "connection",
      online: false,
    });
    expect(mapEvent({ type: "typing.start" } as Event)).toBeNull();
  });
});

describe("toChatError", () => {
  it("reads status from the error or its response", () => {
    expect(toChatError({ response: { status: 503 }, message: "down" })).toEqual(
      {
        kind: "chat",
        status: 503,
        code: null,
        message: "down",
      },
    );
    expect(toChatError({ code: "ERR", message: 1 })).toEqual({
      kind: "chat",
      status: null,
      code: "ERR",
      message: "Chat request failed",
    });
    expect(toChatError(null).message).toBe("Chat request failed");
  });
});

describe("pushProviderName", () => {
  it("names the Stream config for each platform and build", () => {
    expect(pushProviderName("apn", "production")).toBe("ios-production");
    expect(pushProviderName("firebase", "production")).toBe(
      "android-production",
    );
    expect(pushProviderName("apn", "staging")).toBe("ios-staging");
    expect(pushProviderName("firebase", "staging")).toBe("android-staging");
    expect(pushProviderName("apn", "development")).toBe("ios-development");
  });

  it("treats an unknown or missing variant as a development build", () => {
    expect(pushProviderName("firebase", undefined)).toBe("android-development");
    expect(pushProviderName("apn", "play-testing")).toBe("ios-development");
  });

  it("registers under the variant the adapter was built with", async () => {
    const f = fakeClient();
    const adapter = new StreamChatAdapter(() => f.client, "production");
    await adapter.connect({ apiKey: "k", userId: "u", token: async () => "t" });
    await adapter.addDevice("fcm", "firebase");
    expect(f.raw.addDevice).toHaveBeenCalledWith(
      "fcm",
      "firebase",
      undefined,
      "android-production",
    );
  });
});
