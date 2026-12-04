import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isCoachApiError } from "../../api/coachApi";
import { COACH_NETWORK_MODE, useOnline } from "../../hooks/coachQueries";
import { clockTime, firstName } from "../../lib/people";
import { aiSummaryKey, useAiSummaryApi } from "./api";
import {
  AiSummaryView,
  type AiSummaryPlace,
  type AiSummaryState,
} from "./AiSummaryView";
import type { WeeklySummary } from "./types";

/** While another request makes the first summary, read again after this. */
export const GENERATING_REREAD_MS = 5_000;

/** The server refused: coaching ended, or this isn't the coach's client. */
const refused = (e: unknown) =>
  isCoachApiError(e) && (e.status === 403 || e.status === 404);

/** 402 no AI access, 429 daily limit / budget, 503 the AI failed. */
const unavailable = (e: unknown) =>
  isCoachApiError(e) && [402, 429, 503].includes(e.status);

/** What the query keeps after a refusal. */
const DENIED = "denied" as const;

/**
 * PER-128: the coach's AI weekly summary for one client on the web, in the
 * C3 Overview or a C8 expanded row. Both share one query, so opening a client
 * after its row shows at once. Reading it is what makes it: the server
 * generates a summary when one is due and caches it for every device
 * (PER-156), so there's no button. Offline, the last answer stays with its
 * "as of" time.
 */
export function AiSummaryContainer({
  clientId,
  clientName,
  place,
}: {
  clientId: string;
  clientName: string;
  place: AiSummaryPlace;
}) {
  const api = useAiSummaryApi();
  const online = useOnline();
  // "Updated 3h ago" is worked out from when the section opened.
  const [now] = useState(() => Date.now());
  const q = useQuery({
    queryKey: aiSummaryKey(clientId),
    // A refusal is the server's answer, so it becomes the query's data: it
    // shows at once, replaces a summary loaded before coaching ended, and
    // survives later failures that aren't refusals.
    queryFn: (): Promise<WeeklySummary | typeof DENIED> =>
      api.summary(clientId).catch((e: unknown) => {
        if (refused(e)) return DENIED;
        throw e;
      }),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
    // An AI failure, the limit or offline is the answer for now: a retry
    // would only call the AI again. Anything else is tried twice more.
    retry: (failures, e) =>
      !(unavailable(e) || (isCoachApiError(e) && e.offline)) && failures < 2,
    // Another request is making the first summary: read again shortly.
    // Not after a failed read: React Query keeps the "generating" data, and
    // each poll could call the AI again. Try again reads once more.
    refetchInterval: (query) =>
      query.state.status !== "error" &&
      query.state.data !== DENIED &&
      query.state.data?.state === "generating"
        ? GENERATING_REREAD_MS
        : false,
  });
  const offline = !online || (isCoachApiError(q.error) && q.error.offline);
  // "Generating" is no answer to show once a later read failed: show why.
  const data =
    q.data !== DENIED && q.data?.state === "generating" && q.error
      ? undefined
      : q.data;
  const state: AiSummaryState =
    data === DENIED
      ? { kind: "denied" }
      : data
        ? data.state === "firstWeek"
          ? {
              kind: "firstWeek",
              firstSummaryOn: data.firstSummaryOn ?? null,
            }
          : data.state === "generating"
            ? { kind: "generating" }
            : {
                kind: "ready",
                summary: data,
                offlineAsOf: offline ? clockTime(q.dataUpdatedAt) : null,
              }
        : q.isPending && q.fetchStatus !== "idle"
          ? { kind: "loading" }
          : unavailable(q.error)
            ? { kind: "unavailable" }
            : { kind: "error", offline };
  return (
    <AiSummaryView
      place={place}
      state={state}
      clientFirst={firstName(clientName)}
      now={now}
      onRetry={() => void q.refetch()}
      askHref={
        place === "overview" ? `/coach/clients/${clientId}/messages` : undefined
      }
    />
  );
}
