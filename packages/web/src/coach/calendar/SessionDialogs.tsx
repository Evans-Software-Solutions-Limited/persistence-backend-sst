import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { Dialog, Notice } from "../ui/parts";
import {
  clientsLabel,
  clock,
  kindLabel,
  lengthLabel,
  longDay,
  reminderLabel,
  sessionTitle,
  statusLabel,
  type FormsDueGroup,
} from "./lib";
import type { CoachSession, SessionScope } from "./types";

/**
 * A session's details on the calendar (C4a): when, where, who and how
 * they answered, with Edit and Cancel. A repeating session asks whether to
 * cancel just this one or this and the later ones.
 */
export function SessionDialog({
  session,
  now,
  confirmCancel,
  busy,
  error,
  onEdit,
  onAskCancel,
  onKeep,
  onCancel,
  onClose,
}: {
  session: CoachSession;
  now: Date;
  confirmCancel: boolean;
  busy: boolean;
  error: string | null;
  onEdit: () => void;
  onAskCancel: () => void;
  onKeep: () => void;
  onCancel: (scope: SessionScope) => void;
  onClose: () => void;
}) {
  const t = useT();
  const start = new Date(session.startsAt);
  const end = new Date(session.endsAt);
  const cancelled = !!session.cancelledAt;
  const started = start.getTime() <= now.getTime();
  return (
    <Dialog title={sessionTitle(session)} onClose={onClose}>
      <dl className="cal-facts">
        <Fact
          label={t("webCoach:calendar.kind")}
          value={kindLabel(session.kind)}
        />
        <Fact
          label={t("webCoach:calendar.when")}
          value={`${longDay(start)} · ${clock(start)}–${clock(end)} (${lengthLabel(session.durationMin)})`}
        />
        {session.location && (
          <Fact label={t("webCoach:calendar.where")} value={session.location} />
        )}
        {session.videoUrl && (
          <div>
            <dt>{t("webCoach:calendar.videoLink")}</dt>
            <dd>
              <a href={session.videoUrl} target="_blank" rel="noreferrer">
                {session.videoUrl}
              </a>
            </dd>
          </div>
        )}
        {session.workout && (
          <Fact
            label={t("webCoach:say.workout")}
            value={session.workout.name}
          />
        )}
        {session.seriesId && (
          <Fact
            label={t("webCoach:calendar.repeats")}
            value={t("webCoach:calendar.weekly")}
          />
        )}
        {session.kind !== "own_training" && (
          <Fact
            label={t("webCoach:calendar.reminder")}
            value={
              session.reminderMinutes
                ? t("webCoach:calendar.before", {
                    time: reminderLabel(session.reminderMinutes),
                  })
                : t("webCoach:calendar.none")
            }
          />
        )}
        {session.notes && (
          <Fact label={t("webCoach:say.notes")} value={session.notes} />
        )}
      </dl>
      {session.attendees.length > 0 && (
        <ul className="cal-people" aria-label={t("webCoach:calendar.booked")}>
          {session.attendees.map((a) => (
            <li key={a.relationshipId}>
              <Link to={`/coach/clients/${a.clientId}/check-ins`}>
                {a.name}
              </Link>
              <span className={`cal-status ${a.status}`}>
                {statusLabel(a.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {cancelled && (
        <Notice tone="info">{t("webCoach:calendar.wasCancelled")}</Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {!cancelled && !started && !confirmCancel && (
        <div className="cal-actions">
          <button type="button" className="btn v sm" onClick={onEdit}>
            {t("webCoach:calendar.edit")}
          </button>
          <button type="button" className="btn ghost sm" onClick={onAskCancel}>
            {t("webCoach:calendar.cancelSession")}
          </button>
        </div>
      )}
      {!cancelled && !started && confirmCancel && (
        <div
          className="cal-confirm"
          role="group"
          aria-label={t("webCoach:calendar.cancelSession")}
        >
          <p className="sub">
            {session.attendees.length > 0
              ? t("webCoach:calendar.clientsTold")
              : t("webCoach:calendar.comesOff")}
          </p>
          <div className="cal-actions">
            <button
              type="button"
              className="btn dang sm"
              disabled={busy}
              onClick={() => onCancel("this")}
            >
              {session.seriesId
                ? t("webCoach:calendar.cancelThisOne")
                : t("webCoach:calendar.cancelSession")}
            </button>
            {session.seriesId && (
              <button
                type="button"
                className="btn dang sm"
                disabled={busy}
                onClick={() => onCancel("series")}
              >
                {t("webCoach:calendar.cancelLater")}
              </button>
            )}
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={onKeep}
            >
              {t("webCoach:calendar.keep")}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Who a form is due from on one day; each opens their Check-ins tab. */
export function FormsDueDialog({
  group,
  onClose,
}: {
  group: FormsDueGroup;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog
      title={t("webCoach:calendar.formDue", { name: group.formTitle })}
      onClose={onClose}
    >
      <p className="sub">
        {longDay(group.dueAt)} · {clientsLabel(group.items.length)}
        {group.late > 0
          ? ` · ${t("webCoach:calendar.late", { count: group.late })}`
          : ""}
      </p>
      <ul className="cal-people" aria-label={t("webCoach:calendar.dueFrom")}>
        {group.items.map((f) => (
          <li key={f.requestId}>
            <Link to={`/coach/clients/${f.client.id}/check-ins`}>
              {f.client.name}
            </Link>
            <span className={`cal-status ${f.late ? "declined" : "invited"}`}>
              {f.late
                ? t("webCoach:calendar.isLate")
                : t("webCoach:calendar.dueAt", {
                    time: clock(new Date(f.dueAt)),
                  })}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
