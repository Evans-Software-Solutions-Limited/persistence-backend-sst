import { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { chatThreadRoute } from "@/application/notifications/chatPushRoute";
import {
  inboxRows,
  newMessageTargets,
  unreadThreadCount,
  type InboxFilter,
} from "@/domain/services/chat.service";
import { useChatThreads } from "@/ui/hooks/useChat";
import type { ChatStatus } from "@/ui/hooks/useChatSession";
import { ChatInboxPresenter } from "@/ui/presenters/chat/ChatInboxPresenter";
import { ChatNewMessagePresenter } from "@/ui/presenters/chat/ChatNewMessagePresenter";

/** The line above the inbox for a connection state (null when fine). */
export function inboxNotice(status: ChatStatus): string | null {
  switch (status) {
    case "offline":
      return "You're offline. Showing messages saved on this phone; new ones send when you're back.";
    case "not_configured":
      return "Messages aren't available yet.";
    case "error":
      return "Messages couldn't connect. Pull down to try again.";
    default:
      return null;
  }
}

/**
 * <ChatInboxContainer> — the coach Messages page (C6c, PER-136). Cache-first
 * from `cached_chat_threads`, so it opens offline; refreshes on focus.
 * The + (PER-192) lists the clients the coach can write to and opens the
 * chosen client's thread.
 */
export function ChatInboxContainer() {
  const router = useRouter();
  const { userId, threads, outbox, status, isRefreshing, refresh } =
    useChatThreads();
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const rows = useMemo(
    () =>
      inboxRows(threads, outbox, userId ?? "", {
        filter,
        query,
        now: new Date(),
        fallbackName: "Your client",
      }),
    [threads, outbox, userId, filter, query],
  );

  const targets = useMemo(
    () => newMessageTargets(threads, "Your client"),
    [threads],
  );

  const openThread = (channelId: string) =>
    router.push(chatThreadRoute(channelId) as never);

  return (
    <>
      <ChatInboxPresenter
        rows={rows}
        unreadCount={unreadThreadCount(threads)}
        filter={filter}
        query={query}
        notice={inboxNotice(status)}
        isRefreshing={isRefreshing}
        isEmpty={threads.length === 0}
        onQuery={setQuery}
        onFilter={setFilter}
        onOpen={openThread}
        onRefresh={() => void refresh()}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace("/(app)/(tabs)" as never);
        }}
        onNewMessage={() => setComposing(true)}
      />
      <ChatNewMessagePresenter
        visible={composing}
        targets={targets}
        onClose={() => setComposing(false)}
        onPick={(channelId) => {
          setComposing(false);
          openThread(channelId);
        }}
      />
    </>
  );
}
