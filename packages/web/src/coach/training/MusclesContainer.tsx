import { useQuery } from "@tanstack/react-query";
import { isCoachApiError } from "../api/coachApi";
import { COACH_NETWORK_MODE, useOnline } from "../hooks/coachQueries";
import { clockTime, firstName } from "../lib/people";
import { trainingKey, useTrainingApi } from "./api";
import {
  MusclesView,
  type MusclesPlace,
  type MusclesState,
} from "./MusclesView";

/** The server refused: coaching ended, or this isn't the coach's client. */
const refused = (e: unknown) =>
  isCoachApiError(e) && (e.status === 403 || e.status === 404);

/**
 * PER-142: reads the client's training review (`?window=7d`) for one muscle
 * section: the C3 Overview, the C3.1 Training tab or a C8 expanded row. All
 * three share one query, so opening a client after its row shows at once.
 * Offline, the last answer stays with its "as of" time.
 */
export function MusclesContainer({
  clientId,
  clientName,
  place,
}: {
  clientId: string;
  clientName: string;
  place: MusclesPlace;
}) {
  const api = useTrainingApi();
  const online = useOnline();
  const q = useQuery({
    queryKey: trainingKey(clientId),
    queryFn: () => api.review(clientId),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
    // A refusal is the server's answer: show it at once, never retry it.
    retry: (failures, e) => !refused(e) && failures < 3,
  });
  const offline = !online || (isCoachApiError(q.error) && q.error.offline);
  // A refusal replaces anything shown, even a week loaded before coaching
  // ended (React Query keeps `data` when a refetch fails).
  const state: MusclesState = refused(q.error)
    ? { kind: "denied" }
    : q.data
      ? {
          kind: "ready",
          review: q.data,
          offlineAsOf: offline ? clockTime(q.dataUpdatedAt) : null,
        }
      : q.isPending
        ? { kind: "loading" }
        : { kind: "error", offline };
  return (
    <MusclesView
      place={place}
      state={state}
      clientFirst={firstName(clientName)}
      trainingHref={
        place === "overview" ? `/coach/clients/${clientId}/training` : undefined
      }
      onRetry={() => void q.refetch()}
    />
  );
}
