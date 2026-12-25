import type { ReactNode } from "react";
import { useParams } from "react-router";
import { useT } from "@/lib/useT";
import type { RosterClient } from "../../api/types";
import { useRoster } from "../../hooks/coachQueries";
import { BackLink, LoadError, Loading } from "../../ui/parts";
import "../../library/library.css";
import "./clientWorkout.css";

/**
 * PER-262: a client's page without the client header and tabs (C13b, C13h,
 * C13i). Only an active client of this coach gets past it, as on the
 * client's own page.
 */
export function ClientGate({
  children,
}: {
  children: (client: RosterClient) => ReactNode;
}) {
  const t = useT();
  const { clientId = "" } = useParams();
  const roster = useRoster();
  if (roster.isPending) return <Loading />;
  const client = roster.data?.data.find(
    (c) => c.id === clientId && c.status === "active",
  );
  if (client) return children(client);
  return (
    <>
      <BackLink to="/coach/clients" label={t("webCoach:say.clients")} />
      <LoadError
        message={
          roster.data
            ? t("webCoach:clientPage.notYours")
            : t("webCoach:say.clientLoadFailed")
        }
        onRetry={() => void roster.refetch()}
      />
    </>
  );
}
