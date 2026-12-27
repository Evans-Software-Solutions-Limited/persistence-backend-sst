import type { MyCoach } from "@/domain/models/myCoaching";
import type {
  ChatMessage,
  ChatOutboxItem,
  ChatThread,
} from "@/domain/models/chat";
import {
  applyIncoming,
  AVATAR_TONE_COUNT,
  avatarToneIndex,
  applySummaries,
  classifySendError,
  clockTime,
  composerAccess,
  clientWeekLabel,
  firstNameOf,
  messagePrompt,
  fromStreamMessage,
  inboxRows,
  initialsOf,
  isReadByOther,
  isSendable,
  linkKindLabel,
  listTime,
  mergeMessages,
  newMessageTargets,
  outboxAsMessage,
  partyName,
  previewOf,
  quickTextReplies,
  reconcileThreads,
  refusedCopy,
  sendableOutbox,
  sharedItems,
  timeline,
  toStreamAttachments,
  unreadFromCoaches,
  unreadThreadCount,
  withQuickReply,
} from "../chat.service";

const msg = (
  id: string,
  at: string,
  userId = "coach",
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  channelId: "coach-1",
  userId,
  text: `text ${id}`,
  createdAt: at,
  attachments: [],
  ...extra,
});

const thread = (over: Partial<ChatThread> = {}): ChatThread => ({
  relationshipId: "1",
  channelId: "coach-1",
  otherParty: { id: "client", name: "Priya Shah", avatarUrl: null },
  state: "active",
  lastMessage: null,
  unread: 0,
  otherLastReadAt: null,
  ...over,
});

const out = (over: Partial<ChatOutboxItem> = {}): ChatOutboxItem => ({
  id: "o1",
  channelId: "coach-1",
  userId: "coach",
  text: "hello",
  link: null,
  localImageUri: null,
  uploadedImageUrl: null,
  createdAt: "2026-11-29T12:00:00.000Z",
  status: "pending",
  error: null,
  attempts: 0,
  ...over,
});

describe("names", () => {
  it("falls back, takes first names and initials", () => {
    expect(
      partyName({ id: "x", name: "  ", avatarUrl: null }, "Your coach"),
    ).toBe("Your coach");
    expect(
      partyName({ id: "x", name: "Ellie Hart", avatarUrl: null }, "-"),
    ).toBe("Ellie Hart");
    expect(firstNameOf("Ellie Hart")).toBe("Ellie");
    expect(initialsOf("Priya Shah")).toBe("PS");
    expect(initialsOf("Cher")).toBe("CH");
    expect(initialsOf("  ")).toBe("?");
    expect(linkKindLabel("meal_plan")).toBe("Meal plan");
  });
});

describe("fromStreamMessage", () => {
  it("maps text, images and link cards", () => {
    const m = fromStreamMessage(
      {
        id: "m1",
        text: "Here you go",
        user: { id: "coach" },
        created_at: new Date("2026-11-29T11:00:00Z"),
        attachments: [
          { type: "image", image_url: "https://cdn/x.jpg" },
          { type: "image", thumb_url: "https://cdn/t.jpg" },
          {
            type: "persistence_link",
            link_kind: "workout",
            item_id: "w1",
            title: "Upper B",
          },
          {
            type: "persistence_link",
            link_kind: "nope",
            item_id: "x",
            title: "x",
          },
          { type: "image" },
          { type: "file", asset_url: "https://cdn/f.pdf" },
          "junk",
        ],
      },
      "coach-1",
    );
    expect(m).toEqual({
      id: "m1",
      channelId: "coach-1",
      userId: "coach",
      text: "Here you go",
      createdAt: "2026-11-29T11:00:00.000Z",
      attachments: [
        { type: "image", url: "https://cdn/x.jpg" },
        { type: "image", url: "https://cdn/t.jpg" },
        { type: "link", link: { kind: "workout", id: "w1", title: "Upper B" } },
      ],
    });
  });

  it("flags system messages and reads user_id", () => {
    const m = fromStreamMessage(
      {
        id: "s",
        type: "system",
        user_id: "coach",
        created_at: "2026-11-29T11:00:00Z",
      },
      "c",
    );
    expect(m?.system).toBe(true);
    expect(m?.text).toBe("");
  });

  it("drops deleted, thread replies and broken messages", () => {
    const base = {
      id: "x",
      user: { id: "u" },
      created_at: "2026-11-29T11:00:00Z",
    };
    expect(fromStreamMessage({ ...base, type: "deleted" }, "c")).toBeNull();
    expect(fromStreamMessage({ ...base, deleted_at: "x" }, "c")).toBeNull();
    expect(fromStreamMessage({ ...base, parent_id: "p" }, "c")).toBeNull();
    expect(
      fromStreamMessage(
        { ...base, parent_id: "p", show_in_channel: true },
        "c",
      ),
    ).not.toBeNull();
    expect(fromStreamMessage({ ...base, created_at: "nope" }, "c")).toBeNull();
    expect(
      fromStreamMessage({ ...base, created_at: new Date("x") }, "c"),
    ).toBeNull();
    expect(fromStreamMessage({ ...base, id: "" }, "c")).toBeNull();
    expect(fromStreamMessage(null, "c")).toBeNull();
    expect(fromStreamMessage([], "c")).toBeNull();
  });
});

describe("toStreamAttachments", () => {
  it("adds the photo and the link card", () => {
    expect(toStreamAttachments(null, null)).toEqual([]);
    expect(
      toStreamAttachments(
        { kind: "form", id: "f1", title: "Check-in" },
        "https://i",
      ),
    ).toEqual([
      { type: "image", image_url: "https://i" },
      {
        type: "persistence_link",
        link_kind: "form",
        item_id: "f1",
        title: "Check-in",
      },
    ]);
  });
});

describe("mergeMessages", () => {
  it("dedupes by id, sorts, and keeps the last N", () => {
    const merged = mergeMessages(
      [msg("a", "2026-11-29T10:00:00Z"), msg("b", "2026-11-29T11:00:00Z")],
      [
        msg("b", "2026-11-29T11:00:00Z", "coach", { text: "edited" }),
        msg("c", "2026-11-29T09:00:00Z"),
      ],
      2,
    );
    expect(merged.map((m) => m.id)).toEqual(["a", "b"]);
    expect(merged[1]!.text).toBe("edited");
  });

  it("keeps 100 by default", () => {
    const many = Array.from({ length: 120 }, (_, i) =>
      msg(`m${i}`, new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString()),
    );
    const merged = mergeMessages([], many);
    expect(merged).toHaveLength(100);
    expect(merged[0]!.id).toBe("m20");
  });
});

describe("timeline", () => {
  it("lists sent then unsent, shows a replayed id once, and read state", () => {
    const items = timeline(
      [
        msg("a", "2026-11-29T10:00:00.000Z", "coach"),
        msg("b", "2026-11-29T10:05:00.000Z", "client"),
      ],
      [
        out({ id: "a" }),
        out({
          id: "o2",
          createdAt: "2026-11-29T12:01:00.000Z",
          status: "failed",
          error: "x",
        }),
        out({
          id: "o1",
          localImageUri: "file:///p.jpg",
          link: { kind: "workout", id: "w", title: "W" },
        }),
        out({ id: "other", channelId: "coach-2" }),
      ],
      "coach-1",
      "coach",
      "2026-11-29T10:01:00.000Z",
    );
    expect(items.map((i) => [i.message.id, i.status])).toEqual([
      ["a", "sent"],
      ["b", "sent"],
      ["o1", "pending"],
      ["o2", "failed"],
    ]);
    expect(items[0]!.read).toBe(true);
    expect(items[1]!.read).toBe(false);
    expect(items[2]!.message.attachments).toEqual([
      { type: "image", url: "file:///p.jpg" },
      { type: "link", link: { kind: "workout", id: "w", title: "W" } },
    ]);
  });

  it("prefers the uploaded photo url", () => {
    expect(
      outboxAsMessage(
        out({ localImageUri: "file:///a", uploadedImageUrl: "https://b" }),
      ).attachments,
    ).toEqual([{ type: "image", url: "https://b" }]);
  });

  it("read state needs a read time at or after the message", () => {
    const m = msg("a", "2026-11-29T10:00:00.000Z");
    expect(isReadByOther(m, null)).toBe(false);
    expect(isReadByOther(m, "2026-11-29T09:59:00.000Z")).toBe(false);
    expect(isReadByOther(m, "2026-11-29T10:00:00.000Z")).toBe(true);
  });
});

describe("sending rules", () => {
  it("sends oldest first and skips failed items", () => {
    expect(
      sendableOutbox([
        out({ id: "late", createdAt: "2026-11-29T13:00:00Z" }),
        out({ id: "bad", status: "failed" }),
        out({
          id: "early",
          createdAt: "2026-11-29T11:00:00Z",
          status: "sending",
        }),
      ]).map((o) => o.id),
    ).toEqual(["early", "late"]);
  });

  it("classifies send errors", () => {
    expect(
      classifySendError({
        status: 400,
        message: "a message with ID x already exists",
      }),
    ).toBe("duplicate");
    expect(classifySendError({ status: null, message: "Network Error" })).toBe(
      "retry",
    );
    expect(classifySendError({ status: 0 })).toBe("retry");
    expect(classifySendError({})).toBe("retry");
    expect(classifySendError({ status: 503 })).toBe("retry");
    expect(classifySendError({ status: 429 })).toBe("retry");
    expect(
      classifySendError({ status: 403, message: "channel is frozen" }),
    ).toBe("refused");
    expect(classifySendError({ status: 404 })).toBe("refused");
    expect(classifySendError({ status: 302 })).toBe("retry");
  });

  it("says why a message was refused", () => {
    expect(refusedCopy("channel is frozen")).toBe(
      "Not sent. This conversation has ended.",
    );
    expect(refusedCopy(null)).toBe("Not sent. Tap to retry.");
  });

  it("needs text, a photo or a link within the limit", () => {
    expect(isSendable({ text: "  ", link: null, imageUri: null })).toBe(false);
    expect(isSendable({ text: "hi", link: null, imageUri: null })).toBe(true);
    expect(isSendable({ text: "", link: null, imageUri: "file://x" })).toBe(
      true,
    );
    expect(
      isSendable({
        text: "",
        link: { kind: "form", id: "f", title: "F" },
        imageUri: null,
      }),
    ).toBe(true);
    expect(
      isSendable({ text: "x".repeat(2001), link: null, imageUri: null }),
    ).toBe(false);
  });

  it("frozen threads are read-only; missing ones unavailable", () => {
    expect(composerAccess(thread())).toEqual({ canSend: true, notice: null });
    expect(composerAccess(thread({ state: "frozen" })).canSend).toBe(false);
    expect(composerAccess(thread({ state: "frozen" })).notice).toMatch(
      /read only/,
    );
    expect(composerAccess(null)).toEqual({
      canSend: false,
      notice: "This conversation isn't available.",
    });
  });
});

describe("threads", () => {
  it("reconciles with the server list and reports removed channels", () => {
    const cached = [
      thread({
        unread: 2,
        lastMessage: msg("a", "2026-11-29T10:00:00Z"),
        otherLastReadAt: "x",
      }),
      thread({ channelId: "coach-gone", relationshipId: "gone" }),
    ];
    const { threads, removed } = reconcileThreads(cached, [
      {
        relationshipId: "1",
        channelId: "coach-1",
        otherParty: { id: "client", name: "Priya S", avatarUrl: null },
        state: "frozen",
      },
      {
        relationshipId: "2",
        channelId: "coach-2",
        otherParty: { id: "c2", name: null, avatarUrl: null },
        state: "active",
      },
    ]);
    expect(removed).toEqual(["coach-gone"]);
    expect(threads[0]).toMatchObject({
      state: "frozen",
      unread: 2,
      otherLastReadAt: "x",
    });
    expect(threads[0]!.otherParty.name).toBe("Priya S");
    expect(threads[1]).toMatchObject({
      lastMessage: null,
      unread: 0,
      otherLastReadAt: null,
    });
  });

  it("applies Stream summaries to known threads only", () => {
    const last = msg("z", "2026-11-29T12:00:00Z");
    const [a, b] = applySummaries(
      [thread({ otherLastReadAt: "keep" }), thread({ channelId: "coach-2" })],
      [
        {
          channelId: "coach-1",
          lastMessage: last,
          unread: 3,
          otherLastReadAt: null,
        },
        {
          channelId: "unknown",
          lastMessage: null,
          unread: 9,
          otherLastReadAt: null,
        },
      ],
    );
    expect(a).toMatchObject({
      lastMessage: last,
      unread: 3,
      otherLastReadAt: "keep",
    });
    expect(b!.unread).toBe(0);
    const [kept] = applySummaries(
      [thread({ lastMessage: last })],
      [
        {
          channelId: "coach-1",
          lastMessage: null,
          unread: 0,
          otherLastReadAt: "r",
        },
      ],
    );
    expect(kept).toMatchObject({ lastMessage: last, otherLastReadAt: "r" });
  });

  it("counts incoming messages unless open, own or repeated", () => {
    const t = thread({ lastMessage: msg("a", "2026-11-29T10:00:00Z") });
    const incoming = msg("b", "2026-11-29T11:00:00Z", "client");
    expect(applyIncoming(t, incoming, "coach", false)).toMatchObject({
      unread: 1,
      lastMessage: incoming,
    });
    expect(applyIncoming(t, incoming, "coach", true).unread).toBe(0);
    expect(
      applyIncoming(
        t,
        msg("c", "2026-11-29T11:00:00Z", "coach"),
        "coach",
        false,
      ).unread,
    ).toBe(0);
    expect(
      applyIncoming(
        t,
        msg("s", "2026-11-29T11:00:00Z", "client", { system: true }),
        "coach",
        false,
      ).unread,
    ).toBe(0);
    const older = msg("old", "2026-11-29T09:00:00Z", "client");
    expect(applyIncoming(t, older, "coach", false).lastMessage!.id).toBe("a");
    const same = thread({ lastMessage: incoming, unread: 1 });
    expect(applyIncoming(same, incoming, "coach", false).unread).toBe(1);
    expect(applyIncoming(thread(), incoming, "coach", false).lastMessage).toBe(
      incoming,
    );
  });

  it("previews text, links, photos and own messages", () => {
    expect(previewOf(null, "me")).toBe("No messages yet");
    expect(previewOf(msg("a", "x", "me", { text: " Hi " }), "me")).toBe(
      "You: Hi",
    );
    expect(
      previewOf(
        msg("a", "x", "them", {
          text: "",
          attachments: [
            {
              type: "link",
              link: { kind: "meal_plan", id: "p", title: "Lean bulk" },
            },
          ],
        }),
        "me",
      ),
    ).toBe("Meal plan · Lean bulk");
    expect(
      previewOf(
        msg("a", "x", "them", {
          text: "",
          attachments: [{ type: "image", url: "u" }],
        }),
        "me",
      ),
    ).toBe("Photo");
    expect(previewOf(msg("a", "x", "them", { text: "" }), "me")).toBe(
      "Message",
    );
  });

  it("formats list and clock times", () => {
    const now = new Date(2026, 10, 29, 15, 0);
    expect(listTime(null, now)).toBe("");
    expect(listTime("bad", now)).toBe("");
    expect(listTime(new Date(2026, 10, 29, 9, 5).toISOString(), now)).toBe(
      "09:05",
    );
    expect(listTime(new Date(2026, 10, 28, 9, 5).toISOString(), now)).toBe(
      "Yest.",
    );
    expect(listTime(new Date(2026, 10, 24, 9, 5).toISOString(), now)).toBe(
      "Tue",
    );
    expect(listTime(new Date(2026, 9, 28, 9, 5).toISOString(), now)).toBe(
      "28 Oct",
    );
    expect(clockTime(new Date(2026, 10, 29, 7, 3).toISOString())).toBe("07:03");
    expect(clockTime("bad")).toBe("");
  });
});

describe("inboxRows", () => {
  const now = new Date(2026, 10, 29, 15, 0);
  const threads = [
    thread({
      channelId: "c-a",
      otherParty: { id: "a", name: "Sam Patel", avatarUrl: null },
      lastMessage: msg("1", "2026-11-28T10:00:00.000Z", "a"),
    }),
    thread({
      channelId: "c-b",
      otherParty: { id: "b", name: "Priya Shah", avatarUrl: null },
      lastMessage: msg("2", "2026-11-29T10:00:00.000Z", "b", {
        text: "Can we swap Thursday?",
      }),
      unread: 2,
    }),
    thread({
      channelId: "c-c",
      otherParty: { id: "c", name: null, avatarUrl: null },
      state: "frozen",
    }),
  ];

  it("sorts newest first and marks unread, frozen and waiting", () => {
    const rows = inboxRows(
      threads,
      [
        out({
          channelId: "c-a",
          createdAt: "2026-11-29T14:00:00.000Z",
          text: "On it",
        }),
      ],
      "coach",
      { filter: "all", query: "", now, fallbackName: "Your client" },
    );
    expect(rows.map((r) => r.channelId)).toEqual(["c-a", "c-b", "c-c"]);
    expect(rows[0]).toMatchObject({
      preview: "You: On it",
      waiting: true,
      initials: "SP",
    });
    expect(rows[1]).toMatchObject({
      unread: 2,
      preview: "Can we swap Thursday?",
    });
    expect(rows[2]).toMatchObject({
      name: "Your client",
      frozen: true,
      time: "",
    });
  });

  it("keeps the newer server message over an older unsent one", () => {
    const rows = inboxRows(
      threads,
      [out({ channelId: "c-b", createdAt: "2026-11-01T00:00:00.000Z" })],
      "coach",
      { filter: "all", query: "", now, fallbackName: "x" },
    );
    expect(rows.find((r) => r.channelId === "c-b")!.preview).toBe(
      "Can we swap Thursday?",
    );
  });

  it("filters unread and searches names and previews", () => {
    const opts = { now, fallbackName: "x" };
    expect(
      inboxRows(threads, [], "coach", {
        ...opts,
        filter: "unread",
        query: "",
      }).map((r) => r.channelId),
    ).toEqual(["c-b"]);
    expect(
      inboxRows(threads, [], "coach", {
        ...opts,
        filter: "all",
        query: "sam",
      }).map((r) => r.channelId),
    ).toEqual(["c-a"]);
    expect(
      inboxRows(threads, [], "coach", {
        ...opts,
        filter: "all",
        query: "thursday",
      }).map((r) => r.channelId),
    ).toEqual(["c-b"]);
    expect(unreadThreadCount(threads)).toBe(1);
  });
});

describe("sharedItems", () => {
  it("lists attachments newest first", () => {
    const items = sharedItems([
      msg("a", "2026-11-28T10:00:00Z", "c", {
        attachments: [{ type: "image", url: "u" }],
      }),
      msg("b", "2026-11-29T10:00:00Z", "c", {
        attachments: [
          { type: "link", link: { kind: "form", id: "f", title: "F" } },
        ],
      }),
      msg("c", "2026-11-29T11:00:00Z"),
    ]);
    expect(items.map((i) => i.messageId)).toEqual(["b", "a"]);
  });
});

describe("coach iPhone inbox and thread (PER-192)", () => {
  it("the coach inbox puts Photo in front of a photo's caption; elsewhere the caption shows alone", () => {
    const captioned = msg("a", "x", "them", {
      text: "new PB board",
      attachments: [{ type: "image", url: "u" }],
    });
    expect(previewOf(captioned, "me", { photoCaption: true })).toBe(
      "Photo · new PB board",
    );
    expect(previewOf(captioned, "me")).toBe("new PB board");
    expect(
      previewOf({ ...captioned, userId: "me" }, "me", { photoCaption: true }),
    ).toBe("You: Photo · new PB board");
    // A link with a caption keeps the caption alone.
    expect(
      previewOf(
        msg("b", "x", "them", {
          text: "Try this",
          attachments: [
            { type: "link", link: { kind: "workout", id: "w", title: "W" } },
          ],
        }),
        "me",
        { photoCaption: true },
      ),
    ).toBe("Try this");
    const rows = inboxRows([thread({ lastMessage: captioned })], [], "me", {
      filter: "all",
      query: "",
      now: new Date(),
      fallbackName: "x",
    });
    expect(rows[0]!.preview).toBe("Photo · new PB board");
  });

  it("a quick reply fills an empty box, or goes in front of typed text", () => {
    expect(quickTextReplies()).toEqual(["Moved it for you", "See you then"]);
    expect(withQuickReply("", "See you then")).toBe("See you then");
    expect(withQuickReply("   ", "See you then")).toBe("See you then");
    expect(withQuickReply(" Friday 12:30 works. ", "Moved it for you")).toBe(
      "Moved it for you Friday 12:30 works.",
    );
  });

  it("gives each person a steady tint from the canvas palette", () => {
    expect(avatarToneIndex("client-1")).toBe(avatarToneIndex("client-1"));
    for (const id of ["a", "b", "client-1", "", "x".repeat(50)]) {
      expect([...Array(AVATAR_TONE_COUNT).keys()]).toContain(
        avatarToneIndex(id),
      );
    }
    // Different ids spread across the palette.
    const used = new Set(
      ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => avatarToneIndex(id)),
    );
    expect(used.size).toBeGreaterThan(2);
  });

  it("New message lists active clients by name, not ended coaching", () => {
    const targets = newMessageTargets(
      [
        thread({
          channelId: "c-s",
          otherParty: { id: "s", name: "Sam Patel", avatarUrl: null },
        }),
        thread({
          channelId: "c-a",
          state: "frozen",
          otherParty: { id: "a", name: "Alex Moore", avatarUrl: null },
        }),
        thread({
          channelId: "c-n",
          otherParty: { id: "n", name: null, avatarUrl: null },
        }),
        thread({ channelId: "c-p" }),
      ],
      "Your client",
    );
    expect(targets).toEqual([
      {
        channelId: "c-p",
        otherPartyId: "client",
        name: "Priya Shah",
        initials: "PS",
      },
      {
        channelId: "c-s",
        otherPartyId: "s",
        name: "Sam Patel",
        initials: "SP",
      },
      {
        channelId: "c-n",
        otherPartyId: "n",
        name: "Your client",
        initials: "YC",
      },
    ]);
  });
});

describe("messagePrompt / clientWeekLabel (blank names)", () => {
  const party = (name: string | null) => ({ id: "u1", name, avatarUrl: null });

  it("uses the other person's first name", () => {
    expect(messagePrompt(party("Ellie Hart"), "athlete")).toBe("Message Ellie");
    expect(messagePrompt(party("Priya Shah"), "coach")).toBe("Message Priya");
    expect(clientWeekLabel(party("Priya Shah"))).toBe("Priya’s week");
  });

  it("a blank name reads 'Message your coach' / 'your client', never 'Message Your'", () => {
    for (const p of [party(""), party("   "), party(null), null, undefined]) {
      expect(messagePrompt(p as never, "athlete")).toBe("Message your coach");
      expect(messagePrompt(p as never, "coach")).toBe("Message your client");
      expect(clientWeekLabel(p as never)).toBe("Client’s week");
    }
  });
});

describe("unreadFromCoaches (PER-242)", () => {
  const thread = (id: string, unread: number) =>
    ({ otherParty: { id }, unread }) as ChatThread;
  const coach = (trainerId: string, messages?: boolean) =>
    ({
      trainerId,
      ...(messages === undefined ? {} : { features: { messages } }),
    }) as MyCoach;

  it("adds up the messages from coaches who have Messages on", () => {
    expect(
      unreadFromCoaches(
        [thread("a", 2), thread("b", 1), thread("off", 4), thread("gone", 8)],
        [coach("a", true), coach("b", true), coach("off", false)],
      ),
    ).toBe(3);
    expect(unreadFromCoaches([], [coach("a", true)])).toBe(0);
    expect(unreadFromCoaches([thread("a", 2)], [])).toBe(0);
  });
});
