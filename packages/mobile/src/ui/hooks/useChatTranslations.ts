import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Language } from "@persistence/i18n";

import {
  retryChatTranslationCommand,
  type ChatDeps,
} from "@/application/commands/chat.command";
import type { ChatMessage, ChatThread } from "@/domain/models/chat";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import {
  nextLineIn,
  translationLine,
} from "@/domain/services/chat-translation.service";
import {
  isAgreed,
  showsNotTranslated,
} from "@/domain/services/translationConsent.service";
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
  | { kind: "failed"; asking: boolean }
  /** H9: the client hasn't turned translation on. */
  | { kind: "off" };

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
  /** Null: switched off, one language, or not known. Nothing is translated. */
  consent: TranslationConsent | null;
  /** Ask again where the consent stands. */
  refreshConsent(): void;
}): ChatTranslationsState {
  const { deps, userId, thread, messages, status, consent, refreshConsent } =
    input;
  const language = useLanguage();
  const [originals, setOriginals] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());

  const connected = status === "ready";
  const isOn = !!deps && deps.chat.translates();
  const off = connected && !isOn;
  const agreed = isAgreed(consent);
  // A coach isn't told when, so the moment we saw it stands in.
  const [seenAgreedAt, setSeenAgreedAt] = useState<number | null>(null);
  const state = consent?.state ?? null;
  const lastState = useRef(state);
  useEffect(() => {
    // Only a change counts: the first answer after opening isn't one.
    if (state === "on" && lastState.current && lastState.current !== "on") {
      setSeenAgreedAt(Date.now());
    }
    if (state) lastState.current = state;
  }, [state]);
  const agreedAt = consent?.since
    ? Date.parse(consent.since)
    : agreed
      ? seenAgreedAt
      : null;
  const saysNotTranslated = showsNotTranslated(consent);
  const reader = useMemo(
    () => ({
      myId: userId ?? "",
      language,
      canAsk: connected && isOn && thread?.state === "active",
      agreed,
      agreedAt,
      saysNotTranslated,
      now,
    }),
    [
      userId,
      language,
      connected,
      isOn,
      thread?.state,
      agreed,
      agreedAt,
      saysNotTranslated,
      now,
    ],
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
          : line.kind === "failed"
            ? { ...line, asking: asking.has(m.id) }
            : line,
      );
    }
    return lines;
  }, [off, userId, messages, reader, originals, asking]);

  // The client can answer while this thread is open on the other phone: their
  // translations then arrive, or go, before we've been told why.
  const arrived = messages.filter(
    (m) => m.userId !== userId && m.translation?.status === "translated",
  ).length;
  const lastArrived = useRef(arrived);
  useEffect(() => {
    const before = lastArrived.current;
    lastArrived.current = arrived;
    if (agreed ? arrived < before : arrived > before) refreshConsent();
  }, [arrived, agreed, refreshConsent]);

  const toggleOriginal = useCallback((id: string) => {
    setOriginals((s) => (s.has(id) ? without(s, id) : new Set([...s, id])));
  }, []);

  const channelId = thread?.channelId ?? null;
  const tryAgain = useCallback(
    async (id: string) => {
      if (!deps || !userId || !channelId) return;
      setAsking((s) => new Set([...s, id]));
      try {
        const came = await retryChatTranslationCommand(
          deps,
          userId,
          channelId,
          id,
          language,
        );
        // Perhaps the client has turned it off.
        if (!came) refreshConsent();
      } finally {
        setAsking((s) => without(s, id));
      }
    },
    [deps, userId, channelId, language, refreshConsent],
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
