import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import type { RosterClient } from "../../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
} from "../../hooks/coachQueries";
import { firstName } from "../../lib/people";
import { AskStrip } from "./AskStrip";
import { checkInPath, type ClientAsk } from "./openClientWorkout";

/**
 * What the client said (C13b). A check-in is read here: its answers aren't
 * in the router's state.
 */
export function Asked({
  client,
  ask,
  returnTo,
  onLeave = () => true,
}: {
  client: RosterClient;
  ask: ClientAsk;
  returnTo: string | undefined;
  onLeave?: (to: string) => boolean;
}) {
  const t = useT();
  const api = useCoachApi();
  const responses = useQuery({
    queryKey: coachKeys.responses(client.id),
    queryFn: () => api.responses(client.id),
    networkMode: COACH_NETWORK_MODE,
    enabled: ask.from === "check-in",
  });
  return (
    <AskStrip
      clientId={client.id}
      clientFirst={firstName(client.name)}
      initials={client.initials}
      ask={
        ask.from === "message"
          ? {
              from: "message",
              text: ask.text,
              at: ask.at,
              exercise: ask.exercise?.name ?? null,
            }
          : {
              from: "check-in",
              response:
                responses.data?.data.find((r) => r.id === ask.responseId) ??
                null,
            }
      }
      back={
        ask.from === "message"
          ? {
              to:
                returnTo ??
                `/coach/clients/${encodeURIComponent(client.id)}/messages`,
              label: t("webCoachTools:clientWorkout.backToChat"),
            }
          : {
              to: returnTo ?? checkInPath(client.id, ask.responseId),
              label: t("webCoachTools:clientWorkout.backToCheckIn"),
            }
      }
      onLeave={onLeave}
    />
  );
}
