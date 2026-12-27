/* eslint-disable react-refresh/only-export-components -- provider + hooks */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { t } from "@persistence/i18n";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import type { ChatChannel } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import {
  mergeMessages,
  sendErrorCopy,
  sendErrorKind,
  toStreamAttachments,
  type ChatMessage,
  type PendingMessage,
  type ThreadSummary,
} from "./chatModel";
import type { ChatLink } from "./chatLink";
import {
  StreamTransport,
  type ChatFailure,
  type ChatLiveEvent,
  type ChatTransport,
} from "./streamTransport";

export type ChatStatus =
  | "connecting"
  | "ready"
  | "offline"
  | "not_configured"
  | "not_available"
  | "error";

let shared: ChatTransport | null = null;
/** One Stream connection per browser tab. */
export function defaultTransport(): ChatTransport {
  shared ??= new StreamTransport();
  return shared;
}

/** Tests hand in a fake transport here. */
export const ChatTransportContext =
  createContext<() => ChatTransport>(defaultTransport);

interface State {
  status: ChatStatus;
  me: string | null;
  /** PER-246: translation was on at the last connect. */
  translates: boolean;
  summaries: Record<string, ThreadSummary>;
  messages: Record<string, ChatMessage[]>;
  pending: Record<string, PendingMessage[]>;
}

type Action =
  | { type: "status"; status: ChatStatus; me?: string; translates?: boolean }
  | { type: "translates"; on: boolean }
  | { type: "summaries"; list: ThreadSummary[] }
  | {
      type: "loaded";
      channelId: string;
      messages: ChatMessage[];
      summary: ThreadSummary;
    }
  | { type: "event"; event: ChatLiveEvent; open: string | null }
  | { type: "pending"; channelId: string; item: PendingMessage }
  | {
      type: "settled";
      channelId: string;
      id: string;
      message: ChatMessage | null;
    }
  | { type: "read"; channelId: string };

/**
 * A message that changed after it was sent (PER-246: its translation was
 * saved, or its text edited). It replaces the copy we hold and nothing else:
 * one we don't hold isn't added, and nothing becomes unread.
 */
function withChange(s: State, channelId: string, changed: ChatMessage): State {
  const summary = s.summaries[channelId];
  const held = s.messages[channelId];
  return {
    ...s,
    summaries:
      summary?.lastMessage?.id === changed.id
        ? { ...s.summaries, [channelId]: { ...summary, lastMessage: changed } }
        : s.summaries,
    messages: held
      ? {
          ...s.messages,
          [channelId]: held.map((m) => (m.id === changed.id ? changed : m)),
        }
      : s.messages,
  };
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "status":
      return {
        ...s,
        status: a.status,
        me: a.me ?? s.me,
        translates: a.translates ?? s.translates,
      };
    case "translates":
      return { ...s, translates: a.on };
    case "summaries":
      return {
        ...s,
        summaries: Object.fromEntries(a.list.map((x) => [x.channelId, x])),
      };
    case "loaded":
      return {
        ...s,
        summaries: { ...s.summaries, [a.channelId]: a.summary },
        messages: {
          ...s.messages,
          [a.channelId]: mergeMessages(
            s.messages[a.channelId] ?? [],
            a.messages,
          ),
        },
      };
    case "event": {
      const e = a.event;
      if (e.type === "updated") return withChange(s, e.channelId, e.message);
      const prev = s.summaries[e.channelId] ?? {
        channelId: e.channelId,
        lastMessage: null,
        unread: 0,
        otherLastReadAt: null,
      };
      if (e.type === "read") {
        const next =
          e.userId === s.me
            ? { ...prev, unread: 0 }
            : {
                ...prev,
                otherLastReadAt:
                  !prev.otherLastReadAt || e.at > prev.otherLastReadAt
                    ? e.at
                    : prev.otherLastReadAt,
              };
        return { ...s, summaries: { ...s.summaries, [e.channelId]: next } };
      }
      const seen = (s.messages[e.channelId] ?? []).some(
        (m) => m.id === e.message.id,
      );
      const fromOther = e.message.userId !== s.me && !e.message.system;
      return {
        ...s,
        summaries: {
          ...s.summaries,
          [e.channelId]: {
            ...prev,
            lastMessage: e.message,
            unread:
              fromOther && !seen && a.open !== e.channelId
                ? prev.unread + 1
                : prev.unread,
          },
        },
        messages: {
          ...s.messages,
          [e.channelId]: mergeMessages(s.messages[e.channelId] ?? [], [
            e.message,
          ]),
        },
        pending: {
          ...s.pending,
          [e.channelId]: (s.pending[e.channelId] ?? []).filter(
            (p) => p.message.id !== e.message.id,
          ),
        },
      };
    }
    case "pending": {
      const list = (s.pending[a.channelId] ?? []).filter(
        (p) => p.message.id !== a.item.message.id,
      );
      return {
        ...s,
        pending: { ...s.pending, [a.channelId]: [...list, a.item] },
      };
    }
    case "settled": {
      const pending = {
        ...s.pending,
        [a.channelId]: (s.pending[a.channelId] ?? []).filter(
          (p) => p.message.id !== a.id,
        ),
      };
      if (!a.message) return { ...s, pending };
      const prev = s.summaries[a.channelId];
      return {
        ...s,
        pending,
        messages: {
          ...s.messages,
          [a.channelId]: mergeMessages(s.messages[a.channelId] ?? [], [
            a.message,
          ]),
        },
        summaries: prev
          ? {
              ...s.summaries,
              [a.channelId]: { ...prev, lastMessage: a.message },
            }
          : s.summaries,
      };
    }
    case "read": {
      const prev = s.summaries[a.channelId];
      if (!prev || prev.unread === 0) return s;
      return {
        ...s,
        summaries: { ...s.summaries, [a.channelId]: { ...prev, unread: 0 } },
      };
    }
  }
}

export interface SendInput {
  text: string;
  link: ChatLink | null;
  file: File | null;
}

export interface ChatContextValue {
  status: ChatStatus;
  me: string | null;
  channels: ChatChannel[];
  channelsLoading: boolean;
  summaries: Record<string, ThreadSummary>;
  messages: Record<string, ChatMessage[]>;
  pending: Record<string, PendingMessage[]>;
  unreadThreads: number;
  openThread(channelId: string): () => void;
  send(channelId: string, input: SendInput): Promise<void>;
  retry(channelId: string, id: string): Promise<void>;
  discard(channelId: string, id: string): void;
  /** PER-246: translated messages can be shown. */
  translates: boolean;
  /**
   * "Try again" under a message that has no translation yet. False when there
   * still isn't one.
   */
  retryTranslation(
    channelId: string,
    id: string,
    language: string,
  ): Promise<boolean>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used inside <ChatProvider>");
  return ctx;
}

/** The Messages count on the rail, without requiring the provider. */
export function useUnreadThreads(): number | null {
  const ctx = useContext(ChatContext);
  return ctx ? ctx.unreadThreads : null;
}

function statusFrom(err: unknown): ChatStatus {
  if (isCoachApiError(err)) {
    if (err.offline) return "offline";
    if (err.status === 503) return "not_configured";
    if (err.status === 403) return "not_available";
  }
  return "error";
}

/**
 * PER-136: the web coach's Stream connection. Connects with a server-issued
 * token (the secret stays on the server) once the channel list is in, keeps
 * the thread summaries live, and sends messages with an id made here, so a
 * resend after a dropped connection is the same message to Stream.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const api = useCoachApi();
  const online = useOnline();
  const transport = useContext(ChatTransportContext)();
  const [state, dispatch] = useReducer(reducer, {
    status: "connecting",
    me: null,
    translates: false,
    summaries: {},
    messages: {},
    pending: {},
  });
  const open = useRef<string | null>(null);
  const files = useRef(new Map<string, File>());

  const channelsQ = useQuery({
    queryKey: coachKeys.chatChannels,
    queryFn: () => api.chatChannels(),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const channels = channelsQ.data;
  const hasChannels = (channels?.length ?? 0) > 0;

  useEffect(
    () =>
      transport.subscribe((event) =>
        dispatch({ type: "event", event, open: open.current }),
      ),
    [transport],
  );

  // Signing out leaves the workspace (this provider unmounts): close the
  // Stream websocket so it doesn't stay open as the old coach (#584).
  useEffect(
    () => () => {
      void transport.disconnect();
    },
    [transport],
  );

  useEffect(() => {
    if (!online) {
      dispatch({ type: "status", status: "offline" });
      return;
    }
    if (channelsQ.error) {
      dispatch({ type: "status", status: statusFrom(channelsQ.error) });
      return;
    }
    if (!hasChannels) return;
    let cancelled = false;
    void (async () => {
      try {
        dispatch({ type: "status", status: "connecting" });
        const first = await api.chatToken();
        // Unmounted (signed out) while the token was fetched: don't connect.
        if (cancelled) return;
        let initial: string | null = first.token;
        await transport.connect(
          first.apiKey,
          first.userId,
          async () => {
            if (initial) {
              const token = initial;
              initial = null;
              return token;
            }
            const next = await api.chatToken();
            // Translation can be switched on or off while the page is open.
            await transport.setTranslationKey(next.translationKey ?? null);
            dispatch({ type: "translates", on: transport.translates() });
            return next.token;
          },
          first.translationKey,
        );
        if (cancelled) return;
        dispatch({
          type: "status",
          status: "ready",
          me: first.userId,
          translates: transport.translates(),
        });
        dispatch({
          type: "summaries",
          list: await transport.queryThreads(first.userId),
        });
      } catch (err) {
        if (cancelled) return;
        const failure = err as ChatFailure;
        dispatch({
          type: "status",
          status: isCoachApiError(err)
            ? statusFrom(err)
            : failure?.status === null
              ? "offline"
              : "error",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [online, channelsQ.error, hasChannels, api, transport]);

  const me = state.me;
  const ready = state.status === "ready";
  const { translates } = state;

  const openThread = useCallback(
    (channelId: string) => {
      open.current = channelId;
      if (ready && me) {
        void transport
          .watch(channelId, me)
          .then((r) => {
            dispatch({ type: "loaded", channelId, ...r });
            dispatch({ type: "read", channelId });
            return transport.markRead(channelId);
          })
          .catch(() => undefined);
      }
      return () => {
        if (open.current === channelId) open.current = null;
      };
    },
    // Switched on with a thread open: read it again, now with its translations.
    [ready, me, transport, translates],
  );

  const deliver = useCallback(
    async (channelId: string, item: PendingMessage) => {
      dispatch({
        type: "pending",
        channelId,
        item: { ...item, status: "sending", error: null },
      });
      try {
        let imageUrl = item.imageUrl;
        const file = files.current.get(item.message.id);
        if (!imageUrl && file) {
          imageUrl = await transport.uploadImage(channelId, file);
          item = { ...item, imageUrl };
        }
        const sent = await transport.send(channelId, {
          id: item.message.id,
          text: item.message.text,
          attachments: toStreamAttachments(item.link, imageUrl),
          ...(item.link?.changeId
            ? { workoutChangeId: item.link.changeId }
            : {}),
        });
        files.current.delete(item.message.id);
        dispatch({
          type: "settled",
          channelId,
          id: item.message.id,
          message: sent,
        });
      } catch (err) {
        const failure = err as ChatFailure;
        if (sendErrorKind(failure) === "duplicate") {
          files.current.delete(item.message.id);
          dispatch({
            type: "settled",
            channelId,
            id: item.message.id,
            message: item.message,
          });
          return;
        }
        dispatch({
          type: "pending",
          channelId,
          item: {
            ...item,
            status: "failed",
            error:
              sendErrorKind(failure) === "retry"
                ? t("webCoachTools:chat.notSentConnection")
                : sendErrorCopy(failure),
          },
        });
      }
    },
    [transport],
  );

  const send = useCallback(
    async (channelId: string, input: SendInput) => {
      const id = newIdempotencyKey();
      if (input.file) files.current.set(id, input.file);
      await deliver(channelId, {
        message: {
          id,
          userId: me ?? "",
          text: input.text.trim(),
          createdAt: new Date().toISOString(),
          attachments: [
            ...(input.file ? [{ type: "image" as const, url: "" }] : []),
            ...(input.link
              ? [{ type: "link" as const, link: input.link }]
              : []),
          ],
        },
        status: "sending",
        error: null,
        link: input.link,
        imageUrl: null,
      });
    },
    [deliver, me],
  );

  const retry = useCallback(
    async (channelId: string, id: string) => {
      const item = state.pending[channelId]?.find((p) => p.message.id === id);
      if (item) await deliver(channelId, item);
    },
    [state.pending, deliver],
  );

  const discard = useCallback((channelId: string, id: string) => {
    files.current.delete(id);
    dispatch({ type: "settled", channelId, id, message: null });
  }, []);

  // Read after the wait below: the message may have been edited meanwhile.
  const held = useRef(state.messages);
  useEffect(() => {
    held.current = state.messages;
  }, [state.messages]);
  const retryTranslation = useCallback(
    async (channelId: string, id: string, language: string) => {
      try {
        const answer = await api.retryChatTranslation(channelId, id);
        const message = held.current[channelId]?.find((m) => m.id === id);
        if (!message) return false;
        const translation =
          answer.status === "not_needed"
            ? {
                status: "not_needed" as const,
                language,
                sourceLanguage: null,
                text: null,
              }
            : await transport.checkTranslation(message, answer.translation);
        if (!translation) return false;
        dispatch({
          type: "event",
          event: {
            type: "updated",
            channelId,
            message: { ...message, translation },
          },
          open: open.current,
        });
        return true;
      } catch {
        // The line stays, with "Try again" on it.
        return false;
      }
    },
    [api, transport],
  );

  const value = useMemo<ChatContextValue>(
    () => ({
      status: state.status,
      me,
      channels: channels ?? [],
      channelsLoading: channelsQ.isPending,
      summaries: state.summaries,
      messages: state.messages,
      pending: state.pending,
      unreadThreads: (channels ?? []).filter(
        (c) => (state.summaries[c.channelId]?.unread ?? 0) > 0,
      ).length,
      openThread,
      send,
      retry,
      discard,
      translates: state.translates,
      retryTranslation,
    }),
    [
      state,
      me,
      channels,
      channelsQ.isPending,
      openThread,
      send,
      retry,
      discard,
      retryTranslation,
    ],
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
