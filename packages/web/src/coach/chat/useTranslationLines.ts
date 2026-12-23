import { useEffect, useMemo, useState } from "react";
import type { Language } from "@persistence/i18n";
import { useLanguage } from "@/lib/useT";
import type { ChatChannel } from "../api/types";
import { useChat } from "./ChatProvider";
import { nextLineIn, translationLine } from "./chatTranslation";
import type { ChatMessage } from "./chatModel";

/** The line under one message, and what it shows in place of the original. */
export type MessageTranslation =
  | {
      kind: "translated";
      text: string;
      from: Language | null;
      showsOriginal: boolean;
    }
  | { kind: "failed"; asking: boolean };

export interface TranslationLines {
  /** By message id. A message that isn't here looks as it always has. */
  byId: ReadonlyMap<string, MessageTranslation>;
  /** Swap one message between its translation and the original. */
  onToggleOriginal(id: string): void;
  onTryAgain(id: string): void;
}

const NO_MESSAGES: ChatMessage[] = [];
const without = (set: ReadonlySet<string>, id: string) =>
  new Set([...set].filter((x) => x !== id));

/** PER-246 (W1): the translated lines in one conversation. */
export function useTranslationLines(channel: ChatChannel): TranslationLines {
  const { channelId, state } = channel;
  const chat = useChat();
  const { me, translates, retryTranslation } = chat;
  const messages = chat.messages[channelId] ?? NO_MESSAGES;
  const connected = chat.status === "ready";
  const language = useLanguage();
  const [originals, setOriginals] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  const reader = useMemo(
    () => ({
      myId: me ?? "",
      language,
      canAsk: connected && translates && state === "active",
      now,
    }),
    [me, language, connected, translates, state, now],
  );

  // A message that is still waiting gets its line once its wait is over.
  useEffect(() => {
    const wait = nextLineIn(messages, { ...reader, now: Date.now() });
    if (wait === null) return;
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [messages, reader]);

  const byId = useMemo(() => {
    const lines = new Map<string, MessageTranslation>();
    if (!translates) return lines;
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
  }, [translates, messages, reader, originals, asking]);

  return {
    byId,
    onToggleOriginal: (id) =>
      setOriginals((s) => (s.has(id) ? without(s, id) : new Set([...s, id]))),
    onTryAgain: (id) => {
      setAsking((s) => new Set([...s, id]));
      void retryTranslation(channelId, id, language).finally(() =>
        setAsking((s) => without(s, id)),
      );
    },
  };
}
