import { describe, expect, it, vi } from "vitest";
import {
  ANDROID_CHANNEL_ID,
  MESSAGE_PREVIEW_MAX,
  PUSH_BODY,
  PUSH_TITLE,
  ensureMessagePushTemplates,
  messageNewTemplate,
  messagePreview,
  pushConfigsForStage,
} from "../chatPushTemplates";
import { StreamChatClient } from "../streamClient";
import { pushText } from "../../coaching/events/kinds";
import { FakeStream, TEST_STREAM_KEY, TEST_STREAM_SECRET } from "./fakeStream";

// The off state: production while `release.json` has German switched off.
vi.mock("../../../../../../packages/i18n/src/release.json", () => ({
  default: { germanInProduction: false, germanFoodsInProduction: false },
}));

const clientFor = (stream: FakeStream) =>
  new StreamChatClient(
    { apiKey: TEST_STREAM_KEY, apiSecret: TEST_STREAM_SECRET },
    stream.fetch,
  );

describe("message.new push templates", () => {
  it("APNs: the sender's name and the text, with Stream's keys to open the thread", () => {
    const t = JSON.parse(messageNewTemplate("apn"));
    expect(t.aps.alert).toEqual({ title: PUSH_TITLE, body: PUSH_BODY });
    expect(t.stream).toMatchObject({
      sender: "stream.chat",
      channel_id: "{{ channel.id }}",
      cid: "{{ channel.cid }}",
    });
  });

  it("Firebase: a notification block (not data-only) on the app's channel", () => {
    const t = JSON.parse(messageNewTemplate("firebase"));
    expect(t.notification).toEqual({ title: PUSH_TITLE, body: PUSH_BODY });
    expect(t.android.notification.channel_id).toBe(ANDROID_CHANNEL_ID);
    expect(t.android.priority).toBe("high");
    expect(t.data).toMatchObject({
      sender: "stream.chat",
      channel_id: "{{ channel.id }}",
    });
  });

  it("the body truncates the text, else says a photo was sent", () => {
    expect(PUSH_BODY).toContain(
      `{{ truncate message.text ${MESSAGE_PREVIEW_MAX} }}`,
    );
    expect(PUSH_BODY).toContain("Sent a photo");
    expect(PUSH_TITLE).toContain("{{ sender.name }}");
  });

  it("covers only the configurations this stage's Stream app has", () => {
    expect(pushConfigsForStage("production")).toEqual([
      { type: "apn", name: "ios-production" },
      { type: "firebase", name: "android-production" },
    ]);
    expect(pushConfigsForStage("staging").map((c) => c.name)).toEqual([
      "ios-staging",
      "ios-development",
      "android-staging",
      "android-development",
    ]);
  });

  it("sets them with an idempotent upsert, push enabled", async () => {
    const stream = new FakeStream();
    const result = await ensureMessagePushTemplates(
      clientFor(stream),
      "production",
    );
    expect(result).toEqual({
      status: "set",
      set: [
        "ios-production",
        "android-production",
        "apn (default)",
        "firebase (default)",
      ],
      failed: [],
      defaultsFailed: [],
    });
    const call = stream.calls.find((c) => c.path === "/push_templates");
    expect(call?.body).toEqual({
      event_type: "message.new",
      push_provider_type: "apn",
      push_provider_name: "ios-production",
      template: messageNewTemplate("apn"),
      enable_push: true,
    });
    await ensureMessagePushTemplates(clientFor(stream), "production");
    expect(stream.pushTemplates.size).toBe(4);
    // Phones registered with no configuration name get it too.
    expect(stream.pushTemplates.get("firebase/undefined/message.new")).toBe(
      messageNewTemplate("firebase"),
    );
  });

  it("an app with no default configuration lists it as failed and keeps the named ones", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stream = new FakeStream();
    const client = clientFor(stream);
    const real = client.upsertPushTemplate.bind(client);
    vi.spyOn(client, "upsertPushTemplate").mockImplementation(async (input) => {
      if (input.providerName === undefined && input.providerType === "apn") {
        throw new Error("no default apn configuration");
      }
      return real(input);
    });
    const result = await ensureMessagePushTemplates(client, "production");
    expect(result).toEqual({
      status: "set",
      set: ["ios-production", "android-production", "firebase (default)"],
      failed: [],
      defaultsFailed: ["apn"],
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("default apn configuration not set"),
    );
    warn.mockRestore();
  });

  it("an app that doesn't report its push version is still tried", async () => {
    const stream = new FakeStream();
    stream.pushVersion = undefined as unknown as string;
    const result = await ensureMessagePushTemplates(
      clientFor(stream),
      "production",
    );
    expect(result.status).toBe("set");
  });
});

/** Stream's template with a message in it: only `if`, `else` and values. */
function render(template: string, data: Record<string, unknown>): string {
  const read = (path: string): unknown =>
    path
      .split(".")
      .map((k) => k.replace(/[[\]]/g, ""))
      .reduce<unknown>(
        (at, k) => (at as Record<string, unknown> | undefined)?.[k],
        data,
      );
  const value = (path: string) => {
    const v = read(path);
    return typeof v === "string" ? v : "";
  };
  const parts = template.split(/(\{\{.*?\}\})/);
  const showing: boolean[] = [];
  let out = "";
  for (const part of parts) {
    const tag = /^\{\{\s*(.*?)\s*\}\}$/.exec(part)?.[1];
    if (tag?.startsWith("#if ")) showing.push(Boolean(read(tag.slice(4))));
    else if (tag === "else") showing.push(!showing.pop());
    else if (tag === "/if") showing.pop();
    else if (showing.every(Boolean))
      out += tag ? value(tag.replace(/^truncate (\S+) \d+$/, "$1")) : part;
  }
  return out;
}

describe("a message about a workout (PER-262)", () => {
  const workout = {
    type: "persistence_link",
    link_kind: "workout",
    item_id: "w1",
    title: "Upper B",
    exercise_name: "Cable curl",
    general_push: true,
  };
  const body = (message: Record<string, unknown>) =>
    render(PUSH_BODY, { message });

  it("the client's push names no workout, exercise or comment", () => {
    expect(
      body({ text: "Elbow hurt on Cable curl", attachments: [workout] }),
    ).toBe("Sent you a message");
    // Everything else reads as it did.
    expect(body({ text: "See you at 6", attachments: [] })).toBe(
      "See you at 6",
    );
    expect(
      body({ text: "Try this", attachments: [{ link_kind: "workout" }] }),
    ).toBe("Try this");
    expect(body({ text: "", attachments: [{ image_url: "u" }] })).toBe(
      "Sent a photo",
    );
    expect(body({ text: "", attachments: [] })).toBe("Sent you a message");
  });

  it("nor does the coach's, with or without a photo beside it", () => {
    const text = "Elbow hurt on Cable curl";
    expect(messagePreview({ text, attachments: [workout] })).toBeNull();
    expect(
      messagePreview({ text, attachments: [{ type: "image" }, workout] }),
    ).toBeNull();
    expect(
      messagePreview({
        text,
        attachments: [{ ...workout, link_kind: "form" }],
      }),
    ).toBe(text);
  });
});

describe("StreamChatClient.upsertPushTemplate", () => {
  it("without a name sets the type's unnamed configuration", async () => {
    const stream = new FakeStream();
    await clientFor(stream).upsertPushTemplate({
      eventType: "message.new",
      providerType: "firebase",
      template: "{}",
    });
    expect(stream.calls.at(-1)?.body).not.toHaveProperty("push_provider_name");
  });
});

describe("messagePreview (the coach's push)", () => {
  it("is the text, whitespace collapsed", () => {
    expect(messagePreview({ text: "  Can we\n move   it? " })).toBe(
      "Can we move it?",
    );
  });

  it("cuts long text at the limit with an ellipsis, never mid-emoji", () => {
    const long = "😀".repeat(MESSAGE_PREVIEW_MAX + 10);
    const out = messagePreview({ text: long })!;
    expect(Array.from(out)).toHaveLength(MESSAGE_PREVIEW_MAX);
    expect(out.endsWith("😀…")).toBe(true);
    const exact = "a".repeat(MESSAGE_PREVIEW_MAX);
    expect(messagePreview({ text: exact })).toBe(exact);
  });

  it("says a photo was sent when there's only a photo", () => {
    expect(
      messagePreview({ text: "", attachments: [{ type: "image" }, null] }),
    ).toBe("Sent a photo");
  });

  it("is null with nothing to show", () => {
    expect(messagePreview(undefined)).toBeNull();
    expect(messagePreview({ text: 3 })).toBeNull();
    expect(
      messagePreview({ attachments: [{ type: "workout_link" }] }),
    ).toBeNull();
    expect(messagePreview({ attachments: "nope" })).toBeNull();
  });

  it("goes into the coach's push as name + preview; none keeps the generic line", () => {
    expect(pushText("message_received", "Lena", {}, "See you at 6")).toEqual({
      title: "Lena",
      body: "See you at 6",
    });
    expect(pushText("message_received", "Lena", {}, null)).toEqual({
      title: "Lena sent you a message",
      body: "Tap to reply.",
    });
  });
});
