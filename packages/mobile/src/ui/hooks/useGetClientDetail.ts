import { useCallback, useRef } from "react";
import { savedBeforeLanguageChange } from "@/application/languageChange";
import type { ClientDetail } from "@/domain/models/clientDetail";
import {
  useCachedResource,
  type CachedResourceState,
  type RefreshOpts,
} from "./useCachedResource";

/** Cache is considered stale after 5 minutes (matches the dashboard TTL). */
export const CLIENT_DETAIL_STALE_AFTER_MS = 5 * 60 * 1000;

export function isClientDetailStale(
  syncedAt: string | null,
  now: number,
): boolean {
  if (syncedAt === null) return true;
  const ts = new Date(syncedAt).getTime();
  if (Number.isNaN(ts)) return true;
  return now - ts > CLIENT_DETAIL_STALE_AFTER_MS;
}

/**
 * Client Detail aggregate (M8 Coach Phase 5). Cache-first from
 * `cached_client_detail` keyed `(trainer userId, clientId)`, refreshed from
 * `GET /trainers/me/clients/:clientId`. Mirrors `useGetCoachOverview` — renders
 * the cached snapshot instantly (offline-friendly) then background-refreshes
 * when stale.
 *
 * `clientId` is folded into the `read`/`write` closures so the per-client cache
 * slot is addressed by BOTH ids even though `useCachedResource` only threads
 * the authed userId.
 *
 * With no `clientId` nothing is requested: the automatic load waits for one, and
 * `refresh()` resolves `false` without touching the spinner or the error.
 */
export function useGetClientDetail(
  clientId: string | undefined,
): CachedResourceState<ClientDetail> {
  // `useCachedResource` keeps the first render's `fetcher` and `write`, so an id
  // that arrives later has to reach them through a ref.
  const idRef = useRef(clientId);
  idRef.current ||= clientId;

  const resource = useCachedResource<ClientDetail>({
    enabled: Boolean(clientId),
    exerciseNames: "server",
    read: (storage, userId) => {
      if (!clientId) return { value: null, isStale: true };
      const age = storage.getClientDetailAge(userId, clientId);
      return {
        value: storage.getCachedClientDetail(userId, clientId),
        isStale:
          isClientDetailStale(age, Date.now()) ||
          savedBeforeLanguageChange(age),
      };
    },
    // Only reached with an id: `enabled` and `refresh` both check for one.
    fetcher: (api) => api.getClientDetail(idRef.current!),
    write: (storage, userId, value) =>
      storage.cacheClientDetail(userId, idRef.current!, value),
  });

  const load = resource.refresh;
  const refresh = useCallback(
    async (opts?: RefreshOpts) => (clientId ? load(opts) : false),
    [clientId, load],
  );
  return { ...resource, refresh };
}
