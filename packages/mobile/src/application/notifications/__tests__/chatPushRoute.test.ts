import { chatRouteFromPush, chatThreadRoute } from "../chatPushRoute";

describe("chatRouteFromPush", () => {
  it("routes Stream pushes to the thread", () => {
    expect(
      chatRouteFromPush({ sender: "stream.chat", channel_id: "coach-rel-1" }),
    ).toBe("/(app)/chat/coach-rel-1");
    expect(
      chatRouteFromPush({
        stream: JSON.stringify({
          sender: "stream.chat",
          cid: "coaching:coach-2",
        }),
      }),
    ).toBe("/(app)/chat/coach-2");
    expect(
      chatRouteFromPush({
        stream: { sender: "stream.chat", channel_id: "c3" },
      }),
    ).toBe("/(app)/chat/c3");
  });

  it("routes a coach's message event to the client's thread", () => {
    expect(
      chatRouteFromPush({ kind: "message_received", clientId: "c-1" }),
    ).toBe("/(app)/chat/client-c-1");
  });

  it("leaves every other push alone", () => {
    expect(chatRouteFromPush(null)).toBeNull();
    expect(chatRouteFromPush([])).toBeNull();
    expect(chatRouteFromPush({ deepLink: "/x" })).toBeNull();
    expect(chatRouteFromPush({ stream: "{not json" })).toBeNull();
    expect(chatRouteFromPush({ stream: { sender: "other" } })).toBeNull();
    expect(chatRouteFromPush({ sender: "stream.chat" })).toBeNull();
    expect(chatRouteFromPush({ kind: "message_received" })).toBeNull();
    expect(chatRouteFromPush({ kind: "record_hit", clientId: "c" })).toBeNull();
  });

  it("encodes the id", () => {
    expect(chatThreadRoute("a/b")).toBe("/(app)/chat/a%2Fb");
  });
});
