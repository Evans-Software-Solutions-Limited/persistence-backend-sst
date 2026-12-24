import { useEffect, useState } from "react";
import type { ClientDetailNote } from "@/domain/models/clientDetail";
import type { CoachNoteEntry } from "@/domain/models/coachClientNotes";
import {
  bodyHero,
  measureRows,
} from "@/domain/services/coachClientBody.service";
import {
  filterNotes,
  noteCounts,
  privateNotesTimeline,
  type NoteFilter,
} from "@/domain/services/coachClientNotes.service";
import type { WeightUnit } from "@/shared/utils/units";
import type { ApiError } from "@/shared/errors";
import {
  useCoachClientBodyTrend,
  useCoachClientMeasurements,
  useCoachClientNotesTimeline,
  type ClientReadState,
} from "@/ui/hooks/useCoachClientBodyNotes";
import {
  ClientBodyTabPresenter,
  type BodyPart,
} from "@/ui/presenters/coach/ClientBodyTabPresenter";
import { ClientNotesTabPresenter } from "@/ui/presenters/coach/ClientNotesTabPresenter";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * PER-213: the coach's iPhone client Body (C3.5b) and Notes (C3.8b) tabs.
 * Both read on open and again when `refreshKey` changes (pull to refresh,
 * returning from Log weight, a note or brief saved).
 */

const refusedBy = (e: ApiError | null) => e?.status === 403;

/** A read's state for the presenter, through `shape` when ready. */
function partOf<T, V>(r: ClientReadState<T>, shape: (d: T) => V): BodyPart<V> {
  if (r.data !== null) return { kind: "ready", data: shape(r.data) };
  if (r.error) return { kind: "error", onRetry: () => void r.refresh() };
  return { kind: "loading" };
}

/**
 * C3.5b. The hero and line read the 90-day body trend (the client's days);
 * the table reads the measurement list (its Start is the oldest of the last
 * 100). Both are existing coach reads, gated by an active relationship.
 * "Log weight for Sam" opens the existing Log weight screen, in the first
 * week too.
 */
export function ClientBodyContainer(p: {
  clientId: string;
  clientFirst: string;
  weightUnit: WeightUnit;
  goal: { targetKg: number | null; targetDate: string | null };
  refreshKey: number;
  onLogWeight: () => void;
  /** PER-193: Weight and body isn't shared with this coach (PER-212). */
  notShared?: boolean;
}) {
  useLanguage(); // The services below give text in it.
  const trend = useCoachClientBodyTrend(p.clientId, p.refreshKey);
  const measurements = useCoachClientMeasurements(p.clientId, p.refreshKey);
  // A few dozen points at most: worked out on each render.
  const hero = partOf(trend, (d) => bodyHero(d, p.goal, p.weightUnit));
  const rows = partOf(measurements, (d) => measureRows(d, p.weightUnit));
  return (
    <ClientBodyTabPresenter
      clientFirst={p.clientFirst}
      hero={hero}
      rows={rows}
      refused={refusedBy(trend.error) || refusedBy(measurements.error)}
      notShared={p.notShared ?? false}
      onLogWeight={p.onLogWeight}
    />
  );
}

/**
 * C3.8b. The coach's own notes timeline (private notes, briefs sent,
 * session notes). If it can't be read (offline, or a server without the
 * route), the private notes the client aggregate already holds show, with
 * a line saying so.
 */
export function ClientNotesContainer(p: {
  clientId: string;
  clientFirst: string;
  /** The aggregate's private notes, or null before it lands. */
  privateNotes: readonly ClientDetailNote[] | null;
  refreshKey: number;
  onEditPrivate: (entry: CoachNoteEntry) => void;
  /** Told whether the server refused the read (403), so the screen can
   * hide the pinned Add note and Send brief, as Body hides Log weight. */
  onRefusedChange?: (refused: boolean) => void;
}) {
  useLanguage(); // The services below give text in it.
  const timeline = useCoachClientNotesTimeline(p.clientId, p.refreshKey);
  const [filter, setFilter] = useState<NoteFilter>("all");
  const refused = refusedBy(timeline.error);
  const { onRefusedChange } = p;
  useEffect(() => {
    onRefusedChange?.(refused);
  }, [onRefusedChange, refused]);
  const fallback =
    timeline.data === null && timeline.error && !refused && p.privateNotes
      ? privateNotesTimeline(p.privateNotes)
      : null;
  const all = timeline.data?.entries ?? fallback;
  const retry = () => void timeline.refresh();
  return (
    <ClientNotesTabPresenter
      clientFirst={p.clientFirst}
      entries={all ? filterNotes(all, filter) : null}
      counts={noteCounts(all ?? [])}
      filter={filter}
      onFilter={setFilter}
      partial={fallback ? { onRetry: retry } : null}
      error={timeline.error && !fallback ? { onRetry: retry } : null}
      refused={refused}
      onEditPrivate={p.onEditPrivate}
    />
  );
}
