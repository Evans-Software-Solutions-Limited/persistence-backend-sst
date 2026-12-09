import { describe, expect, it, vi } from "vitest";
import type { Channel, Event, StreamChat } from "stream-chat";
import {
  mapEvent,
  StreamTransport,
  summaryOf,
  toFailure,
} from "../chat/streamTransport";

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
          id: "gone",
          type: "deleted",
          user: { id: "client" },
          created_at: "2026-11-29T10:00:00Z",
        },
      ],
      read: {
        coach: { last_read: "2026-11-29T08:00:00Z", unread_messages: 1 },
        client: { last_read: new Date("2026-11-29T09:30:00Z") },
        other: { last_read: "2026-11-29T09:00:00Z" },
        bad: { last_read: "nope" },
        none: {},
      },
    },
    countUnread: vi.fn(() => 4),
    watch: vi.fn(async () => ({
      messages: [
        {
          id: "m1",
          user: { id: "client" },
          created_at: "2026-11-29T09:00:00Z",
        },
        {},
      ],
    })),
    sendMessage: vi.fn(async (m: { id: string; text: string }) => ({
      message: {
        ...m,
        user: { id: "coach" },
        created_at: "2026-11-29T11:00:00Z",
      },
    })),
    sendImage: vi.fn(async () => ({ file: "https://cdn/p.jpg" })),
    markRead: vi.fn(async () => null),
    ...over,
  };
}

function fakeClient(channel = fakeChannel()) {
  let handler: ((e: Event) => void) | null = null;
  const unsubscribe = vi.fn();
  const raw = {
    on: vi.fn((h: (e: Event) => void) => {
      handler = h;
      return { unsubscribe };
    }),
    connectUser: vi.fn(async () => undefined),
    disconnectUser: vi.fn(async () => undefined),
    channel: vi.fn(() => channel),
    queryChannels: vi.fn(async () => [channel]),
  };
  return {
    raw,
    channel,
    unsubscribe,
    client: raw as unknown as StreamChat,
    fire: (e: Partial<Event>) => handler?.(e as Event),
  };
}

describe("StreamTransport (PER-136)", () => {
  it("concurrent connects share one client (Inspector Brad, #584)", async () => {
    const f = fakeClient();
    let release!: () => void;
    f.raw.connectUser.mockImplementationOnce(
      () => new Promise<undefined>((r) => (release = () => r(undefined))),
    );
    const create = vi.fn(() => f.client);
    const t = new StreamTransport(create);
    const a = t.connect("k", "coach", async () => "t");
    const b = t.connect("k", "coach", async () => "t");
    await Promise.resolve();
    await Promise.resolve();
    release();
    await Promise.all([a, b]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(f.raw.connectUser).toHaveBeenCalledTimes(1);
    expect(t.isConnectedAs("coach")).toBe(true);
  });

  it("connect, disconnect, connect again (StrictMode) gets a live connection", async () => {
    const f = fakeClient();
    let release!: () => void;
    f.raw.connectUser.mockImplementationOnce(
      () => new Promise<undefined>((r) => (release = () => r(undefined))),
    );
    const create = vi.fn(() => f.client);
    const t = new StreamTransport(create);
    const first = t.connect("k", "coach", async () => "t");
    await Promise.resolve();
    await Promise.resolve();
    await t.disconnect();
    const second = t.connect("k", "coach", async () => "t");
    release();
    await expect(first).rejects.toMatchObject({ status: null });
    await expect(second).resolves.toBeUndefined();
    expect(create).toHaveBeenCalledTimes(2);
    expect(t.isConnectedAs("coach")).toBe(true);
  });

  it("a disconnect during connect closes the new client", async () => {
    const f = fakeClient();
    let release!: () => void;
    f.raw.connectUser.mockImplementationOnce(
      () => new Promise<undefined>((r) => (release = () => r(undefined))),
    );
    const t = new StreamTransport(() => f.client);
    const a = t.connect("k", "coach", async () => "t");
    await Promise.resolve();
    await Promise.resolve();
    await t.disconnect();
    release();
    await expect(a).rejects.toMatchObject({ status: null });
    expect(t.isConnectedAs("coach")).toBe(false);
    expect(f.raw.disconnectUser).toHaveBeenCalled();
  });

  it("connects once, maps events, and reconnects as another user", async () => {
    const f = fakeClient();
    const t = new StreamTransport(() => f.client);
    const seen = vi.fn();
    const off = t.subscribe(seen);
    await t.connect("k", "coach", async () => "tok");
    expect(t.isConnectedAs("coach")).toBe(true);
    await t.connect("k", "coach", async () => "tok");
    expect(f.raw.connectUser).toHaveBeenCalledTimes(1);
    f.fire({
      type: "message.new",
      cid: "coaching:coach-1",
      message: {
        id: "m",
        user: { id: "client" },
        created_at: "2026-11-29T09:00:00Z",
      } as never,
    });
    f.fire({ type: "typing.start", channel_id: "coach-1" });
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    await t.connect("k", "other", async () => "tok");
    expect(f.unsubscribe).toHaveBeenCalled();
    f.raw.disconnectUser.mockRejectedValueOnce(new Error("closed"));
    await t.disconnect();
    expect(t.isConnectedAs("other")).toBe(false);
  });

  it("a failed connect throws a failure and stays disconnected", async () => {
    const f = fakeClient();
    f.raw.connectUser.mockRejectedValueOnce(
      Object.assign(new Error("nope"), { status: 401 }),
    );
    const t = new StreamTransport(() => f.client);
    await expect(
      t.connect("k", "coach", async () => "t"),
    ).rejects.toMatchObject({
      status: 401,
      message: "nope",
    });
    expect(t.isConnectedAs("coach")).toBe(false);
    await expect(t.queryThreads("coach")).rejects.toMatchObject({
      status: null,
    });
    await expect(t.markRead("c")).rejects.toMatchObject({ status: null });
  });

  it("queries, watches, sends, uploads and marks read on `coaching`", async () => {
    const f = fakeClient();
    const t = new StreamTransport(() => f.client);
    await t.connect("k", "coach", async () => "t");
    expect(await t.queryThreads("coach")).toEqual([
      {
        channelId: "coach-1",
        lastMessage: expect.objectContaining({ id: "m0" }),
        unread: 1,
        otherLastReadAt: "2026-11-29T09:30:00.000Z",
      },
    ]);
    expect(f.raw.queryChannels).toHaveBeenCalledWith(
      { type: "coaching", members: { $in: ["coach"] } },
      [{ last_message_at: -1 }],
      { watch: true, state: true, message_limit: 1, limit: 30 },
    );
    const w = await t.watch("coach-1", "coach");
    expect(f.raw.channel).toHaveBeenCalledWith("coaching", "coach-1");
    expect(w.messages.map((m) => m.id)).toEqual(["m1"]);
    const sent = await t.send("coach-1", {
      id: "x",
      text: "hi",
      attachments: [],
    });
    expect(sent).toMatchObject({ id: "x", userId: "coach" });
    const file = new File(["x"], "p.jpg", { type: "image/jpeg" });
    expect(await t.uploadImage("coach-1", file)).toBe("https://cdn/p.jpg");
    expect(f.channel.sendImage).toHaveBeenCalledWith(
      file,
      "p.jpg",
      "image/jpeg",
    );
    await t.markRead("coach-1");
    expect(f.channel.markRead).toHaveBeenCalled();
  });

  it("turns empty or failed Stream replies into failures", async () => {
    const f = fakeClient();
    const t = new StreamTransport(() => f.client);
    await t.connect("k", "coach", async () => "t");
    f.channel.sendMessage.mockResolvedValueOnce({ message: {} } as never);
    await expect(
      t.send("c", { id: "x", text: "", attachments: [] }),
    ).rejects.toMatchObject({ status: 500 });
    f.channel.sendImage.mockResolvedValueOnce({} as never);
    await expect(
      t.uploadImage("c", new File([], "a.jpg")),
    ).rejects.toMatchObject({ status: 500 });
    f.channel.sendMessage.mockRejectedValueOnce({
      response: { status: 403 },
      message: "frozen",
    });
    await expect(
      t.send("c", { id: "x", text: "", attachments: [] }),
    ).rejects.toMatchObject({
      status: 403,
      message: "frozen",
    });
  });

  it("builds a real client by default", () => {
    expect(new StreamTransport()).toBeInstanceOf(StreamTransport);
  });
});

describe("helpers", () => {
  it("summaryOf falls back to countUnread", () => {
    const ch = fakeChannel({
      id: undefined,
      state: { latestMessages: undefined, read: undefined },
    });
    expect(summaryOf(ch as unknown as Channel, "coach")).toEqual({
      channelId: "",
      lastMessage: null,
      unread: 4,
      otherLastReadAt: null,
    });
  });

  it("mapEvent covers reads and unknowns", () => {
    expect(mapEvent({ type: "message.new" } as Event)).toBeNull();
    expect(
      mapEvent({ type: "message.new", channel_id: "c", message: {} } as Event),
    ).toBeNull();
    expect(
      mapEvent({
        type: "message.read",
        channel_id: "c",
        user: { id: "u" },
        created_at: "2026-11-29T10:00:00Z",
      } as Event),
    ).toEqual({
      type: "read",
      channelId: "c",
      userId: "u",
      at: "2026-11-29T10:00:00.000Z",
    });
    expect(
      mapEvent({
        type: "notification.mark_read",
        channel_id: "c",
        user: { id: "u" },
      } as Event),
    ).toMatchObject({
      type: "read",
    });
    expect(
      mapEvent({ type: "message.read", channel_id: "c" } as Event),
    ).toBeNull();
    expect(
      mapEvent({
        type: "notification.message_new",
        channel_id: "c",
        message: {
          id: "m",
          user: { id: "u" },
          created_at: "2026-11-29T10:00:00Z",
        },
      } as Event),
    ).toMatchObject({ type: "message" });
  });

  it("toFailure reads statuses", () => {
    const e = toFailure({ status: 409, message: "y" });
    expect(toFailure(e)).toBe(e);
    expect(toFailure(null)).toMatchObject({
      status: null,
      message: "Chat request failed",
    });
    expect(toFailure({ status: 400, message: "x" })).toMatchObject({
      status: 400,
      message: "x",
    });
  });

  it("toFailure reads Stream's websocket refusals, so they aren't 'offline'", () => {
    // connectUser rejects with the refusal serialised into the message.
    const refused = new Error(
      JSON.stringify({
        code: 2,
        StatusCode: 401,
        message: "token signature is invalid",
        isWSFailure: false,
      }),
    );
    expect(toFailure(refused).status).toBe(401);
    // Or with StatusCode set on the error itself.
    expect(
      toFailure(Object.assign(new Error("WS failed"), { StatusCode: 403 }))
        .status,
    ).toBe(403);
    // The socket never opened (no network, or blocked): still no status.
    const neverOpened = new Error(
      JSON.stringify({
        code: "",
        StatusCode: "",
        message: "initial WS connection could not be established",
        isWSFailure: true,
      }),
    );
    expect(toFailure(neverOpened).status).toBeNull();
    expect(toFailure(new Error("{not json")).status).toBeNull();
  });
});
