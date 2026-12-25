import type { ReactNode } from "react";
import { Link } from "react-router";
import { currentLanguage } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import type { FormResponse } from "../api/types";
import { dayAndTime, weekHeads } from "../clients/workout/model";
import type { WorkoutLink } from "../clients/workout/openClientWorkout";
import { compareRows, shortDate } from "../lib/forms";
import { REPLY_MAX } from "../lib/replyForm";
import { IconChevron } from "../ui/icons";
import { BackLink, Notice } from "../ui/parts";
import { AnswerRow } from "./AnswerRow";

export interface ReviewWorkout {
  key: string;
  name: string;
  isNext: boolean;
  link: WorkoutLink;
}

export interface CheckinReviewProps {
  clientId: string;
  clientFirst: string;
  checkInsHref: string;
  response: FormResponse;
  /** The one before it from the same form. */
  before: FormResponse | null;
  /** The client's workouts from Next on, or a line saying why there are none. */
  workouts: ReviewWorkout[] | { line: ReactNode };
  reply: string;
  replyError: string | null;
  error: string | null;
  busy: boolean;
  onReply: (text: string) => void;
  onSend: () => void;
}

/**
 * "Weekly check-in" after a name reads "Sam's weekly check-in". Only in
 * English, and never a title that starts in capitals ("PAR-Q").
 */
export function titleAfterName(title: string): string {
  return currentLanguage() === "en" && /^[A-Z][a-z]/.test(title)
    ? title[0]!.toLowerCase() + title.slice(1)
    : title;
}

/** C13i: one check-in, with the client's workouts to change beside it. */
export function CheckinReview(p: CheckinReviewProps) {
  const t = useT();
  const r = p.response;
  const heads = weekHeads(r, p.before);
  const name = p.clientFirst;
  return (
    <div className="cw-review">
      <section aria-labelledby="cw-review-h">
        <BackLink to={p.checkInsHref} label={t("webCoach:say.checkIns")} />
        <h1
          className="h1"
          id="cw-review-h"
          style={{ fontSize: 30, lineHeight: "36px" }}
        >
          {t("webCoachTools:clientWorkout.checkInTitle", {
            name,
            title: titleAfterName(r.title),
          })}
        </h1>
        <span className="sub">
          {t("webCoachTools:clientWorkout.sent", {
            time: dayAndTime(r.submittedAt),
          })}
        </span>
        <div className="cmp head">
          <span className="eb">{t("webCoach:checkins.question")}</span>
          <span className="eb">
            {heads.now
              ? t("webCoachTools:clientWorkout.thisWeek")
              : shortDate(r.submittedAt)}
          </span>
          <span className="eb">
            {!p.before
              ? t("webCoach:checkins.noEarlier")
              : heads.before
                ? t("webCoachTools:clientWorkout.lastWeek")
                : shortDate(p.before.submittedAt)}
          </span>
        </div>
        {compareRows(r, p.before).map((row) => (
          <AnswerRow key={row.q.id} row={row} clientId={p.clientId} />
        ))}
      </section>
      <div className="cw-review-side">
        <h2 className="st">
          {t("webCoachTools:clientWorkout.changeTraining", { name })}
        </h2>
        {"line" in p.workouts ? (
          p.workouts.line
        ) : (
          <>
            <span className="hint">
              {t("webCoachTools:clientWorkout.staysInView")}
            </span>
            <ul className="cw-pickw">
              {p.workouts.map((w) => (
                <li key={w.key}>
                  <Link {...w.link}>
                    <span className="n">{w.name}</span>
                    {w.isNext && (
                      <span className="hint">
                        {t("webCoach:clientProgrammes.next")}
                      </span>
                    )}
                    <IconChevron size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <form
          className="cw-reply"
          onSubmit={(e) => {
            e.preventDefault();
            p.onSend();
          }}
        >
          <label className="st" htmlFor="checkin-reply">
            {t("webCoach:checkins.yourReply")}
          </label>
          <textarea
            id="checkin-reply"
            className="fld"
            maxLength={REPLY_MAX}
            placeholder={t("webCoach:checkins.replyTo", { name })}
            value={p.reply}
            disabled={p.busy}
            aria-invalid={p.replyError !== null}
            aria-describedby={p.replyError ? "checkin-reply-err" : undefined}
            onChange={(e) => p.onReply(e.target.value)}
          />
          {p.replyError && (
            <span className="err" role="alert" id="checkin-reply-err">
              {p.replyError}
            </span>
          )}
          {p.error && <Notice tone="error">{p.error}</Notice>}
          <button
            type="submit"
            className="btn v"
            style={{ height: 46 }}
            disabled={p.busy || !p.reply.trim()}
          >
            {p.busy
              ? t("webCoach:say.sending")
              : t("webCoachTools:clientWorkout.sendReviewed")}
          </button>
        </form>
      </div>
    </div>
  );
}
