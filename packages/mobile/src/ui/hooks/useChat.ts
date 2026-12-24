import { useCallback, useEffect, useMemo, useState } from "react";

import {
  CHAT_MESSAGE_TABLES,
  CHAT_THREAD_TABLES,
} from "@/adapters/storage/tables";
import {
  discardChatMessageCommand,
  flushChatOutboxCommand,
  loadChatThreadCommand,
  markChatReadCommand,
  onChatChanged,
  queueChatMessageCommand,
  refreshChatThreadsCommand,
  retryChatMessageCommand,
  type ChatDeps,
  type QueueRefusal,
} from "@/application/commands/chat.command";
import { CLIENT_THREAD_PREFIX } from "@/application/notifications/chatPushRoute";
import type {
  ChatDraft,
  ChatMessage,
  ChatOutboxItem,
  ChatThread,
} from "@/domain/models/chat";
import { timeline, type TimelineItem } from "@/domain/services/chat.service";
import type { Result } from "@/shared/errors";
import { fail } from "@/shared/errors";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useChatStatus, type ChatStatus } from "./useChatSession";
import {
  useChatTranslations,
  type ChatTranslationsState,
} from "./useChatTranslations";
import { useRefreshOnFocus } from "./useRefreshOnFocus";
import { useTranslationConsents } from "./useTranslationConsents";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import { consentWith } from "@/domain/services/translationConsent.service";

const NO_THREADS: ChatThread[] = [];
const NO_OUTBOX: ChatOutboxItem[] = [];
const NO_MESSAGES: ChatMessage[] = [];

/** Re-render on every chat write (sync notifier + the storage bus). */
function useChatRevision(tables: readonly string[]): number {
  const { storage } = useAdapters();
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const bump = () => setRev((r) => r + 1);
    const offChat = onChatChanged(bump);
    const offStorage = storage.subscribe(tables, bump);
    return () => {
      offChat();
      offStorage();
    };
  }, [storage, tables]);
  return rev;
}

function useChatDeps(): ChatDeps | null {
  const { api, storage, chat } = useAdapters();
  return useMemo(
    () => (chat ? { api, storage, chat } : null),
    [api, storage, chat],
  );
}

export type ChatThreadsState = {
  userId: string | null;
  threads: ChatThread[];
  outbox: ChatOutboxItem[];
  status: ChatStatus;
  isRefreshing: boolean;
  refresh(): Promise<void>;
};

/** PER-136: the cached threads (inbox, Coach tab, badge), cache-first. */
export function useChatThreads(): ChatThreadsState {
  const { storage } = useAdapters();
  const deps = useChatDeps();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const status = useChatStatus((s) => s.status);
  const rev = useChatRevision(CHAT_THREAD_TABLES);
  const [isRefreshing, setRefreshing] = useState(false);

  const threads = useMemo(() => {
    void rev;
    return userId ? storage.getCachedChatThreads(userId) : NO_THREADS;
  }, [storage, userId, rev]);
  const outbox = useMemo(() => {
    void rev;
    return userId ? storage.getChatOutbox(userId) : NO_OUTBOX;
  }, [storage, userId, rev]);

  const refresh = useCallback(async () => {
    if (!deps || !userId) return;
    setRefreshing(true);
    try {
      await refreshChatThreadsCommand(deps, userId);
      await flushChatOutboxCommand(deps, userId);
    } finally {
      setRefreshing(false);
    }
  }, [deps, userId]);

  return { userId, threads, outbox, status, isRefreshing, refresh };
}

/** The thread for a route id: a channel id, or `client-<clientId>`. */
export function findThread(
  threads: readonly ChatThread[],
  routeId: string,
): ChatThread | null {
  if (routeId.startsWith(CLIENT_THREAD_PREFIX)) {
    const clientId = routeId.slice(CLIENT_THREAD_PREFIX.length);
    return threads.find((t) => t.otherParty.id === clientId) ?? null;
  }
  return threads.find((t) => t.channelId === routeId) ?? null;
}

export type ChatThreadState = {
  userId: string | null;
  thread: ChatThread | null;
  messages: ChatMessage[];
  items: TimelineItem[];
  status: ChatStatus;
  isLoading: boolean;
  /** PER-246: the translated lines under the other person's messages. */
  translations: ChatTranslationsState;
  /** PER-246: where translation with this person stands (H1, H5, H9). */
  consent: TranslationConsent | null;
  send(draft: ChatDraft): Result<ChatOutboxItem, QueueRefusal>;
  retry(id: string): void;
  discard(id: string): void;
  reload(): Promise<void>;
};

/**
 * PER-136: one thread (C6d / C3.6b). Shows the cached messages at once,
 * then loads the latest from Stream when connected; marks it read; sends
 * through the outbox so a message written offline goes once back online.
 */
export function useChatThread(routeId: string): ChatThreadState {
  const { storage } = useAdapters();
  const deps = useChatDeps();
  const threadsState = useChatThreads();
  const { userId, threads, outbox, status } = threadsState;
  const rev = useChatRevision(CHAT_MESSAGE_TABLES);
  const thread = useMemo(
    () => findThread(threads, routeId),
    [threads, routeId],
  );
  const channelId = thread?.channelId ?? null;
  const [isLoading, setLoading] = useState(false);

  const messages = useMemo(() => {
    void rev;
    return userId && channelId
      ? storage.getCachedChatMessages(userId, channelId)
      : NO_MESSAGES;
  }, [storage, userId, channelId, rev]);

  const items = useMemo(
    () =>
      userId && channelId
        ? timeline(
            messages,
            outbox,
            channelId,
            userId,
            thread?.otherLastReadAt ?? null,
          )
        : [],
    [messages, outbox, channelId, userId, thread?.otherLastReadAt],
  );

  const reload = useCallback(async () => {
    if (!deps || !userId || !channelId) return;
    setLoading(true);
    try {
      await loadChatThreadCommand(deps, userId, channelId);
      await markChatReadCommand(deps, userId, channelId);
    } finally {
      setLoading(false);
    }
  }, [deps, userId, channelId]);

  // The thread on screen: new messages there aren't unread.
  useEffect(() => {
    if (!channelId) return;
    useChatStatus.getState().setOpenChannel(channelId);
    return () => {
      if (useChatStatus.getState().openChannelId === channelId) {
        useChatStatus.getState().setOpenChannel(null);
      }
    };
  }, [channelId]);

  // Load once connected (and again after a reconnect, or when translation is
  // switched on with the thread open: only a fresh read has translations).
  const translates = status === "ready" && !!deps && deps.chat.translates();
  useEffect(() => {
    if (status === "ready") void reload();
    else if (deps && userId && channelId) {
      void markChatReadCommand(deps, userId, channelId);
    }
  }, [status, translates, reload, deps, userId, channelId]);

  // A message arriving while the thread is open is read straight away.
  const unread = thread?.unread ?? 0;
  useEffect(() => {
    if (unread > 0 && deps && userId && channelId) {
      void markChatReadCommand(deps, userId, channelId);
    }
  }, [unread, deps, userId, channelId]);

  // Connected and switched off: there is nothing to ask about.
  const { data: consents, refresh: askConsents } = useTranslationConsents({
    enabled: translates,
  });
  const consent =
    status === "ready" && !translates
      ? null
      : consentWith(consents, thread?.otherParty.id);
  const refreshConsent = useCallback(() => {
    if (translates) void askConsents({ silent: true });
  }, [translates, askConsents]);
  useRefreshOnFocus(refreshConsent);

  const translations = useChatTranslations({
    consent,
    refreshConsent,
    deps,
    userId,
    thread,
    messages,
    status,
  });

  const send = useCallback(
    (draft: ChatDraft): Result<ChatOutboxItem, QueueRefusal> => {
      if (!deps || !userId || !channelId) return fail("read_only");
      const queued = queueChatMessageCommand(deps, userId, channelId, draft);
      if (queued.ok) void flushChatOutboxCommand(deps, userId);
      return queued;
    },
    [deps, userId, channelId],
  );

  const retry = useCallback(
    (id: string) => {
      if (!deps || !userId) return;
      retryChatMessageCommand(deps, userId, id);
      void flushChatOutboxCommand(deps, userId);
    },
    [deps, userId],
  );

  const discard = useCallback(
    (id: string) => {
      if (!deps || !userId) return;
      discardChatMessageCommand(deps, userId, id);
    },
    [deps, userId],
  );

  return {
    userId,
    thread,
    messages,
    items,
    status,
    isLoading,
    translations,
    consent,
    send,
    retry,
    discard,
    reload,
  };
}
