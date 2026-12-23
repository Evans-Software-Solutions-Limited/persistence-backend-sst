import { useRouter } from "expo-router";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { getApiBaseUrl } from "@/adapters/api";
import { processSyncQueue } from "@/application/commands/sync.command";
import {
  DEFAULT_MARKET,
  chooseMarket,
  defaultMarketSettled,
  marketsOffered,
  savedMarket,
  waitingMarketChange,
} from "@/application/foodMarket";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import { FoodMarketPresenter } from "@/ui/presenters/FoodMarketPresenter";
import { t } from "@persistence/i18n";

/**
 * The Food market setting (PER-246). A choice is kept offline, but the server
 * does the searching: the page says it has changed only once it is saved there.
 */
export function FoodMarketContainer() {
  const router = useRouter();
  const { auth, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId;
  const online = useOnlineStatus();
  // Fetches the account's market when this phone's copy is old.
  useProfilePage();
  const [, reread] = useReducer((n: number) => n + 1, 0);
  const [sending, setSending] = useState(false);
  const [toast, showToast] = useTogetherToast();
  const sends = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(0);

  const saved = userId ? savedMarket(storage, userId) : null;
  const selected = saved ?? DEFAULT_MARKET;
  const waiting = userId ? waitingMarketChange(storage, userId) : null;

  const send = useCallback(
    (change: number, announce: string | null) => {
      const turn = ++latest.current;
      setSending(true);
      // One at a time, so the last choice is the last to arrive.
      sends.current = sends.current
        .then(defaultMarketSettled)
        .then(() => processSyncQueue(storage, auth, getApiBaseUrl()))
        .catch((err: unknown) => {
          console.warn("[FoodMarketContainer] send failed", err);
        })
        .then(() => {
          if (turn !== latest.current) return;
          setSending(false);
          const entry = storage.getMutationById(change);
          if (announce && (!entry || entry.status === "completed"))
            showToast(announce);
        });
    },
    [auth, showToast, storage],
  );

  // A choice made offline, now or on an earlier visit.
  useEffect(() => {
    const change = userId ? waitingMarketChange(storage, userId) : null;
    if (online && change !== null) send(change, null);
  }, [online, send, storage, userId]);

  const onChoose = (next: SupportedLocale) => {
    // Picking the one in use is still a choice while none is saved: a phone's
    // region must not replace it later.
    if (!userId || marketsOffered().length < 2 || next === saved) return;
    chooseMarket(storage, userId, next);
    reread();
    const change = waitingMarketChange(storage, userId);
    if (online && change !== null)
      send(
        change,
        next === selected
          ? null
          : t(
              next === "de-DE"
                ? "account:foodMarket.switchedGermany"
                : "account:foodMarket.switchedUk",
            ),
      );
  };

  return (
    <FoodMarketPresenter
      markets={marketsOffered()}
      selected={selected}
      onChoose={onChoose}
      waiting={
        waiting === null || (online && sending)
          ? null
          : online
            ? "notSaved"
            : "offline"
      }
      toast={toast}
      onBack={() => router.back()}
    />
  );
}
