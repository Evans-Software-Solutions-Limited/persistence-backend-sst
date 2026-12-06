import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatChannel } from "../api/types";
import {
  ChatProvider,
  ChatTransportContext,
  useChat,
  useUnreadThreads,
} from "../chat/ChatProvider";
import {
  ClientMessagesTab,
  MessagesPage,
  SharedPanel,
} from "../chat/MessagesPage";
import { ThreadView } from "../chat/ThreadView";
import {
  composerNotice,
  LEAVE_DRAFT,
  linkHref,
  type ChatMessage,
  type ThreadSummary,
} from "../chat/chatModel";
import type { ChatLiveEvent, ChatTransport } from "../chat/streamTransport";
import { CoachShell } from "../shell/CoachShell";
import { ClientPage } from "../clients/ClientPage";
import { fakeCalendarApi, withCalendar } from "./calendarFixtures";
import {
  CLIENT_ID,
  ROSTER,
  apiError,
  currentPath,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";

const ME = "coach-1";

const channel = (over: Partial<ChatChannel> = {}): ChatChannel => ({
  relationshipId: "rel-1",
  channelId: "coach-rel-1",
  otherParty: { id: CLIENT_ID, name: "Sam Patel", avatarUrl: null },
  state: "active",
  ...over,
});

const msg = (
  id: string,
  userId: string,
  minute: number,
  over: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  userId,
  text: `text ${id}`,
  createdAt: new Date(Date.UTC(2026, 10, 29, 9, minute)).toISOString(),
  attachments: [],
  ...over,
});

class FakeTransport implements ChatTransport {
  connected: string | null = null;
  connectError: unknown = null;
  summaries: ThreadSummary[] = [];
  server = new Map<string, ChatMessage[]>();
  sendErrors: unknown[] = [];
  sends: {
    channelId: string;
    id: string;
    text: string;
    attachments: Record<string, string>[];
  }[] = [];
  uploads: string[] = [];
  reads: string[] = [];
  tokenFn: (() => Promise<string>) | null = null;
  listeners = new Set<(e: ChatLiveEvent) => void>();
  async connect(_k: string, userId: string, token: () => Promise<string>) {
    if (this.connectError) throw this.connectError;
    this.tokenFn = token;
    await token();
    this.connected = userId;
  }
  isConnectedAs(u: string) {
    return this.connected === u;
  }
  async disconnect() {
    this.connected = null;
  }
  async queryThreads() {
    return this.summaries;
  }
  async watch(channelId: string) {
    const messages = this.server.get(channelId) ?? [];
    return {
      messages,
      summary: {
        channelId,
        lastMessage: messages.at(-1) ?? null,
        unread: 0,
        otherLastReadAt: new Date(Date.UTC(2026, 10, 29, 9, 2)).toISOString(),
      },
    };
  }
  async send(
    channelId: string,
    input: { id: string; text: string; attachments: Record<string, string>[] },
  ) {
    this.sends.push({ channelId, ...input });
    const err = this.sendErrors.shift();
    if (err) throw err;
    return msg(input.id, ME, 30, { text: input.text });
  }
  async uploadImage(_c: string, file: File) {
    this.uploads.push(file.name);
    return `https://cdn/${file.name}`;
  }
  async markRead(channelId: string) {
    this.reads.push(channelId);
  }
  subscribe(l: (e: ChatLiveEvent) => void) {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }
  emit(e: ChatLiveEvent) {
    for (const l of this.listeners) l(e);
  }
}

function setup(
  opts: {
    channels?: ChatChannel[];
    route?: string;
    path?: string;
    ui?: "page" | "tab" | "client";
  } = {},
) {
  const t = new FakeTransport();
  t.server.set("coach-rel-1", [
    msg("m1", CLIENT_ID, 1, { text: "Can we swap Thursday?" }),
    msg("m2", ME, 2, { text: "Of course." }),
  ]);
  t.summaries = [
    {
      channelId: "coach-rel-1",
      lastMessage: msg("m1", CLIENT_ID, 1, { text: "Can we swap Thursday?" }),
      unread: 2,
      otherLastReadAt: null,
    },
  ];
  const api = fakeApi({
    chatChannels: vi.fn().mockResolvedValue(opts.channels ?? [channel()]),
  });
  const ui =
    opts.ui === "tab" ? (
      <ClientMessagesTab client={ROSTER.data[0]!} />
    ) : opts.ui === "client" ? (
      <ClientPage />
    ) : (
      <MessagesPage />
    );
  // PER-224: the week panel reads the calendar; a quiet fake by default.
  const calendar = fakeCalendarApi({
    range: vi.fn().mockResolvedValue({
      from: "",
      to: "",
      asOf: "",
      sessions: [],
      formsDue: [],
    }),
  });
  const view = renderCoach(
    withCalendar(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>{ui}</ChatProvider>
      </ChatTransportContext.Provider>,
      calendar,
    ),
    {
      route: opts.route ?? "/coach/messages/coach-rel-1",
      path: opts.path ?? "/coach/messages/:channelId?",
      api,
    },
  );
  return { t, api, view };
}

beforeEach(() => setOnline(true));
afterEach(() => setOnline(true));

describe("Messages (C6a)", () => {
  it("lists conversations, opens the thread, marks read, and shows read state", async () => {
    const { t } = setup();
    expect(await screen.findByText("Of course.")).toBeTruthy();
    expect(screen.getAllByText("Can we swap Thursday?").length).toBeGreaterThan(
      0,
    );
    expect(t.reads).toContain("coach-rel-1");
    expect(screen.getByText(/· read$/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Open client" }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/messages`);
    // Search and the Unread chip.
    fireEvent.change(screen.getByPlaceholderText("Search messages"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("No messages match your search.")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Search messages"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("tab", { name: /Unread/ }));
    expect(await screen.findByText("You're all caught up.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "All" }));
  });

  it("sends with react-hook-form, refusing an empty message", async () => {
    const { t } = setup();
    await screen.findByText("Of course.");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(
      await screen.findByText("Write a message, or add a photo or link."),
    ).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Message Sam"), {
      target: { value: "See you Friday" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    await waitFor(() =>
      expect(t.sends.map((s) => s.text)).toEqual(["See you Friday"]),
    );
    expect(await screen.findByText("See you Friday")).toBeTruthy();
  });

  it("a photo uploads first; a link goes as a card", async () => {
    const { t } = setup();
    await screen.findByText("Of course.");
    const file = new File(["x"], "board.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photo file"), {
      target: { files: [file] },
    });
    expect(screen.getByText("Photo · board.jpg")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    fireEvent.change(screen.getByLabelText("Photo file"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Workout, plan or form" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Upper B" }));
    expect(screen.getByText("Workout · Upper B")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    await waitFor(() => expect(t.sends).toHaveLength(1));
    expect(t.uploads).toEqual(["board.jpg"]);
    expect(t.sends[0]!.attachments).toEqual([
      { type: "image", image_url: "https://cdn/board.jpg" },
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w-upper",
        title: "Upper B",
      },
    ]);
    // Links can be removed, and the picker cancelled.
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Workout, plan or form" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Weekly check-in" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove link" }));
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Workout, plan or form" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  });

  it("the composer is round + · input · round send; + opens Photo or a link (C6a, PER-207)", async () => {
    setup();
    await screen.findByText("Of course.");
    // No text button squeezing the input any more.
    expect(
      screen.queryByRole("button", { name: "Send a workout, plan or form" }),
    ).toBeNull();
    const row = screen
      .getByPlaceholderText("Message Sam")
      .closest(".chat-row")!;
    const buttons = within(row as HTMLElement).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Attach",
      "Send",
    ]);
    expect(buttons.every((b) => b.classList.contains("ibtn"))).toBe(true);
    expect(buttons[1]!.classList.contains("chat-send")).toBe(true);
    // + toggles the attach menu; Escape closes it.
    const attach = screen.getByRole("button", { name: "Attach" });
    expect(attach.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(attach);
    expect(attach.getAttribute("aria-expanded")).toBe("true");
    expect(
      within(screen.getByRole("menu", { name: "Attach" }))
        .getAllByRole("menuitem")
        .map((m) => m.textContent),
    ).toEqual(["Photo", "Workout, plan or form"]);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Photo" }), {
      key: "Escape",
    });
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(attach);
    fireEvent.click(attach);
    expect(screen.queryByRole("menu")).toBeNull();
    // Photo opens the file chooser and closes the menu.
    const input = screen.getByLabelText("Photo file") as HTMLInputElement;
    const choose = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(attach);
    fireEvent.click(screen.getByRole("menuitem", { name: "Photo" }));
    expect(choose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("quick replies fill the message, pick a workout or open Resources (C6a, PER-207)", async () => {
    const { t } = setup();
    await screen.findByText("Of course.");
    const quick = screen.getByLabelText("Quick replies");
    expect(Array.from(quick.children).map((b) => b.textContent)).toEqual([
      "Moved it for you",
      "See you then",
      "Send a workout",
      "Send a resource",
    ]);
    // A text reply fills an empty box (editable) and focuses it; nothing
    // is sent. A box holding only spaces counts as empty.
    const box = screen.getByPlaceholderText("Message Sam") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "   " } });
    fireEvent.click(
      within(quick).getByRole("button", { name: "See you then" }),
    );
    expect(box.value).toBe("See you then");
    expect(document.activeElement).toBe(box);
    // Round 2: with text typed, the reply goes in front, never over it.
    fireEvent.change(box, { target: { value: "Friday 12:30 works." } });
    fireEvent.click(
      within(quick).getByRole("button", { name: "Moved it for you" }),
    );
    expect(box.value).toBe("Moved it for you Friday 12:30 works.");
    expect(t.sends).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    await waitFor(() =>
      expect(t.sends.map((x) => x.text)).toEqual([
        "Moved it for you Friday 12:30 works.",
      ]),
    );
    // Send a workout: the picker shows workouts only.
    fireEvent.click(
      within(quick).getByRole("button", { name: "Send a workout" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Send a workout",
    });
    expect(within(dialog).queryByText("Forms")).toBeNull();
    expect(within(dialog).queryByText("Meal plans")).toBeNull();
    fireEvent.click(
      await within(dialog).findByRole("button", { name: "Upper B" }),
    );
    expect(screen.getByText("Workout · Upper B")).toBeTruthy();
    // Send a resource: the client's Resources tab, where sharing happens.
    expect(
      within(quick)
        .getByRole("link", { name: "Send a resource" })
        .getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/resources`);
  });

  it("Send a resource asks before an unsent draft is lost (PER-207 round 2)", async () => {
    setup();
    await screen.findByText("Of course.");
    const resource = () =>
      within(screen.getByLabelText("Quick replies")).getByRole("link", {
        name: "Send a resource",
      });
    const confirm = vi.spyOn(window, "confirm");
    try {
      // Typed text: cancelling keeps the coach in the thread with the text.
      const box = screen.getByPlaceholderText(
        "Message Sam",
      ) as HTMLInputElement;
      fireEvent.change(box, { target: { value: "Here's the drill" } });
      confirm.mockReturnValueOnce(false);
      expect(fireEvent.click(resource())).toBe(false); // default prevented
      expect(confirm).toHaveBeenLastCalledWith(LEAVE_DRAFT);
      expect(box.value).toBe("Here's the drill");
      // Round 3: Cmd-, Ctrl-, Shift-, Alt- and non-left clicks open a new
      // tab (nothing is lost): no prompt, and the default is not prevented.
      confirm.mockClear();
      for (const init of [
        { metaKey: true },
        { ctrlKey: true },
        { shiftKey: true },
        { altKey: true },
        { button: 1 },
      ]) {
        expect(fireEvent.click(resource(), init)).toBe(true);
      }
      expect(confirm).not.toHaveBeenCalled();
      expect(box.value).toBe("Here's the drill");
      // A plain left click with the draft still asks.
      confirm.mockReturnValueOnce(false);
      expect(fireEvent.click(resource(), { button: 0 })).toBe(false);
      expect(confirm).toHaveBeenCalledWith(LEAVE_DRAFT);
      confirm.mockClear();
      // A photo alone is a draft too.
      fireEvent.change(box, { target: { value: "" } });
      fireEvent.change(screen.getByLabelText("Photo file"), {
        target: { files: [new File(["x"], "board.jpg")] },
      });
      confirm.mockReturnValueOnce(false);
      expect(fireEvent.click(resource())).toBe(false);
      expect(screen.getByText("Photo · board.jpg")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
      // So is a link alone.
      fireEvent.click(
        within(screen.getByLabelText("Quick replies")).getByRole("button", {
          name: "Send a workout",
        }),
      );
      fireEvent.click(await screen.findByRole("button", { name: "Upper B" }));
      confirm.mockReturnValueOnce(false);
      expect(fireEvent.click(resource())).toBe(false);
      expect(screen.getByText("Workout · Upper B")).toBeTruthy();
      expect(confirm).toHaveBeenCalledTimes(2);
      // Confirming leaves for the Resources tab.
      confirm.mockReturnValueOnce(true);
      fireEvent.click(resource());
      await waitFor(() =>
        expect(screen.queryByPlaceholderText("Message Sam")).toBeNull(),
      );
    } finally {
      confirm.mockRestore();
    }
  });

  it("Send a resource with no draft leaves without asking (PER-207 round 2)", async () => {
    setup();
    await screen.findByText("Of course.");
    const confirm = vi.spyOn(window, "confirm");
    try {
      fireEvent.click(
        within(screen.getByLabelText("Quick replies")).getByRole("link", {
          name: "Send a resource",
        }),
      );
      await waitFor(() =>
        expect(screen.queryByPlaceholderText("Message Sam")).toBeNull(),
      );
      expect(confirm).not.toHaveBeenCalled();
    } finally {
      confirm.mockRestore();
    }
  });

  it("the Attach menu closes when a click or focus goes outside it (PER-207 round 2)", async () => {
    setup();
    await screen.findByText("Of course.");
    const attach = screen.getByRole("button", { name: "Attach" });
    const chip = within(screen.getByLabelText("Quick replies")).getByRole(
      "button",
      { name: "See you then" },
    );
    // A click inside the menu or on the message box keeps it open.
    fireEvent.click(attach);
    fireEvent.pointerDown(screen.getByRole("menuitem", { name: "Photo" }));
    fireEvent.focusIn(screen.getByPlaceholderText("Message Sam"));
    expect(screen.getByRole("menu", { name: "Attach" })).toBeTruthy();
    // A click outside (here, a quick-reply chip) closes it.
    fireEvent.pointerDown(chip);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(attach.getAttribute("aria-expanded")).toBe("false");
    // Focus moving outside (e.g. tabbing away) closes it too.
    fireEvent.click(attach);
    expect(screen.getByRole("menu", { name: "Attach" })).toBeTruthy();
    fireEvent.focusIn(chip);
    expect(screen.queryByRole("menu")).toBeNull();
    // Once closed, outside clicks do nothing (the listener is gone).
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a refused send says why and offers Retry and Delete; a duplicate counts as sent", async () => {
    const { t } = setup();
    await screen.findByText("Of course.");
    t.sendErrors.push({ status: 403, message: "channel is frozen" });
    fireEvent.change(screen.getByPlaceholderText("Message Sam"), {
      target: { value: "late" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(
      await screen.findByText("Not sent. This conversation has ended."),
    ).toBeTruthy();
    t.sendErrors.push({
      status: 400,
      message: "a message with ID x already exists",
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Retry" })).toBeNull(),
    );
    expect(t.sends[0]!.id).toBe(t.sends[1]!.id);

    t.sendErrors.push({ status: null, message: "Network Error" });
    fireEvent.change(screen.getByPlaceholderText("Message Sam"), {
      target: { value: "again" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(
      await screen.findByText("Not sent. Check your connection."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByText("again")).toBeNull();
  });

  it("live messages and reads arrive", async () => {
    const { t } = setup();
    await screen.findByText("Of course.");
    act(() =>
      t.emit({
        type: "message",
        channelId: "coach-rel-1",
        message: msg("live", CLIENT_ID, 20, { text: "Just now" }),
      }),
    );
    expect(await screen.findAllByText("Just now")).toBeTruthy();
    act(() =>
      t.emit({
        type: "message",
        channelId: "coach-rel-2",
        message: msg("x", "other", 21, { system: true, text: "Moved" }),
      }),
    );
    act(() =>
      t.emit({
        type: "read",
        channelId: "coach-rel-1",
        userId: CLIENT_ID,
        at: "2026-11-29T09:00:00.000Z",
      }),
    );
    act(() =>
      t.emit({
        type: "read",
        channelId: "coach-rel-1",
        userId: CLIENT_ID,
        at: "2099-01-01T00:00:00.000Z",
      }),
    );
    act(() =>
      t.emit({
        type: "read",
        channelId: "coach-rel-1",
        userId: ME,
        at: "2099-01-01T00:00:00.000Z",
      }),
    );
  });

  it("frozen threads are read-only and say coaching ended (C9d)", async () => {
    setup({ channels: [channel({ state: "frozen" })] });
    expect(
      await screen.findByText(
        "Coaching has ended. This conversation is read only.",
      ),
    ).toBeTruthy();
    expect(screen.queryByPlaceholderText("Message Sam")).toBeNull();
    expect(screen.getAllByText(/Coaching ended/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Open client" })).toBeNull();
    // PER-224: no week panel once coaching has ended; Shared stays.
    expect(screen.queryByRole("region", { name: "Sam this week" })).toBeNull();
    expect(screen.getByText("Shared in this chat")).toBeTruthy();
  });

  it("shows the client's week above Shared (C6a, PER-224)", async () => {
    setup();
    const panel = await screen.findByRole("region", { name: "Sam this week" });
    expect(await within(panel).findByText("None booked")).toBeTruthy();
    expect(within(panel).getByText("Lean bulk · Wk 6 / 12")).toBeTruthy();
    // The week comes first in the side column, then what's been shared.
    const side = screen.getByRole("complementary", { name: "Alongside" });
    expect(side.firstElementChild).toBe(panel);
    expect(within(side).getByText("Shared in this chat")).toBeTruthy();
  });

  it("no week panel for someone not on the roster", async () => {
    setup({
      channels: [
        channel({
          otherParty: {
            id: "not-on-roster",
            name: "Kai Evans",
            avatarUrl: null,
          },
        }),
      ],
    });
    expect(await screen.findByText("Shared in this chat")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /this week$/ })).toBeNull();
  });

  it("opens the newest thread from /coach/messages; empty and unknown states", async () => {
    setup({ route: "/coach/messages" });
    await waitFor(() =>
      expect(currentPath()).toBe("/coach/messages/coach-rel-1"),
    );
  });

  it("no conversations yet", async () => {
    setup({ channels: [], route: "/coach/messages" });
    expect(await screen.findByText(/No conversations yet/)).toBeTruthy();
  });

  it("an unknown thread", async () => {
    setup({ route: "/coach/messages/nope" });
    expect(
      await screen.findByText("This conversation isn't available."),
    ).toBeTruthy();
  });

  it("offline and unavailable states", async () => {
    setOnline(false);
    setup();
    expect(
      await screen.findByText(
        "You're offline. Messages send when you're back online.",
      ),
    ).toBeTruthy();
  });

  it("not configured on this stage", async () => {
    const t = new FakeTransport();
    const api = fakeApi({
      chatChannels: vi
        .fn()
        .mockRejectedValue(apiError(503, { code: "chat_not_configured" })),
    });
    renderCoach(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>
          <ClientMessagesTab client={ROSTER.data[0]!} />
        </ChatProvider>
      </ChatTransportContext.Provider>,
      { route: "/x", path: "/x", api },
    );
    expect(
      await screen.findByText("Messages aren't available yet."),
    ).toBeTruthy();
  });

  it("a connect failure: offline when Stream is unreachable, else an error", async () => {
    const t = new FakeTransport();
    t.connectError = { status: null, message: "Network Error" };
    const api = fakeApi({
      chatChannels: vi.fn().mockResolvedValue([channel()]),
    });
    renderCoach(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>
          <MessagesPage />
        </ChatProvider>
      </ChatTransportContext.Provider>,
      {
        route: "/coach/messages/coach-rel-1",
        path: "/coach/messages/:channelId?",
        api,
      },
    );
    expect(
      await screen.findByText(
        "You're offline. Messages send when you're back online.",
      ),
    ).toBeTruthy();
  });

  it("refreshes the token when Stream asks", async () => {
    const { t, api } = setup();
    await screen.findByText("Of course.");
    api.chatToken.mockResolvedValueOnce({
      apiKey: "k",
      userId: ME,
      token: "fresh",
      expiresAt: "x",
    });
    await expect(t.tokenFn!()).resolves.toBe("fresh");
  });
});

describe("Client Messages tab (C3.6a)", () => {
  it("shows the client's thread and what's been shared", async () => {
    const { t } = setup({ ui: "tab" });
    t.server.set("coach-rel-1", [
      msg("p", ME, 1, {
        text: "",
        attachments: [
          {
            type: "link",
            link: { kind: "form", id: "f-weekly", title: "Weekly check-in" },
          },
        ],
      }),
    ]);
    expect(await screen.findByText("Shared with Sam")).toBeTruthy();
    // C3.6a: the same round composer, but no quick replies.
    expect(screen.getByRole("button", { name: "Attach" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.queryByLabelText("Quick replies")).toBeNull();
  });

  it("before the conversation exists it says so", async () => {
    setup({ ui: "tab", channels: [] });
    expect(
      await screen.findByText(/open here once your conversation is ready/),
    ).toBeTruthy();
  });

  it("is a tab on the client page, with a Message button", async () => {
    setup({
      ui: "client",
      route: `/coach/clients/${CLIENT_ID}/messages`,
      path: "/coach/clients/:clientId/:tab?",
    });
    expect(
      await screen.findByRole("tab", { name: "Messages", selected: true }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Message$/ }).getAttribute("href"),
    ).toBe(`/coach/clients/${CLIENT_ID}/messages`);
    expect(await screen.findByText("Of course.")).toBeTruthy();
  });
});

describe("sign-out (Inspector Brad, #584)", () => {
  it("unmounting while the token loads never connects", async () => {
    const t = new FakeTransport();
    let release!: () => void;
    const api = fakeApi({
      chatChannels: vi.fn().mockResolvedValue([channel()]),
      chatToken: vi.fn(
        () =>
          new Promise((r) => {
            release = () =>
              r({ apiKey: "k", userId: ME, token: "t", expiresAt: "x" });
          }),
      ),
    });
    const view = renderCoach(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>
          <MessagesPage />
        </ChatProvider>
      </ChatTransportContext.Provider>,
      {
        route: "/coach/messages/coach-rel-1",
        path: "/coach/messages/:channelId?",
        api,
      },
    );
    await waitFor(() => expect(api.chatToken).toHaveBeenCalled());
    view.unmount();
    await act(async () => release());
    expect(t.connected).toBeNull();
  });

  it("leaving the workspace disconnects Stream", async () => {
    const { t, view } = setup();
    await screen.findByText("Of course.");
    expect(t.connected).toBe(ME);
    view.unmount();
    await waitFor(() => expect(t.connected).toBeNull());
  });
});

describe("rail and helpers", () => {
  function Badge() {
    const n = useUnreadThreads();
    const chat = useChat();
    return (
      <CoachShell
        active="messages"
        coachName="Ellie"
        coachInitials="EH"
        activeCount={1}
        onSignOut={() => {}}
      >
        <p>{chat.status}</p>
        <p>{String(n)}</p>
      </CoachShell>
    );
  }

  it("the Messages rail item is live and counts unread threads", async () => {
    const t = new FakeTransport();
    t.summaries = [
      {
        channelId: "coach-rel-1",
        lastMessage: null,
        unread: 3,
        otherLastReadAt: null,
      },
    ];
    renderCoach(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>
          <Badge />
        </ChatProvider>
      </ChatTransportContext.Provider>,
      {
        route: "/x",
        path: "/x",
        api: fakeApi({ chatChannels: vi.fn().mockResolvedValue([channel()]) }),
      },
    );
    expect(await screen.findByLabelText("1 unread")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Messages/ })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("useChat needs the provider; unread is null without it", () => {
    function Outside() {
      return <p>{String(useUnreadThreads())}</p>;
    }
    renderCoach(<Outside />, { route: "/x", path: "/x", api: fakeApi() });
    expect(screen.getByText("null")).toBeTruthy();
    function Bad() {
      useChat();
      return null;
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      renderCoach(<Bad />, { route: "/x", path: "/x", api: fakeApi() }),
    ).toThrow();
    spy.mockRestore();
  });

  it("Shared lists photos and links, newest first", () => {
    renderCoach(
      <SharedPanel
        title="Shared in this chat"
        messages={[
          msg("p1", CLIENT_ID, 1, {
            attachments: [{ type: "image", url: "https://cdn/x.jpg" }],
          }),
          msg("l1", ME, 2, {
            attachments: [
              {
                type: "link",
                link: { kind: "workout", id: "w1", title: "Upper B" },
              },
            ],
          }),
        ]}
      />,
      { route: "/x", path: "/x", api: fakeApi() },
    );
    expect(screen.getByText("Upper B")).toBeTruthy();
    expect(screen.getAllByText(/^Photo/).length).toBe(2);
  });

  it("threads with no messages sort by name", async () => {
    setup({
      route: "/coach/messages/coach-rel-9",
      channels: [
        channel({
          channelId: "coach-rel-9",
          relationshipId: "rel-9",
          otherParty: { id: "c9", name: "Zoe Quinn", avatarUrl: null },
        }),
        channel({
          channelId: "coach-rel-8",
          relationshipId: "rel-8",
          otherParty: { id: "c8", name: "Alex Moore", avatarUrl: null },
        }),
      ],
    });
    const links = await screen.findAllByRole("link", { name: /Moore|Quinn/ });
    expect(links.map((l) => l.textContent)).toEqual([
      expect.stringContaining("Alex Moore"),
      expect.stringContaining("Zoe Quinn"),
    ]);
  });

  it("notices and link targets", () => {
    expect(composerNotice("not_configured")).toMatch(/aren't available/);
    expect(composerNotice("error")).toMatch(/couldn't connect/);
    expect(composerNotice("connecting")).toBe("Connecting…");
    expect(composerNotice("ready")).toBeNull();
    expect(linkHref({ kind: "form", id: "f 1", title: "F" })).toBe(
      "/coach/library/forms/f%201",
    );
    expect(linkHref({ kind: "workout", id: "w", title: "W" })).toBeNull();
  });
});

describe("ThreadView", () => {
  it("renders system lines, photos and link cards", () => {
    const noop = () => {};
    renderCoach(
      <ThreadView
        me={ME}
        messages={[
          msg("s", CLIENT_ID, 1, { system: true, text: "Session moved" }),
          msg("p", CLIENT_ID, 2, {
            text: "",
            attachments: [
              { type: "image", url: "https://cdn/x.jpg" },
              {
                type: "link",
                link: { kind: "form", id: "f1", title: "Weekly check-in" },
              },
              {
                type: "link",
                link: { kind: "meal_plan", id: "p1", title: "Lean bulk" },
              },
            ],
          }),
        ]}
        pending={[]}
        otherLastReadAt={null}
        loading
        readOnly={null}
        notice="Connecting…"
        composer={{
          text: "",
          placeholder: "Message Sam",
          link: null,
          photo: null,
          error: null,
          disabled: true,
          onText: noop,
          onPhoto: noop,
          onPickLink: noop,
          onRemoveLink: noop,
          onRemovePhoto: noop,
          onSend: noop,
        }}
        onRetry={noop}
        onDiscard={noop}
      />,
      { route: "/x", path: "/x", api: fakeApi() },
    );
    expect(screen.getByText("Session moved")).toBeTruthy();
    expect(screen.getByAltText("Photo").getAttribute("src")).toBe(
      "https://cdn/x.jpg",
    );
    expect(
      screen
        .getByRole("link", { name: "Form: Weekly check-in" })
        .getAttribute("href"),
    ).toBe("/coach/library/forms/f1");
    expect(screen.getByText("Lean bulk")).toBeTruthy();
    expect(screen.getByText("Connecting…")).toBeTruthy();
  });

  it("shows Loading while connecting with no messages", () => {
    const noop = () => {};
    renderCoach(
      <ThreadView
        me={ME}
        messages={[]}
        pending={[]}
        otherLastReadAt={null}
        loading
        readOnly={null}
        notice={null}
        composer={{
          text: "",
          placeholder: "Message Sam",
          link: null,
          photo: null,
          error: null,
          disabled: false,
          onText: noop,
          onPhoto: noop,
          onPickLink: noop,
          onRemoveLink: noop,
          onRemovePhoto: noop,
          onSend: noop,
        }}
        onRetry={noop}
        onDiscard={noop}
      />,
      { route: "/x", path: "/x", api: fakeApi() },
    );
    expect(screen.getByText("Loading messages…")).toBeTruthy();
  });
});
