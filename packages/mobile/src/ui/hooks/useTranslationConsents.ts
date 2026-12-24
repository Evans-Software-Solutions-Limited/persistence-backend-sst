import { TRANSLATION_CONSENTS_TABLES } from "@/adapters/storage/tables";
import {
  queuedTranslationChoices,
  reconcileTranslationConsents,
} from "@/application/commands/translationConsent.command";
import type { TranslationConsent } from "@/domain/models/translationConsent";
import {
  useCachedResource,
  type CachedResourceState,
} from "./useCachedResource";

/**
 * PER-246: where translation stands with each coach or client who uses another
 * language. The last answer is kept, so it holds offline. Empty while it is
 * switched off; null until we know, and then nothing is translated.
 */
export function useTranslationConsents(
  opts: { enabled?: boolean } = {},
): CachedResourceState<TranslationConsent[]> {
  return useCachedResource<TranslationConsent[]>({
    read: (s, uid) => ({
      value: s.getCachedTranslationConsents(uid),
      isStale: true,
    }),
    fetcher: (api) => api.getTranslationConsents(),
    reconcile: reconcileTranslationConsents,
    preserveConcurrentCacheWrites: true,
    pendingWrites: queuedTranslationChoices,
    write: (s, uid, v) => s.cacheTranslationConsents(uid, v),
    tables: TRANSLATION_CONSENTS_TABLES,
    enabled: opts.enabled,
  });
}
