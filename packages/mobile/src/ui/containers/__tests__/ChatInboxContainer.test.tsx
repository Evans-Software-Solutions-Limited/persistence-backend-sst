import { act, fireEvent } from "@testing-library/react-native";
import { useNotificationPermissionSignal } from "@/state/notification-permission";
import { AppState, type AppStateStatus } from "react-native";
import { fail, ok } from "@/shared/errors";
import { OFFLINE } from "@/adapters/chat/__tests__/fake-chat.adapter";
import {
  ChatInboxContainer,
  inboxNotice,
} from "@/ui/containers/ChatInboxContainer";
import {
  resetRegisteredChatDevice,
  useChatStatus,
} from "@/ui/hooks/useChatSession";
import { memoryChatReleaseStore } from "@/state/chat-push-release";
import { channel, chatHarness, ME, message } from "./chatTestKit";

/** The phone's "release pending" record (PER-153), fresh per test. */
let releaseStore = memoryChatReleaseStore();

/** Server-side device calls of one kind, as `[userId?, token]` pairs. */
const deviceCalls = (
  h: ReturnType<typeof chatHarness>,
  op: "register" | "remove" | "release",
) =>
  h.api.chatDeviceCalls
    .filter((c) => c.op === op)
    .map((c) => (op === "release" ? c.token : `${c.userId}:${c.token}`));

const mockPush = jest.fn();
const mockRouter = {
  push: mockPush,
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = jest.requireActual("react") as typeof import("react");
    React.useEffect(() => cb(), [cb]);
  },
}));

let appStateListener: ((s: AppStateStatus) => void) | null = null;
beforeEach(() => {
  mockPush.mockReset();
  releaseStore = memoryChatReleaseStore();
  resetRegisteredChatDevice(releaseStore);
  useChatStatus.setState({ status: "idle", openChannelId: null });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_t, l) => {
    appStateListener = l as (s: AppStateStatus) => void;
    return { remove: jest.fn() } as never;
  });
});

const TWO = [
  channel(),
  channel({
    relationshipId: "rel-2",
    channelId: "coach-rel-2",
    otherParty: { id: "client-2", name: "Sam Patel", avatarUrl: null },
  }),
];

describe("ChatInboxContainer (C6c)", () => {
  it("PER-242: a page with a back button, or Today when nothing is under it", async () => {
    const v = chatHarness({ channels: TWO }).render(<ChatInboxContainer />);
    await act(async () => {});
    fireEvent.press(v.getByLabelText("Back"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValueOnce(false);
    fireEvent.press(v.getByLabelText("Back"));
    expect(mockRouter.replace).toHaveBeenCalledWith("/(app)/(tabs)");
  });

  it("connects, lists threads newest first with unread, and opens one", async () => {
    const h = chatHarness({ channels: TWO });
    h.chat.summaries = [
      {
        channelId: "coach-rel-1",
        lastMessage: message("a", "client-1", 5, { text: "Can we swap?" }),
        unread: 2,
        otherLastReadAt: null,
      },
      {
        channelId: "coach-rel-2",
        lastMessage: message("b", ME, 1, {
          channelId: "coach-rel-2",
          text: "How's the calf?",
        }),
        unread: 0,
        otherLastReadAt: null,
      },
    ];
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(h.chat.connectCalls).toEqual([{ apiKey: "stream-key", userId: ME }]);
    expect(useChatStatus.getState().status).toBe("ready");
    expect(v.getByText("Can we swap?")).toBeTruthy();
    expect(v.getByText("You: How's the calf?")).toBeTruthy();
    expect(v.getByTestId("chat-inbox-unread")).toBeTruthy();
    expect(v.getByLabelText("Unread, 1")).toBeTruthy();

    fireEvent.press(v.getByTestId("chat-inbox-unread"));
    expect(v.queryByText("You: How's the calf?")).toBeNull();
    fireEvent.press(v.getByTestId("chat-inbox-all"));
    fireEvent.changeText(v.getByTestId("chat-inbox-search"), "sam");
    expect(v.queryByText("Can we swap?")).toBeNull();
    fireEvent.changeText(v.getByTestId("chat-inbox-search"), "zzz");
    expect(v.getByText("No messages match your search.")).toBeTruthy();
    fireEvent.changeText(v.getByTestId("chat-inbox-search"), "");

    fireEvent.press(v.getByTestId("chat-inbox-row-coach-rel-1"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/chat/coach-rel-1");
  });

  it("New message (+) lists active clients by name and opens the chosen thread (PER-192)", async () => {
    const h = chatHarness({
      channels: [
        ...TWO,
        channel({
          relationshipId: "rel-3",
          channelId: "coach-rel-3",
          state: "frozen",
          otherParty: { id: "client-3", name: "Alex Moore", avatarUrl: null },
        }),
      ],
    });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(v.queryByText("New message")).toBeNull();
    fireEvent.press(v.getByLabelText("New message"));
    expect(v.getByText("New message")).toBeTruthy();
    // Alphabetical, and the ended coaching (Alex) isn't offered.
    expect(
      v
        .getAllByLabelText(/^Message /)
        .map((n) => n.props.accessibilityLabel as string),
    ).toEqual(["Message Priya Shah", "Message Sam Patel"]);
    fireEvent.press(v.getByTestId("chat-new-message-close"));
    expect(v.queryByTestId("chat-new-message")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(v.getByTestId("chat-inbox-new"));
    fireEvent.press(v.getByTestId("chat-new-message-coach-rel-2"));
    expect(mockPush).toHaveBeenCalledWith("/(app)/chat/coach-rel-2");
    expect(v.queryByTestId("chat-new-message")).toBeNull();
  });

  it("New message with no clients says so", async () => {
    const h = chatHarness({ channels: [] });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    fireEvent.press(v.getByTestId("chat-inbox-new"));
    expect(v.getByTestId("chat-new-message-empty")).toBeTruthy();
  });

  it("offline: shows the cached threads and says so", async () => {
    const h = chatHarness({ online: false });
    h.storage.cacheChatThreads(ME, [
      {
        ...channel(),
        lastMessage: message("a", "client-1", 1),
        unread: 0,
        otherLastReadAt: null,
      },
    ]);
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(v.getByTestId("chat-inbox-row-coach-rel-1")).toBeTruthy();
    expect(v.getByTestId("chat-inbox-notice")).toBeTruthy();
    expect(useChatStatus.getState().status).toBe("offline");
    // Back online: it connects again.
    await act(async () => h.netInfo.setConnected(true));
    expect(useChatStatus.getState().status).toBe("ready");
  });

  it("frozen threads say coaching ended; empty and unread states", async () => {
    const h = chatHarness({ channels: [channel({ state: "frozen" })] });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(v.getByText(/Coaching ended/)).toBeTruthy();
    fireEvent.press(v.getByTestId("chat-inbox-unread"));
    expect(v.getByText("You're all caught up.")).toBeTruthy();

    const empty = chatHarness({ channels: [] });
    const e = empty.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(e.getByTestId("chat-inbox-empty")).toBeTruthy();
  });

  it("not configured: still lists threads, with a notice", async () => {
    const h = chatHarness();
    h.api.chatTokenResults.push(
      fail({ kind: "api", code: "server", status: 503, message: "x" }),
    );
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(useChatStatus.getState().status).toBe("not_configured");
    expect(v.getByText("Messages aren't available yet.")).toBeTruthy();
    expect(v.getByTestId("chat-inbox-row-coach-rel-1")).toBeTruthy();
  });

  it("disconnects in the background and reconnects in the foreground", async () => {
    const h = chatHarness();
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => appStateListener?.("background"));
    expect(h.chat.disconnects).toBeGreaterThan(0);
    expect(useChatStatus.getState().status).toBe("idle");
    await act(async () => appStateListener?.("active"));
    expect(h.chat.connectCalls).toHaveLength(2);
  });

  it("applies live messages and flushes the outbox when Stream reconnects", async () => {
    const h = chatHarness();
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () =>
      h.chat.emit({
        type: "message",
        channelId: "coach-rel-1",
        message: message("live", "client-1", 30, { text: "Just now" }),
      }),
    );
    expect(v.getByText("Just now")).toBeTruthy();
    h.storage.saveChatOutboxItem(ME, {
      id: "queued",
      channelId: "coach-rel-1",
      userId: ME,
      text: "later",
      link: null,
      localImageUri: null,
      uploadedImageUrl: null,
      createdAt: new Date(Date.UTC(2026, 10, 29, 9, 40)).toISOString(),
      status: "pending",
      error: null,
      attempts: 0,
    });
    await act(async () => h.chat.emit({ type: "connection", online: false }));
    expect(h.chat.sendCalls).toHaveLength(0);
    await act(async () => h.chat.emit({ type: "connection", online: true }));
    expect(h.chat.sendCalls.map((c) => c.input.id)).toEqual(["queued"]);
  });

  it("pull to refresh re-reads threads", async () => {
    const h = chatHarness();
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    const before = h.api.getChatChannelsCalls;
    await act(async () => {
      v.getByTestId("chat-inbox")
        .findByProps({ refreshing: false })
        .props.onRefresh();
    });
    expect(h.api.getChatChannelsCalls).toBe(before + 1);
  });

  it("registers Stream push through the server only when asked, with permission", async () => {
    const h = chatHarness({ registerPush: true });
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    // PER-153: through our server, never from the phone.
    expect(deviceCalls(h, "register")).toEqual([`${ME}:apns`]);
    expect(h.api.chatDeviceHolders.get("apns")).toBe(ME);
    expect("addDevice" in h.chat).toBe(false);

    const denied = chatHarness({
      registerPush: true,
      notifications: {
        getPermissionStatus: jest.fn(async () => "denied" as const),
      },
    });
    denied.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(deviceCalls(denied, "register")).toEqual([]);

    const noToken = chatHarness({
      registerPush: true,
      notifications: { getNativePushToken: undefined },
    });
    noToken.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(deviceCalls(noToken, "register")).toEqual([]);
  });

  it("allowed from an in-app prompt after connecting: registers straight away", async () => {
    let status: "granted" | "denied" | "not_determined" = "not_determined";
    const h = chatHarness({
      registerPush: true,
      notifications: { getPermissionStatus: jest.fn(async () => status) },
    });
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(deviceCalls(h, "register")).toEqual([]);

    // The system alert never backgrounds the app; the grant signal does it.
    status = "granted";
    await act(async () =>
      useNotificationPermissionSignal.getState().noteGranted(),
    );
    expect(deviceCalls(h, "register")).toEqual([`${ME}:apns`]);
    expect(h.api.chatDeviceHolders.get("apns")).toBe(ME);
  });

  it("a grant signal does nothing for a coach (never registers)", async () => {
    const h = chatHarness({ registerPush: false });
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () =>
      useNotificationPermissionSignal.getState().noteGranted(),
    );
    expect(deviceCalls(h, "register")).toEqual([]);
  });

  it("a failed registration is tried again on the next connect", async () => {
    const h = chatHarness({ registerPush: true });
    h.api.chatDeviceResults.register.push(
      fail({ kind: "api", code: "server", status: 502, message: "down" }),
    );
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(h.api.chatDeviceHolders.size).toBe(0);
    await act(async () => h.netInfo.setConnected(false));
    await act(async () => h.netInfo.setConnected(true));
    expect(deviceCalls(h, "register")).toEqual([`${ME}:apns`, `${ME}:apns`]);
    expect(h.api.chatDeviceHolders.get("apns")).toBe(ME);
  });

  it("online sign-out: the server releases the device, the phone removes it too, then disconnects", async () => {
    const h = chatHarness({ registerPush: true });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(h.api.chatDeviceHolders.get("apns")).toBe(ME);
    await act(async () => v.unmount());
    expect(deviceCalls(h, "release")).toEqual(["apns"]);
    expect(h.api.chatDeviceHolders.size).toBe(0);
    expect(releaseStore.value).toBeNull();
    expect(h.chat.removedDevices).toEqual(["apns"]);
    expect(h.chat.connectedAs).toBeNull();
  });

  it("offline sign-out keeps the release pending until it reaches the server", async () => {
    const h = chatHarness({ registerPush: true });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    const offline = fail({
      kind: "api",
      code: "network",
      message: "offline",
    } as const);
    h.api.chatDeviceResults.release.push(offline);
    await act(async () => v.unmount());
    // Only the token is kept, for when the phone is next online.
    expect(releaseStore.value).toBe("apns");
    expect(h.api.chatDeviceHolders.get("apns")).toBe(ME);
  });

  it("switching to coach (no Stream push) removes the device on the server and the phone", async () => {
    const h = chatHarness({ registerPush: true });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => v.setRegisterPush(false, <ChatInboxContainer />));
    expect(deviceCalls(h, "remove")).toEqual([`${ME}:apns`]);
    expect(h.api.chatDeviceHolders.size).toBe(0);
    expect(h.chat.removedDevices).toEqual(["apns"]);
    // Sign-out releases the phone's token again (looked up; harmless when
    // nobody holds it), then disconnects.
    await act(async () => v.unmount());
    expect(deviceCalls(h, "release")).toEqual(["apns"]);
    expect(h.chat.removedDevices).toEqual(["apns", "apns"]);
    expect(h.chat.connectedAs).toBeNull();
  });

  it("a coach never registers, and removes a device registered on an earlier launch", async () => {
    // Fresh launch: nothing registered in memory, but the phone's token may
    // still be on Stream from when this person was an athlete.
    const h = chatHarness({ registerPush: false });
    h.api.chatDeviceHolders.set("apns", ME);
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(deviceCalls(h, "register")).toEqual([]);
    expect(deviceCalls(h, "remove")).toEqual([`${ME}:apns`]);
    expect(h.api.chatDeviceHolders.size).toBe(0);
    expect(h.chat.removedDevices).toEqual(["apns"]);
  });

  it("a coach without notification permission makes no device calls", async () => {
    const h = chatHarness({
      registerPush: false,
      notifications: {
        getPermissionStatus: jest.fn(async () => "denied" as const),
      },
    });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => v.unmount());
    expect(h.api.chatDeviceCalls).toEqual([]);
    expect(releaseStore.value).toBeNull();
  });

  it("a failed removal is tried again on sign-out", async () => {
    const h = chatHarness({ registerPush: true });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    h.chat.removeResults.push(fail(OFFLINE));
    await act(async () => v.setRegisterPush(false, <ChatInboxContainer />));
    expect(h.chat.removedDevices).toEqual(["apns"]);
    await act(async () => v.unmount());
    expect(h.chat.removedDevices).toEqual(["apns", "apns"]);
  });

  it("no lookup without notification permission", async () => {
    const h = chatHarness({
      registerPush: false,
      notifications: {
        getPermissionStatus: jest.fn(async () => "denied" as const),
      },
    });
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(h.chat.removedDevices).toEqual([]);
  });

  it("a direct switch to another account keeps the new connection", async () => {
    const h = chatHarness({ registerPush: true });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    // The next account connected before the old session's cleanup ran.
    h.chat.connectedAs = "user-2";
    await act(async () => v.unmount());
    expect(h.chat.connectedAs).toBe("user-2");
  });

  it("backgrounded while the token loads: the late connect is closed", async () => {
    const h = chatHarness();
    let release!: () => void;
    const token = h.api.chatToken;
    h.api.getChatToken = jest.fn(
      () =>
        new Promise((r) => {
          release = () => r({ ok: true, value: token });
        }),
    ) as typeof h.api.getChatToken;
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => appStateListener?.("background"));
    await act(async () => release());
    expect(h.chat.connectedAs).toBeNull();
  });

  it("a rerun that still wants the user keeps the late connect", async () => {
    const h = chatHarness();
    let release!: () => void;
    const token = h.api.chatToken;
    h.api.getChatToken = jest.fn(
      () =>
        new Promise((r) => {
          release = () => r({ ok: true, value: token });
        }),
    ) as typeof h.api.getChatToken;
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    // Going offline and back reruns the session for the same user.
    await act(async () => h.netInfo.setConnected(false));
    await act(async () => h.netInfo.setConnected(true));
    await act(async () => release());
    expect(h.chat.connectedAs).toBe(ME);
  });

  /** Hold every `getChatToken` until `release()`, as on a slow network. */
  function holdToken(h: ReturnType<typeof chatHarness>): () => void {
    const waiting: (() => void)[] = [];
    const token = h.api.chatToken;
    h.api.getChatToken = jest.fn(
      () =>
        new Promise((r) => {
          waiting.push(() => r({ ok: true, value: token }));
        }),
    ) as typeof h.api.getChatToken;
    return () => waiting.splice(0).forEach((go) => go());
  }

  /** Who Stream was connected as when each device was removed. */
  function removalsAs(h: ReturnType<typeof chatHarness>): (string | null)[] {
    const seen: (string | null)[] = [];
    const remove = h.chat.removeDevice.bind(h.chat);
    h.chat.removeDevice = (token: string) => {
      seen.push(h.chat.connectedAs);
      return remove(token);
    };
    return seen;
  }

  it("signed out while the token loads: the device goes, then the connection", async () => {
    // An athlete whose phone was registered on an earlier launch signs out
    // before the connect lands (Inspector Brad, #584).
    const h = chatHarness({ registerPush: true });
    const release = holdToken(h);
    const seen = removalsAs(h);
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => v.unmount());
    expect(h.chat.removedDevices).toEqual([]);
    await act(async () => release());
    expect(h.chat.removedDevices).toEqual(["apns"]);
    expect(seen).toEqual([ME]);
    // Never registered (signed out first); the server released it anyway.
    expect(deviceCalls(h, "register")).toEqual([]);
    expect(deviceCalls(h, "release")).toEqual(["apns"]);
    expect(h.chat.connectedAs).toBeNull();
  });

  it("signed out while the token loads, no permission: closed, no lookup", async () => {
    const getNativePushToken = jest.fn(async () =>
      ok({ token: "apns", provider: "apn" as const }),
    );
    const h = chatHarness({
      registerPush: true,
      notifications: {
        getPermissionStatus: jest.fn(async () => "denied" as const),
        getNativePushToken,
      },
    });
    const release = holdToken(h);
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => v.unmount());
    await act(async () => release());
    expect(getNativePushToken).not.toHaveBeenCalled();
    expect(h.chat.removedDevices).toEqual([]);
    expect(h.chat.connectedAs).toBeNull();
  });

  it("backgrounded while the token loads: the device stays for pushes", async () => {
    const h = chatHarness({ registerPush: true });
    const release = holdToken(h);
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => appStateListener?.("background"));
    await act(async () => release());
    expect(h.chat.removedDevices).toEqual([]);
    expect(h.chat.connectedAs).toBeNull();
  });

  it("signed out, then back in as the same user: the late connect stays", async () => {
    const h = chatHarness({ registerPush: true });
    const release = holdToken(h);
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => v.unmount());
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => release());
    expect(h.chat.removedDevices).toEqual([]);
    expect(h.chat.connectedAs).toBe(ME);
  });

  /**
   * Hold every `removeDevice` until `release()`, and log when removals
   * finish and devices are added.
   */
  function holdRemoval(h: ReturnType<typeof chatHarness>) {
    const waiting: (() => void)[] = [];
    const log: string[] = [];
    const remove = h.chat.removeDevice.bind(h.chat);
    const register = h.api.registerChatDevice.bind(h.api);
    h.chat.removeDevice = (token: string) =>
      new Promise((r) => {
        waiting.push(() => {
          log.push("removed");
          r(remove(token));
        });
      });
    h.api.registerChatDevice = (input) => {
      log.push("added");
      return register(input);
    };
    return { log, release: () => waiting.splice(0).forEach((go) => go()) };
  }

  it("back in while a late connect removes the device: the session stays, registered", async () => {
    const h = chatHarness({ registerPush: true });
    const releaseToken = holdToken(h);
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => v.unmount());
    const removal = holdRemoval(h);
    await act(async () => releaseToken());
    expect(h.chat.connectedAs).toBe(ME);
    // The same athlete signs back in while the removal is in flight.
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    // The new session's token arrives before the removal finishes.
    await act(async () => releaseToken());
    await act(async () => removal.release());
    await act(async () => releaseToken());
    expect(h.chat.connectedAs).toBe(ME);
    expect(removal.log).toEqual(["removed", "added"]);
    expect(useChatStatus.getState().status).toBe("ready");
  });

  it("back in while sign-out removes the device: the session stays, registered", async () => {
    const h = chatHarness({ registerPush: true });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    const removal = holdRemoval(h);
    await act(async () => v.unmount());
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => removal.release());
    expect(h.chat.connectedAs).toBe(ME);
    expect(removal.log).toEqual(["removed", "added"]);
  });

  it("signed out while the token loads, then another account: the stale connect never runs", async () => {
    const a = chatHarness({ registerPush: true });
    const releaseA = holdToken(a);
    const va = a.render(<ChatInboxContainer />);
    await act(async () => {});
    await act(async () => va.unmount());
    const b = chatHarness({
      registerPush: true,
      userId: "user-2",
      chat: a.chat,
    });
    b.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(a.chat.connectedAs).toBe("user-2");
    await act(async () => releaseA());
    // B's connection stays; B's registration holds this phone's token.
    expect(a.chat.connectedAs).toBe("user-2");
    expect(a.chat.connectCalls.map((c) => c.userId)).toEqual(["user-2"]);
    expect(deviceCalls(b, "register")).toEqual(["user-2:apns"]);
    expect(b.api.chatDeviceHolders.get("apns")).toBe("user-2");
  });

  describe("PER-153: the same phone, signed out and back in", () => {
    /** One server shared by two harnesses on one phone. */
    function samePhone() {
      const a = chatHarness({ registerPush: true });
      const b = chatHarness({
        registerPush: true,
        userId: "user-2",
        chat: a.chat,
      });
      b.api.chatDeviceHolders = a.api.chatDeviceHolders;
      return { a, b };
    }

    it("another user signing in on the same phone: A's device is released, then B holds it", async () => {
      const { a, b } = samePhone();
      const va = a.render(<ChatInboxContainer />);
      await act(async () => {});
      expect(a.api.chatDeviceHolders.get("apns")).toBe(ME);
      await act(async () => va.unmount());
      b.render(<ChatInboxContainer />);
      await act(async () => {});
      expect(deviceCalls(a, "release")).toEqual(["apns"]);
      expect(deviceCalls(b, "register")).toEqual(["user-2:apns"]);
      expect(b.api.chatDeviceHolders.get("apns")).toBe("user-2");
      expect(releaseStore.value).toBeNull();
    });

    it("signed out offline, then another user signs in first: B's registration moves the token and ends the pending release", async () => {
      const { a, b } = samePhone();
      const va = a.render(<ChatInboxContainer />);
      await act(async () => {});
      a.api.chatDeviceResults.release.push(
        fail({ kind: "api", code: "network", message: "offline" }),
      );
      await act(async () => va.unmount());
      expect(releaseStore.value).toBe("apns");
      b.render(<ChatInboxContainer />);
      await act(async () => {});
      expect(b.api.chatDeviceHolders.get("apns")).toBe("user-2");
      // Nothing left to release: a later retry can't undo B's device.
      expect(releaseStore.value).toBeNull();
    });

    it("signed out, then straight back in as the same athlete: released, then registered again", async () => {
      const h = chatHarness({ registerPush: true });
      const v = h.render(<ChatInboxContainer />);
      await act(async () => {});
      await act(async () => v.unmount());
      h.render(<ChatInboxContainer />);
      await act(async () => {});
      expect(h.api.chatDeviceCalls.map((c) => c.op)).toEqual([
        "register",
        "release",
        "register",
      ]);
      expect(h.api.chatDeviceHolders.get("apns")).toBe(ME);
    });
  });

  it("does nothing without a chat adapter", async () => {
    const h = chatHarness({ withChat: false });
    const v = h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(h.api.getChatChannelsCalls).toBe(0);
    expect(v.getByTestId("chat-inbox-empty")).toBeTruthy();
  });

  it("a failed connect after a transport error is offline", async () => {
    const h = chatHarness();
    h.chat.connectResults.push(fail(OFFLINE));
    h.render(<ChatInboxContainer />);
    await act(async () => {});
    expect(useChatStatus.getState().status).toBe("offline");
  });
});

describe("inboxNotice", () => {
  it("has a line per state", () => {
    expect(inboxNotice("offline")).toMatch(/offline/);
    expect(inboxNotice("error")).toMatch(/couldn't connect/);
    expect(inboxNotice("ready")).toBeNull();
    expect(inboxNotice("not_available")).toBeNull();
  });
});
