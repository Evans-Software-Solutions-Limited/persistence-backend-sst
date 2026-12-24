import { useEffect, useRef } from "react";
import {
  weeklySummaryView,
  type WeeklySummaryView,
} from "@/domain/services/coachWeeklySummary.service";
import { firstNameOf } from "@/ui/containers/coachPhotos/coachPhotoViews";
import { useCoachClientWeeklySummary } from "@/ui/hooks/useCoachClientSections";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  ClientWeeklySummaryPresenter,
  type WeeklySummaryPlace,
} from "@/ui/presenters/coach/ClientWeeklySummaryPresenter";
import { useLanguage } from "@/ui/hooks/useT";

/** While another request makes the first summary, read again after this. */
export const GENERATING_REREAD_MS = 5_000;

/**
 * PER-128: the coach's AI weekly summary for one client, as the section's
 * view. Reading it is what makes it: the server generates a summary when one
 * is due and caches it for every device (PER-156), so there's no button.
 * Shows the last saved copy at once (offline with its "as of" time), reads
 * again on open and on every `refreshKey` bump (pull-to-refresh, re-focus, a
 * sheet's save). A refusal drops the saved copy.
 *
 * PER-190: a hook, so Client Detail can also tell the client's first week
 * (C10n) from the same read.
 */
export function useWeeklySummaryView(
  clientId: string,
  refreshKey?: number,
): { view: WeeklySummaryView; retry: () => void } {
  useLanguage(); // The services below give text in it.
  const online = useOnlineStatus();
  const summary = useCoachClientWeeklySummary(clientId);
  const { refresh } = summary;

  // Read again on a refresh-key bump, not on the first render (the mount
  // read already ran). A failed re-read keeps the saved copy.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void refresh({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  // Another device is making the first summary: read again shortly.
  const generating = summary.data?.state === "generating";
  useEffect(() => {
    if (!generating) return;
    const timer = setTimeout(
      () => void refresh({ silent: true }),
      GENERATING_REREAD_MS,
    );
    return () => clearTimeout(timer);
  }, [generating, refresh, summary.data]);

  return {
    view: weeklySummaryView({
      data: summary.data,
      error: summary.error,
      online,
      now: Date.now(),
    }),
    retry: () => void refresh(),
  };
}

/** The summary in the C3 Overview or a C8 expanded client row. */
export function ClientWeeklySummaryContainer(p: {
  clientId: string;
  clientName: string | null;
  place: WeeklySummaryPlace;
  /** Bumped by the page's refresh paths; each bump reads again. */
  refreshKey?: number;
  /** PER-190: the Overview's "Ask Sam" opens the message thread. */
  onAsk?: () => void;
}) {
  const { view, retry } = useWeeklySummaryView(p.clientId, p.refreshKey);
  return (
    <ClientWeeklySummaryPresenter
      place={p.place}
      view={view}
      clientFirst={firstNameOf(p.clientName)}
      onRetry={retry}
      onAsk={p.onAsk}
    />
  );
}
