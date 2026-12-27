/** PER-136: a fake Stream and the Messages page around it, for chat tests. */
import { vi } from "vitest";
import type { ChatChannel, TranslationConsent } from "../api/types";
import { ChatProvider, ChatTransportContext } from "../chat/ChatProvider";
import { ClientMessagesTab, MessagesPage } from "../chat/MessagesPage";
import type { ChatMessage, ThreadSummary } from "../chat/chatModel";
import {
  translationCheck,
  type TranslationCheck,
} from "../chat/chatTranslation";
import type {
  ChatLiveEvent,
  ChatSend,
  ChatTransport,
} from "../chat/streamTransport";
import { ClientPage } from "../clients/ClientPage";
import { fakeLibraryApi } from "./libraryFixtures";
import { fakeCalendarApi, withCalendar } from "./calendarFixtures";
import { CLIENT_ID, ROSTER, fakeApi, renderCoach } from "./helpers";

export const ME = "coach-1";

export const channel = (over: Partial<ChatChannel> = {}): ChatChannel => ({
  relationshipId: "rel-1",
  channelId: "coach-rel-1",
  otherParty: { id: CLIENT_ID, name: "Sam Patel", avatarUrl: null },
  state: "active",
  ...over,
});

/** PER-246: whether the client has agreed to translation. */
export const consentFrom = (state: "on" | "off"): TranslationConsent => ({
  relationshipId: "rel-1",
  role: "coach",
  other: { id: CLIENT_ID, name: "Sam Patel", language: "de" },
  differs: true,
  state,
  since: null,
});

export const msg = (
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

export class FakeTransport implements ChatTransport {
  connected: string | null = null;
  connectError: unknown = null;
  summaries: ThreadSummary[] = [];
  server = new Map<string, ChatMessage[]>();
  sendErrors: unknown[] = [];
  sends: ({ channelId: string } & ChatSend)[] = [];
  uploads: string[] = [];
  reads: string[] = [];
  tokenFn: (() => Promise<string>) | null = null;
  listeners = new Set<(e: ChatLiveEvent) => void>();
  check: TranslationCheck | null = null;
  translates() {
    return this.check !== null;
  }
  async setTranslationKey(key: string | null) {
    this.check = key ? await translationCheck(key) : null;
  }
  async checkTranslation(m: { id: string; text: string }, raw: unknown) {
    return (await this.check?.(m, raw)) ?? null;
  }
  async connect(
    _k: string,
    userId: string,
    token: () => Promise<string>,
    translationKey?: string | null,
  ) {
    if (this.connectError) throw this.connectError;
    // The real check, so a test needs a real signature.
    this.check = translationKey ? await translationCheck(translationKey) : null;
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
  async send(channelId: string, input: ChatSend) {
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

/** PER-224: the week panel reads the calendar; a quiet fake by default. */
export const calendarForChat = () =>
  fakeCalendarApi({
    range: vi.fn().mockResolvedValue({
      from: "",
      to: "",
      asOf: "",
      sessions: [],
      formsDue: [],
    }),
  });

export function setup(
  opts: {
    channels?: ChatChannel[];
    route?: string;
    /** Router state, as the workout editor leaves it. */
    state?: unknown;
    /** The thread, instead of the two plain messages. */
    messages?: ChatMessage[];
    /** Names by exercise id, in the coach's language. */
    exercises?: Record<string, string>;
    path?: string;
    ui?: "page" | "tab" | "client";
    /** Null: translation is switched off, or the languages match. */
    consent?: "on" | "off" | null;
  } = {},
) {
  const t = new FakeTransport();
  t.server.set(
    "coach-rel-1",
    opts.messages ?? [
      msg("m1", CLIENT_ID, 1, { text: "Can we swap Thursday?" }),
      msg("m2", ME, 2, { text: "Of course." }),
    ],
  );
  t.summaries = [
    {
      channelId: "coach-rel-1",
      lastMessage: msg("m1", CLIENT_ID, 1, { text: "Can we swap Thursday?" }),
      unread: 2,
      otherLastReadAt: null,
    },
  ];
  const api = fakeApi({
    translationConsents: vi
      .fn()
      .mockResolvedValue(opts.consent ? [consentFrom(opts.consent)] : []),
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
  const view = renderCoach(
    withCalendar(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>{ui}</ChatProvider>
      </ChatTransportContext.Provider>,
      calendarForChat(),
    ),
    {
      route: opts.route ?? "/coach/messages/coach-rel-1",
      state: opts.state,
      library: fakeLibraryApi({
        exercise: vi.fn(async (id: string) => ({
          id,
          name: opts.exercises?.[id] ?? "",
        })),
      }),
      path: opts.path ?? "/coach/messages/:channelId?",
      api,
    },
  );
  return { t, api, view };
}
