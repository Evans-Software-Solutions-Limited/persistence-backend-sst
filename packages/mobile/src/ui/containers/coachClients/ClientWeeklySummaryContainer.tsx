import { useEffect, useRef } from "react";
import { weeklySummaryView } from "@/domain/services/coachWeeklySummary.service";
import { firstNameOf } from "@/ui/containers/coachPhotos/coachPhotoViews";
import { useCoachClientWeeklySummary } from "@/ui/hooks/useCoachClientSections";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  ClientWeeklySummaryPresenter,
  type WeeklySummaryPlace,
} from "@/ui/presenters/coach/ClientWeeklySummaryPresenter";

/** While another request makes the first summary, read again after this. */
export const GENERATING_REREAD_MS = 5_000;

/**
 * PER-128: the coach's AI weekly summary for one client on iPhone, in the C3
 * Overview or a C8 expanded row. Reading it is what makes it: the server
 * generates a summary when one is due and caches it for every device
 * (PER-156), so there's no button. Shows the last saved copy at once
 * (offline with its "as of" time), reads again on open and on every
 * `refreshKey` bump (pull-to-refresh, re-focus, a sheet's save). A refusal
 * drops the saved copy.
 */
export function ClientWeeklySummaryContainer(p: {
  clientId: string;
  clientName: string | null;
  place: WeeklySummaryPlace;
  /** Bumped by the page's refresh paths; each bump reads again. */
  refreshKey?: number;
}) {
  const online = useOnlineStatus();
  const summary = useCoachClientWeeklySummary(p.clientId);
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
  }, [p.refreshKey]);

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

  return (
    <ClientWeeklySummaryPresenter
      place={p.place}
      view={weeklySummaryView({
        data: summary.data,
        error: summary.error,
        online,
        now: Date.now(),
      })}
      clientFirst={firstNameOf(p.clientName)}
      onRetry={() => void refresh()}
    />
  );
}
