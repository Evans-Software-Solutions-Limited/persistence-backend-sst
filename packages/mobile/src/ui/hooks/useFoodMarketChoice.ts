import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { getApiBaseUrl } from "@/adapters/api";
import { SYNC_QUEUE_TABLES } from "@/adapters/storage";
import { processSyncQueue } from "@/application/commands/sync.command";
import {
  chooseMarket,
  defaultMarketSettled,
  marketChangeFailed,
  marketChangeGivenUp,
  marketsOffered,
  savedMarket,
  waitingMarketChange,
} from "@/application/foodMarket";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { isAutoResolvableSyncEntry } from "@/domain/ports/sync.types";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useOnlineStatus } from "./useOnlineStatus";
import { useProfilePage } from "./useProfilePage";

export type FoodMarketChoice = {
  selected: SupportedLocale;
  /** Why a choice hasn't reached the account yet, or null. */
  waiting: "offline" | "notSaved" | null;
  choose: (market: SupportedLocale) => void;
};

/**
 * Picks the account's food market (PER-246). A choice is kept offline, but the
 * server does the searching: `onSaved` runs only once it is saved there.
 *
 * `unsaved` is the one to show while the account has none. Showing it saves
 * nothing.
 */
export function useFoodMarketChoice(
  unsaved: SupportedLocale,
  onSaved?: (market: SupportedLocale) => void,
): FoodMarketChoice {
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId;
  const online = useOnlineStatus();
  // Fetches the account's market when this phone's copy is old.
  useProfilePage();
  const [, reread] = useReducer((n: number) => n + 1, 0);
  const sends = useRef<Promise<void>>(Promise.resolve());
  // What to say once the newest choice is saved, whoever sends it.
  const announce = useRef<{ change: number; market: SupportedLocale } | null>(
    null,
  );

  const saved = userId ? savedMarket(storage, userId) : null;
  // Before the account's page has loaded there is nowhere to read a choice from.
  const [picked, setPicked] = useState<{
    userId: string;
    market: SupportedLocale;
  } | null>(null);
  const selected =
    saved ?? (picked && picked.userId === userId ? picked.market : unsaved);
  const waiting = userId ? waitingMarketChange(storage, userId) : null;
  const givenUp = !!userId && marketChangeGivenUp(storage, userId);

  const queueChanged = useCallback(() => {
    reread();
    const next = announce.current;
    if (!next) return;
    const entry = storage.getMutationById(next.change);
    if (entry && entry.status !== "completed") {
      // Given up on: if it is then discarded, that must not read as saved.
      if (!isAutoResolvableSyncEntry(entry)) announce.current = null;
      return;
    }
    announce.current = null;
    onSaved?.(next.market);
  }, [onSaved, storage]);
  // The app's own sync can send a choice before this page does.
  useEffect(
    () => storage.subscribe(SYNC_QUEUE_TABLES, queueChanged),
    [queueChanged, storage],
  );

  const send = useCallback(() => {
    sends.current = sends.current
      .then(defaultMarketSettled)
      .then(() => processSyncQueue(storage, auth, getApiBaseUrl()))
      .catch((err: unknown) => {
        console.warn("[useFoodMarketChoice] send failed", err);
      })
      .then(queueChanged);
  }, [auth, queueChanged, storage]);

  // A choice made offline, now or on an earlier visit.
  useEffect(() => {
    if (online && userId && waitingMarketChange(storage, userId) !== null)
      send();
  }, [online, send, storage, userId]);

  const choose = (next: SupportedLocale) => {
    // Picking the one in use is still a choice while none is saved: a phone's
    // region must not replace it later. So is picking one the app gave up on.
    if (!userId || marketsOffered().length < 2) return;
    if (next === saved && !givenUp) return;
    // The last choice no longer stands, so nothing may say it is saved. A new
    // choice can reuse or remove its place in the queue, even offline.
    announce.current = null;
    chooseMarket(storage, userId, next);
    setPicked({ userId, market: next });
    reread();
    const change = waitingMarketChange(storage, userId);
    if (!online || change === null) return;
    if (next !== selected || givenUp)
      announce.current = { change, market: next };
    send();
  };

  return {
    selected,
    choose,
    waiting:
      !userId || waiting === null
        ? givenUp
          ? "notSaved"
          : null
        : !online
          ? "offline"
          : marketChangeFailed(storage, userId)
            ? "notSaved"
            : null,
  };
}
