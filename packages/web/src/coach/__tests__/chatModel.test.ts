import { describe, expect, it } from "vitest";
import {
  clockTime,
  firstName,
  fromStreamMessage,
  isReadByOther,
  linkLabel,
  listTime,
  mergeMessages,
  previewOf,
  sendErrorCopy,
  sendErrorKind,
  sharedItems,
  toStreamAttachments,
  type ChatMessage,
} from "../chat/chatModel";

const m = (
  id: string,
  at: string,
  over: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  userId: "client",
  text: id,
  createdAt: at,
  attachments: [],
  ...over,
});

describe("chatModel (PER-136)", () => {
  it("maps Stream messages, attachments and system lines", () => {
    expect(
      fromStreamMessage({
        id: "a",
        user: { id: "u" },
        created_at: new Date("2026-11-29T10:00:00Z"),
        text: "hi",
        attachments: [
          { type: "image", image_url: "https://i" },
          { type: "image", thumb_url: "https://t" },
          { type: "image" },
          {
            type: "persistence_link",
            link_kind: "form",
            item_id: "f",
            title: "F",
          },
          {
            type: "persistence_link",
            link_kind: "x",
            item_id: "f",
            title: "F",
          },
          { type: "persistence_link", link_kind: "form", title: "F" },
          { type: "file" },
          1,
        ],
      }),
    ).toEqual({
      id: "a",
      userId: "u",
      text: "hi",
      createdAt: "2026-11-29T10:00:00.000Z",
      attachments: [
        { type: "image", url: "https://i" },
        { type: "image", url: "https://t" },
        { type: "link", link: { kind: "form", id: "f", title: "F" } },
      ],
    });
    expect(
      fromStreamMessage({
        id: "s",
        type: "system",
        user_id: "u",
        created_at: "2026-11-29T10:00:00Z",
      })?.system,
    ).toBe(true);
    const base = {
      id: "x",
      user: { id: "u" },
      created_at: "2026-11-29T10:00:00Z",
    };
    expect(fromStreamMessage({ ...base, type: "deleted" })).toBeNull();
    expect(fromStreamMessage({ ...base, deleted_at: "x" })).toBeNull();
    expect(fromStreamMessage({ ...base, parent_id: "p" })).toBeNull();
    expect(
      fromStreamMessage({ ...base, parent_id: "p", show_in_channel: true }),
    ).not.toBeNull();
    expect(fromStreamMessage({ ...base, created_at: "bad" })).toBeNull();
    expect(
      fromStreamMessage({ ...base, created_at: new Date("bad") }),
    ).toBeNull();
    expect(
      fromStreamMessage({ ...base, attachments: "no" })?.attachments,
    ).toEqual([]);
    expect(fromStreamMessage(null)).toBeNull();
  });

  it("builds Stream attachments", () => {
    expect(toStreamAttachments(null, null)).toEqual([]);
    expect(
      toStreamAttachments(
        { kind: "workout", id: "w", title: "W" },
        "https://i",
      ),
    ).toEqual([
      { type: "image", image_url: "https://i" },
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w",
        title: "W",
      },
    ]);
  });

  it("merges by id and keeps the last 100", () => {
    const many = Array.from({ length: 105 }, (_, i) =>
      m(`m${i}`, new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString()),
    );
    expect(mergeMessages([], many)).toHaveLength(100);
    expect(
      mergeMessages(
        [m("a", "2026-11-29T10:00:00Z")],
        [m("a", "2026-11-29T10:00:00Z", { text: "new" })],
      )[0]!.text,
    ).toBe("new");
  });

  it("read state, previews and times", () => {
    const msg = m("a", "2026-11-29T10:00:00.000Z");
    expect(isReadByOther(msg, null)).toBe(false);
    expect(isReadByOther(msg, "2026-11-29T10:00:00.000Z")).toBe(true);
    expect(previewOf(null, "me")).toBe("No messages yet");
    expect(previewOf(m("a", "x", { userId: "me" }), "me")).toBe("You: a");
    expect(
      previewOf(
        m("a", "x", {
          text: "",
          attachments: [
            {
              type: "link",
              link: { kind: "meal_plan", id: "p", title: "Bulk" },
            },
          ],
        }),
        "me",
      ),
    ).toBe("Meal plan · Bulk");
    expect(
      previewOf(
        m("a", "x", { text: "", attachments: [{ type: "image", url: "u" }] }),
        "me",
      ),
    ).toBe("Photo");
    expect(previewOf(m("a", "x", { text: "" }), "me")).toBe("Message");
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
    expect(linkLabel("workout")).toBe("Workout");
    expect(firstName("Sam Patel")).toBe("Sam");
  });

  it("classifies send errors", () => {
    expect(
      sendErrorKind({
        status: 400,
        message: "message with ID x already exists",
      }),
    ).toBe("duplicate");
    expect(sendErrorKind({ status: null })).toBe("retry");
    expect(sendErrorKind({})).toBe("retry");
    expect(sendErrorKind({ status: 502 })).toBe("retry");
    expect(sendErrorKind({ status: 429 })).toBe("retry");
    expect(sendErrorKind({ status: 403 })).toBe("refused");
    expect(sendErrorKind({ status: 302 })).toBe("retry");
    expect(sendErrorCopy({ message: "channel is frozen" })).toBe(
      "Not sent. This conversation has ended.",
    );
    expect(sendErrorCopy({})).toBe("Not sent.");
  });

  it("lists shared items newest first", () => {
    expect(
      sharedItems([
        m("a", "2026-11-28T10:00:00Z", {
          attachments: [{ type: "image", url: "u" }],
        }),
        m("b", "2026-11-29T10:00:00Z", {
          attachments: [
            { type: "link", link: { kind: "form", id: "f", title: "F" } },
          ],
        }),
      ]).map((i) => i.key),
    ).toEqual(["b-0", "a-0"]);
  });
});
