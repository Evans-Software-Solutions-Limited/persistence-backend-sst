import { useState } from "react";
import { useNavigate } from "react-router";
import { useRoster, useOnline } from "../hooks/coachQueries";
import { useInviteActions } from "../invite/useInviteActions";
import { clockTime, initials, lastActive } from "../lib/people";
import { summaryInviteState } from "../lib/setup";
import { LoadError, Loading } from "../ui/parts";
import { RowFactsContainer, RowThisWeek } from "./Adherence";
import { ClientsListView } from "./ClientsList";
import { MusclesContainer } from "../training/MusclesContainer";
import { AiSummaryContainer } from "./aiSummary/AiSummaryContainer";

export function ClientsListContainer() {
  const roster = useRoster();
  const [now] = useState(() => Date.now());
  const online = useOnline();
  const navigate = useNavigate();
  // PER-151 (C8a): one expanded row at a time.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Resend only makes a new code; the invite page is where it is shared.
  const invite = useInviteActions(
    (id) => void navigate(`/coach/clients/invited/${id}/invite`),
  );

  if (roster.isPending) return <Loading />;
  const active = roster.data?.data.filter((c) => c.status === "active") ?? [];
  if (!roster.data) {
    return (
      <LoadError
        message={
          online
            ? "We couldn't load your clients."
            : "You're offline. Your clients load when you're back online."
        }
        onRetry={() => roster.refetch()}
      />
    );
  }
  return (
    <>
      <ClientsListView
        invited={roster.data.invited.map((p) => ({
          profileId: p.profileId,
          name: p.displayName,
          initials: initials(p.displayName),
          goal: p.goal,
          state: summaryInviteState(p.inviteStatus, p.inviteExpiresAt, now),
        }))}
        active={active.map((c) => ({
          clientId: c.id,
          name: c.name,
          initials: c.initials || initials(c.name),
          programLabel: c.programLabel,
          lastActive: lastActive(c.lastSeenAt, now),
          adherenceByArea: c.adherenceByArea,
        }))}
        busyId={invite.busyId}
        error={invite.error}
        offlineAsOf={online ? null : clockTime(roster.dataUpdatedAt)}
        onResend={(id) => {
          void invite.issue(id);
        }}
        expandedId={expandedId}
        onToggleExpand={(id) =>
          setExpandedId((open) => (open === id ? null : id))
        }
        onOpen={(id) => void navigate(`/coach/clients/${id}`)}
        rowSlots={(id) => ({
          // PER-128: the AI weekly summary, made and cached on read.
          aiSummary: (
            <AiSummaryContainer
              clientId={id}
              clientName={roster.data.data.find((c) => c.id === id)?.name ?? ""}
              place="row"
            />
          ),
          // PER-142: the small Worked map, top muscles and "+N more".
          muscles: (
            <MusclesContainer
              clientId={id}
              clientName={roster.data.data.find((c) => c.id === id)?.name ?? ""}
              place="row"
            />
          ),
          // PER-127: This week from the roster; Next session and Weight read
          // only for the open row.
          thisWeek: (
            <RowThisWeek
              byArea={active.find((c) => c.id === id)?.adherenceByArea}
            />
          ),
          facts: <RowFactsContainer clientId={id} />,
        })}
      />
      {invite.dialog}
    </>
  );
}
