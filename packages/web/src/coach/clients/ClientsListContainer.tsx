import { useState } from "react";
import { useNavigate } from "react-router";
import { useT } from "@/lib/useT";
import { useRoster, useOnline } from "../hooks/coachQueries";
import { useInviteActions } from "../invite/useInviteActions";
import { clockTime, initials, lastActive } from "../lib/people";
import { summaryInviteState } from "../lib/setup";
import { LoadError, Loading } from "../ui/parts";
import { RowFactsContainer } from "./Adherence";
import { ClientsListView } from "./ClientsList";
import { RowWeekContainer } from "./RowWeek";
import {
  checkInLine,
  filterCounts,
  programmeLines,
  visibleClients,
  type ClientFilter,
  type SortDir,
} from "./roster";
import { MusclesContainer } from "../training/MusclesContainer";
import { AiSummaryContainer } from "./aiSummary/AiSummaryContainer";

export function ClientsListContainer() {
  const t = useT();
  const roster = useRoster();
  const [now] = useState(() => Date.now());
  const online = useOnline();
  const navigate = useNavigate();
  // PER-151 (C8a): one expanded row at a time.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // PER-226: search and the selected chip; PER-202: the Client sort.
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  // Resend only makes a new code; the invite page is where it is shared.
  const invite = useInviteActions(
    (id) => void navigate(`/coach/clients/invited/${id}/invite`),
  );

  if (roster.isPending) return <Loading />;
  if (!roster.data) {
    return (
      <LoadError
        message={
          online
            ? t("webCoach:clients.loadFailed")
            : t("webCoach:clients.loadOffline")
        }
        onRetry={() => roster.refetch()}
      />
    );
  }
  const all = roster.data.data;
  const active = all.filter((c) => c.status === "active");
  const nameOf = (id: string) => all.find((c) => c.id === id)?.name ?? "";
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
        active={visibleClients(active, filter, query, sortDir, now).map(
          (c) => ({
            clientId: c.id,
            name: c.name,
            initials: c.initials || initials(c.name),
            programmes: programmeLines(c),
            lastActive: lastActive(c.lastSeenAt, now),
            adherenceByArea: c.adherenceByArea,
            checkIn: checkInLine(c.checkIn, now),
          }),
        )}
        activeCount={active.length}
        seatLimit={roster.data.seatLimit ?? null}
        busyId={invite.busyId}
        error={invite.error}
        offlineAsOf={online ? null : clockTime(roster.dataUpdatedAt)}
        onResend={(id) => {
          void invite.issue(id);
        }}
        query={query}
        onQuery={setQuery}
        filter={filter}
        onFilter={setFilter}
        counts={filterCounts(active, now)}
        sortDir={sortDir}
        onSort={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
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
              clientName={nameOf(id)}
              place="row"
            />
          ),
          // PER-142: the small Worked map, top muscles and "+N more".
          muscles: (
            <MusclesContainer
              clientId={id}
              clientName={nameOf(id)}
              place="row"
            />
          ),
          // PER-202: THIS WEEK's day circles, read only for the open row.
          thisWeek: <RowWeekContainer clientId={id} />,
          // PER-127: Next session and Weight, read only for the open row.
          facts: <RowFactsContainer clientId={id} />,
        })}
      />
      {invite.dialog}
    </>
  );
}
