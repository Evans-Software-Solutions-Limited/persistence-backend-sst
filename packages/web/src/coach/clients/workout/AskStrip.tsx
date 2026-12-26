import { Link } from "react-router";
import { useT } from "@/lib/useT";
import type { FormResponse } from "../../api/types";
import { compareRows } from "../../lib/forms";
import { Avatar } from "../../ui/parts";
import { useTranslatedText } from "../../ui/useTranslatedText";
import { askedAt, dayAndTime } from "./model";
import { leaveOnClick } from "./useLeaveGuard";

export interface AskStripProps {
  clientId: string;
  clientFirst: string;
  initials: string;
  ask:
    | { from: "message"; text: string; at: string; exercise: string | null }
    | { from: "check-in"; response: FormResponse | null };
  back: { to: string; label: string };
  /** Called before leaving; returns false to stay (S4). */
  onLeave: (to: string) => boolean;
}

/**
 * What the client said, in view while the coach edits (C13b): their message,
 * or the check-in the workout was opened from (C13i).
 */
export function AskStrip(p: AskStripProps) {
  const t = useT();
  const { ask } = p;
  const answers =
    ask.from === "check-in" && ask.response
      ? compareRows(ask.response, null).filter((r) => r.now)
      : [];
  return (
    <section
      className="cw-ask"
      aria-label={
        ask.from === "message"
          ? t("webCoachTools:clientWorkout.asked", {
              name: p.clientFirst,
              time: askedAt(ask.at),
            })
          : t("webCoach:say.checkIn")
      }
    >
      <Avatar initials={p.initials} size={34} />
      <div className="cw-ask-tx">
        {ask.from === "message" ? (
          <>
            <span className="hint">
              {ask.exercise
                ? t("webCoachTools:clientWorkout.askedAbout", {
                    name: p.clientFirst,
                    exercise: ask.exercise,
                    time: askedAt(ask.at),
                  })
                : t("webCoachTools:clientWorkout.asked", {
                    name: p.clientFirst,
                    time: askedAt(ask.at),
                  })}
            </span>
            <p className="cw-ask-q">
              {t("webCoachTools:clientWorkout.quote", { text: ask.text })}
            </p>
          </>
        ) : (
          <>
            <span className="hint">
              {ask.response
                ? t("webCoachTools:clientWorkout.checkInSent", {
                    title: ask.response.title,
                    time: dayAndTime(ask.response.submittedAt),
                  })
                : t("webCoach:say.checkIn")}
            </span>
            {answers.length > 0 && (
              <dl className="cw-ask-list">
                {answers.map((row) => (
                  <Answer key={row.q.id} row={row} clientId={p.clientId} />
                ))}
              </dl>
            )}
          </>
        )}
      </div>
      <Link
        className="lk"
        to={p.back.to}
        onClick={leaveOnClick(() => p.onLeave(p.back.to))}
      >
        {p.back.label}
      </Link>
    </section>
  );
}

function Answer({
  row,
  clientId,
}: {
  row: ReturnType<typeof compareRows>[number];
  clientId: string;
}) {
  const { texts, line } = useTranslatedText(
    [
      {
        original: row.now,
        translation: row.nowTranslation,
        typed: row.nowTyped,
      },
    ],
    clientId,
  );
  return (
    <div>
      <dt>{row.q.prompt}</dt>
      <dd>
        {texts[0]}
        {line}
      </dd>
    </div>
  );
}
