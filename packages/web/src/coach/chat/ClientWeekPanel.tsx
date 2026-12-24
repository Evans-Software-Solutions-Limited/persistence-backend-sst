import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import type { RosterClient } from "../api/types";
import { useCalendarApi } from "../calendar/api";
import { NEXT_SESSION_DAYS } from "../clients/Adherence";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
} from "../hooks/coachQueries";
import { nextSession } from "../lib/adherence";
import { firstName } from "./chatModel";
import {
  couldNotLoad,
  latestCheckIn,
  weekRows,
  weekSessionLine,
  type WeekRow,
} from "./clientWeek";
import { useTranslatedText } from "../ui/useTranslatedText";
import { useMinuteClock } from "./useMinuteClock";

function WeekLine({ row: r, clientId }: { row: WeekRow; clientId: string }) {
  const { texts, line } = useTranslatedText(
    [{ original: r.value, translation: r.translation, typed: r.typed }],
    clientId,
    "under end ruled",
  );
  return (
    <>
      <div className={line ? "kv translated" : "kv"}>
        <span title={r.label}>{r.label}</span>
        <b className="mono" data-tone={r.tone ?? undefined}>
          {texts[0]}
        </b>
      </div>
      {line}
    </>
  );
}

/** "Priya this week" (C6a right, above "Shared in this chat"). */
export function ClientWeekPanel({
  clientId,
  name,
  rows,
}: {
  clientId: string;
  name: string;
  rows: readonly WeekRow[];
}) {
  const t = useT();
  const title = t("webCoachTools:chat.thisWeek", { name: firstName(name) });
  return (
    <section className="chat-week" aria-label={title}>
      <p className="eb">{title}</p>
      {rows.map((r) => (
        <WeekLine
          key={`${r.key}-${r.translation?.id}`}
          row={r}
          clientId={clientId}
        />
      ))}
    </section>
  );
}

/**
 * Reads for the panel. The roster is already loaded by Messages; the
 * calendar read is the coach's next four weeks, shared with the Clients
 * table (one read for every thread); the check-ins read is the client's
 * own, shared with their Check-ins tab. A failed check-ins read only drops
 * the notes rows. The clock ticks each minute, and Messages remounts the
 * panel when the thread changes, so "Next" and "Sent today" stay current.
 */
export function ClientWeekPanelContainer({ client }: { client: RosterClient }) {
  useT(); // The rows are worded here, so they follow a language change.
  const api = useCoachApi();
  const calendar = useCalendarApi();
  const now = useMinuteClock();
  const sessions = useQuery({
    queryKey: coachKeys.nextSessions,
    queryFn: () => {
      const from = new Date();
      const to = new Date(from.getTime() + NEXT_SESSION_DAYS * 86_400_000);
      return calendar.range(from.toISOString(), to.toISOString());
    },
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const responses = useQuery({
    queryKey: coachKeys.responses(client.id),
    queryFn: () => api.responses(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  let next: string | null | undefined;
  if (sessions.data) {
    const s = nextSession(sessions.data.sessions, client.id, now);
    next = s ? weekSessionLine(s) : null;
  } else if (sessions.isError) {
    next = couldNotLoad();
  }
  return (
    <ClientWeekPanel
      clientId={client.id}
      name={client.name}
      rows={weekRows(
        client,
        next,
        latestCheckIn(responses.data?.data, now),
        now,
      )}
    />
  );
}
