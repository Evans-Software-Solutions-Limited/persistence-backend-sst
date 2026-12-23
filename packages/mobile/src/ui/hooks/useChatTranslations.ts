import { useCallback, useEffect, useMemo, useState } from "react";
import type { Language } from "@persistence/i18n";

import {
  retryChatTranslationCommand,
  type ChatDeps,
} from "@/application/commands/chat.command";
import type { ChatMessage, ChatThread } from "@/domain/models/chat";
import {
  nextLineIn,
  translationLine,
} from "@/domain/services/chat-translation.service";
import type { ChatStatus } from "./useChatSession";
import { useLanguage } from "./useT";

/** The line under one message, and what it shows in place of the original. */
export type MessageTranslation =
  | {
      kind: "translated";
      text: string;
      from: Language | null;
      showsOriginal: boolean;
    }
  | { kind: "failed"; asking: boolean };

export type ChatTranslationsState = {
  /** By message id. A message that isn't here looks as it always has. */
  byId: ReadonlyMap<string, MessageTranslation>;
  /** Swap one message between its translation and the original. */
  toggleOriginal(id: string): void;
  tryAgain(id: string): Promise<void>;
  /** Say a translation reads wrong. False when it couldn't be sent. */
  report(id: string): Promise<boolean>;
};

const without = (set: ReadonlySet<string>, id: string) =>
  new Set([...set].filter((x) => x !== id));

/**
 * PER-246 (M1–M7): the translated lines in one thread. Online, the server
 * says whether translation is on; offline, translations already on the phone
 * still show and nothing offers "Try again".
 */
export function useChatTranslations(input: {
  deps: ChatDeps | null;
  userId: string | null;
  thread: ChatThread | null;
  messages: readonly ChatMessage[];
  status: ChatStatus;
}): ChatTranslationsState {
  const { deps, userId, thread, messages, status } = input;
  const language = useLanguage();
  const [originals, setOriginals] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  const connected = status === "ready";
  const isOn = !!deps && deps.chat.translates();
  const off = connected && !isOn;
  const reader = useMemo(
    () => ({
      myId: userId ?? "",
      language,
      canAsk: connected && isOn && thread?.state === "active",
      now,
    }),
    [userId, language, connected, isOn, thread?.state, now],
  );

  // A message that is still waiting gets its line once its wait is over.
  useEffect(() => {
    const at = { ...reader, now: Date.now() };
    const wait = nextLineIn(messages, at);
    if (wait === null) return;
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [messages, reader]);

  const byId = useMemo(() => {
    const lines = new Map<string, MessageTranslation>();
    if (off || !userId) return lines;
    for (const m of messages) {
      const line = translationLine(m, reader);
      if (!line) continue;
      lines.set(
        m.id,
        line.kind === "translated"
          ? { ...line, showsOriginal: originals.has(m.id) }
          : { ...line, asking: asking.has(m.id) },
      );
    }
    return lines;
  }, [off, userId, messages, reader, originals, asking]);

  const toggleOriginal = useCallback((id: string) => {
    setOriginals((s) => (s.has(id) ? without(s, id) : new Set([...s, id])));
  }, []);

  const channelId = thread?.channelId ?? null;
  const tryAgain = useCallback(
    async (id: string) => {
      if (!deps || !userId || !channelId) return;
      setAsking((s) => new Set([...s, id]));
      try {
        await retryChatTranslationCommand(
          deps,
          userId,
          channelId,
          id,
          language,
        );
      } finally {
        setAsking((s) => without(s, id));
      }
    },
    [deps, userId, channelId, language],
  );

  const report = useCallback(
    async (id: string) =>
      !!deps &&
      !!channelId &&
      (await deps.api.reportChatTranslation(channelId, id)).ok,
    [deps, channelId],
  );

  return { byId, toggleOriginal, tryAgain, report };
}
