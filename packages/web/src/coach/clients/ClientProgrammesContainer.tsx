import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { RosterClient } from "../api/types";
import { COACH_NETWORK_MODE } from "../hooks/coachQueries";
import { firstName } from "../lib/people";
import { useLibraryApi } from "../library/api";
import { useLibraryWorkouts } from "../library/queries";
import { useClientProgrammes } from "./AssignFromClient";
import { ClientProgrammesView } from "./ClientProgrammes";
import { singleWorkouts } from "./programmes";
import { sectionKeys, sectionRetry, useSectionsApi } from "./sections/api";
import { clientWorkoutLink } from "./workout/openClientWorkout";
import { useClientWorkouts } from "./workout/api";
import { clientWorkoutRow } from "./workout/model";
import "../library/library.css";

/** The client's open single workouts, under the coach key (dropped on sign-out). */
const assignmentsKey = (clientId: string) =>
  ["coach", "client-single-workouts", clientId] as const;

/**
 * PER-140: fills the C3.1 Training tab's Programmes slot on the web. Reads
 * the client's programmes (the same reads and keys as the Overview and the
 * Library) and the client's open single workouts (`?scope=single`).
 *
 * PER-204 (K3a) adds each workout's exercise count from the coach's Library
 * workouts and the PR pill from the Last 7 days read (same key as that
 * section). Neither holds the block up: without them a row shows its length
 * and no pill. Assign is the header's flow (`onAssign`).
 */
export function ClientProgrammesContainer({
  client,
  onAssign,
}: {
  client: RosterClient;
  onAssign: () => void;
}) {
  const t = useT();
  const api = useLibraryApi();
  const sectionsApi = useSectionsApi();
  const programmes = useClientProgrammes(client.id);
  const open = useQuery({
    queryKey: assignmentsKey(client.id),
    queryFn: () => api.clientSingleWorkouts(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const workouts = useLibraryWorkouts();
  const week = useQuery({
    queryKey: sectionKeys.trainingWeek(client.id),
    queryFn: () => sectionsApi.trainingWeek(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });

  // PER-262: which ones are the client's own version. The rows open without
  // it too (the server knows any id), unless this coach was refused.
  const rows = useClientWorkouts(client.id);
  const refused = isCoachApiError(rows.error) && rows.error.status === 403;

  const status =
    programmes.status === "error" || open.isError
      ? "error"
      : programmes.status === "loading" || open.isPending
        ? "loading"
        : "ready";

  return (
    <ClientProgrammesView
      status={status}
      programmes={programmes.programmes}
      singles={singleWorkouts(open.data ?? [])}
      fallbackLine={client.programLabel ?? t("webCoach:say.noProgramme")}
      exerciseCounts={
        new Map((workouts.data ?? []).map((w) => [w.id, w.exercises.length]))
      }
      prWorkouts={
        new Set(
          (week.data?.sessions ?? [])
            .filter((s) => s.record)
            .map((s) => s.name),
        )
      }
      clientFirst={firstName(client.name)}
      openFor={(assignmentId, w) => {
        const row = clientWorkoutRow(rows.data?.workouts, assignmentId, w);
        return {
          link: refused
            ? null
            : clientWorkoutLink({
                clientId: client.id,
                workoutId: row?.workoutId ?? w.workoutId,
                workoutName: w.name,
              }),
          own: row?.version === "ongoing",
          exerciseCount: row?.exerciseCount ?? null,
        };
      }}
      onAssign={onAssign}
      onRetry={() => {
        programmes.retry();
        if (open.isError) void open.refetch();
      }}
    />
  );
}
