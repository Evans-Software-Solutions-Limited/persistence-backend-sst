import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { COACH_NETWORK_MODE, useOnline } from "../../hooks/coachQueries";
import { firstName } from "../../lib/people";
import { IconCheck, IconClock } from "../../ui/icons";
import { FrameSection } from "../frame";
import { sectionKeys, sectionRetry, useSectionsApi } from "../sections/api";
import type { SectionState } from "../sections/parts";
import { stateLine } from "../sections/stateLine";
import type { ExpectedWeek } from "../sections/types";
import { expectedRows, type ExpectedRow } from "./lib";
import "./expected.css";

/**
 * PER-221 (C10f): "Expected this week" on the client Overview, under the AI
 * weekly summary: the Next workout against the weekly target, then each
 * form and where it stands. Words and an icon on every status, never colour
 * alone. With nothing expected the section isn't drawn (the canvas has no
 * empty state).
 */

/** The canvas's row icons (Lucide), kept beside the section. */
function RowIcon({ kind }: { kind: ExpectedRow["kind"] }) {
  return (
    <svg className="ic s18 exp-ic" viewBox="0 0 24 24" aria-hidden="true">
      {kind === "workout" ? (
        <>
          <path d="M14.4 14.4 9.6 9.6" />
          <path d="M18.66 21.49a2 2 0 1 1-2.83-2.83l-1.77 1.77a2 2 0 1 1-2.83-2.83l6.36-6.36a2 2 0 1 1 2.83 2.83l-1.77 1.77a2 2 0 1 1 2.83 2.83z" />
          <path d="M6.4 12.77a2 2 0 1 1-2.83-2.83l1.77-1.77a2 2 0 1 1-2.83-2.83l2.83-2.83a2 2 0 1 1 2.83 2.83l1.77-1.77a2 2 0 1 1 2.83 2.83z" />
        </>
      ) : (
        <>
          <rect x="8" y="2" width="8" height="4" rx="1" />
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <path d="m9 14 2 2 4-4" />
        </>
      )}
    </svg>
  );
}

export function ExpectedThisWeekView({
  state,
  clientFirst,
}: {
  state: SectionState<ExpectedWeek>;
  clientFirst: string;
}) {
  const t = useT();
  // Most clients have something expected, but not all: while loading, draw
  // nothing rather than a heading that may then disappear.
  if (
    state.kind === "loading" ||
    state.kind === "off" ||
    state.kind === "notShared"
  )
    return null;
  if (state.kind === "error") {
    const line: ReactNode = stateLine(state, {
      what: "week",
      clientFirst,
    });
    return (
      <FrameSection id="expected-week" title={t("webCoach:expected.title")}>
        {line}
      </FrameSection>
    );
  }
  const rows = expectedRows(state.data);
  if (rows.length === 0) return null;
  return (
    <FrameSection id="expected-week" title={t("webCoach:expected.title")}>
      <ul className="exp-week">
        {rows.map((r) => (
          <li key={r.key} className="row" data-kind={r.kind}>
            <RowIcon kind={r.kind} />
            <span className="tx">
              <span className="n">{r.title}</span>
              {r.line && <span className="s">{r.line}</span>}
            </span>
            <span className={`pl exp-pl ${r.status.tone}`}>
              {r.status.tone === "ok" ? (
                <IconCheck size={14} />
              ) : (
                <IconClock size={14} />
              )}
              {r.status.label}
            </span>
          </li>
        ))}
      </ul>
    </FrameSection>
  );
}

export function ExpectedThisWeekContainer({
  clientId,
  clientName,
}: {
  clientId: string;
  clientName: string;
}) {
  const api = useSectionsApi();
  const online = useOnline();
  const q = useQuery({
    queryKey: sectionKeys.expectedWeek(clientId),
    queryFn: () => api.expectedWeek(clientId),
    networkMode: COACH_NETWORK_MODE,
    retry: sectionRetry,
  });
  const state: SectionState<ExpectedWeek> =
    q.data !== undefined
      ? { kind: "ready", data: q.data }
      : q.isError || !online
        ? { kind: "error", offline: !online, retry: () => void q.refetch() }
        : { kind: "loading" };
  return (
    <ExpectedThisWeekView state={state} clientFirst={firstName(clientName)} />
  );
}
