/**
 * PER-128: the coach's AI weekly summary for one client, from
 * `GET /trainers/me/clients/:clientId/ai-summary` (PER-156). The server makes
 * the summary when a client is read and caches it per coach and client, so
 * every device sees the same one; the phone keeps its last read for offline.
 * The backend emits camelCase, so the wire shape is the domain shape
 * (microservices/core `trainers/services/weeklySummaryRead.ts`).
 */

/** The areas a summary line can be about (PER-115). */
export type WeeklySummaryArea =
  | "training"
  | "calories"
  | "checkIns"
  | "mealPlan";

/** A line's dot: green "good", amber "worth a look", violet "info". */
export type WeeklySummaryStatus = "good" | "check" | "info";

export type WeeklySummaryLine = {
  area: WeeklySummaryArea;
  status: WeeklySummaryStatus;
  text: string;
};

export type CoachWeeklySummary = {
  /**
   * 'firstWeek': too early, see `firstSummaryOn`. 'generating': another
   * request is making the first summary; read again shortly.
   */
  state: "ready" | "firstWeek" | "generating";
  /** Client-local YYYY-MM-DD of the first summary; only in the first week. */
  firstSummaryOn?: string;
  /** The 1.2.0 paragraph; the only text on rows cached before PER-115. */
  summary: string | null;
  /** The concluded client-local day the summary covers (YYYY-MM-DD). */
  coversDate: string | null;
  generatedAt: string | null;
  canManualRefresh: boolean;
  headline: string | null;
  /** Areas without data are left out by the server. */
  areas: WeeklySummaryLine[];
  ask: string | null;
  weekOfProgramme: { week: number; of: number | null } | null;
  /** The cached summary while a newer one is being made. */
  refreshing: boolean;
  /** Phone-side: when this copy was read, for the offline "as of" line. */
  readAt?: string;
};
