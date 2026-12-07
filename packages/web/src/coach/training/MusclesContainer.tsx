import { useQuery } from "@tanstack/react-query";
import { isCoachApiError } from "../api/coachApi";
import { COACH_NETWORK_MODE, useOnline } from "../hooks/coachQueries";
import { clockTime, firstName } from "../lib/people";
import { isNotShared } from "../lib/sharing";
import { trainingKey, useTrainingApi } from "./api";
import {
  MusclesView,
  type MusclesPlace,
  type MusclesState,
} from "./MusclesView";
import type { TrainingReview } from "./types";

/** The server refused: coaching ended, or this isn't the coach's client. */
const refused = (e: unknown) =>
  isCoachApiError(e) && (e.status === 403 || e.status === 404);

/** What the query keeps after a refusal. */
const DENIED = "denied" as const;
/** PER-225: the client hasn't shared Workouts with this coach (PER-212). */
const NOT_SHARED = "notShared" as const;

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
    // A refusal is the server's answer, so it becomes the query's data: it
    // shows at once (no retries), replaces a week loaded before coaching
    // ended, and survives later failures that aren't refusals (React Query
    // keeps `data` when a refetch fails). A later success replaces it.
    queryFn: (): Promise<TrainingReview | typeof DENIED | typeof NOT_SHARED> =>
      api.review(clientId).catch((e: unknown) => {
        if (isNotShared(e)) return NOT_SHARED;
        if (refused(e)) return DENIED;
        throw e;
      }),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 60_000,
  });
  const offline = !online || (isCoachApiError(q.error) && q.error.offline);
  const state: MusclesState =
    q.data === DENIED
      ? { kind: "denied" }
      : q.data === NOT_SHARED
        ? { kind: "notShared" }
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
      onRetry={() => void q.refetch()}
    />
  );
}
