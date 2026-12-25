import { useState } from "react";
import { useLocation, useParams } from "react-router";
import { useT } from "@/lib/useT";
import type { RosterClient } from "../../api/types";
import { firstName } from "../../lib/people";
import { LoadError, Loading } from "../../ui/parts";
import { useFinishedWorkout } from "./api";
import { Asked } from "./Asked";
import { ClientGate } from "./ClientGate";
import { EditorHead } from "./ClientWorkoutEditor";
import { FinishedWorkoutView } from "./FinishedWorkout";
import {
  clientWorkoutLink,
  openedWith,
  trainingPath,
} from "./openClientWorkout";
import { isGone, refusal } from "./refusal";

/** `/coach/clients/:clientId/training/sessions/:sessionId` (PER-262, C13h). */
export function FinishedWorkoutContainer() {
  const { sessionId = "" } = useParams();
  return (
    <ClientGate>
      {(client) => (
        <Finished
          key={`${client.id}:${sessionId}`}
          client={client}
          sessionId={sessionId}
        />
      )}
    </ClientGate>
  );
}

function Finished({
  client,
  sessionId,
}: {
  client: RosterClient;
  sessionId: string;
}) {
  const t = useT();
  const location = useLocation();
  const [context] = useState(() => openedWith(location.state));
  const name = firstName(client.name);
  const training = trainingPath(client.id);
  const read = useFinishedWorkout(client.id, sessionId);
  const w = read.data;
  if (!w)
    return (
      <>
        <EditorHead
          clientFirst={name}
          trainingHref={training}
          title={context.workoutName ?? t("webCoach:say.workout")}
        />
        {read.isPending ? (
          <Loading />
        ) : (
          <LoadError
            message={
              refusal(read.error, name) ??
              (isGone(read.error)
                ? t("webCoachTools:clientWorkout.finishedGone")
                : t("webCoachTools:clientWorkout.finishedLoadFailed"))
            }
            onRetry={() => void read.refetch()}
          />
        )}
      </>
    );
  return (
    <FinishedWorkoutView
      clientFirst={name}
      trainingHref={training}
      messagesHref={`/coach/clients/${encodeURIComponent(client.id)}/messages`}
      workout={w}
      change={
        w.currentWorkoutId === null
          ? null
          : clientWorkoutLink({
              ...context,
              clientId: client.id,
              workoutId: w.currentWorkoutId,
              workoutName: w.name,
            })
      }
      strip={
        context.ask && (
          <Asked
            client={client}
            ask={context.ask}
            returnTo={context.returnTo}
          />
        )
      }
    />
  );
}
