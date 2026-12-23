import { useId } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { IconChat, IconClock } from "../../ui/icons";
import {
  STATUS_KEYS,
  firstSummaryDay,
  summaryAge,
  summaryLines,
  summaryRange,
} from "./lib";
import type { WeeklySummary } from "./types";

/**
 * PER-128: the coach's AI weekly summary on the web. Pure.
 *
 * - `overview` (C3 Overview slot): the C10f section header, "AI weekly
 *   summary · 21–27 Oct" with "Week 6 of 12 · updated 3h ago", then the C3a
 *   grid: the headline, one line per area with its dot, "Worth a check-in:".
 * - `row` (C8a expanded client row): the same grid under the violet
 *   eyebrow with "Updated 3h ago".
 *
 * PER-203 (K2a): on the Overview the title is violet with "Updated 3h ago",
 * the area labels are sentence case, and "Worth a check-in:" ends with "Ask
 * Sam", which opens the message thread with the client.
 *
 * No Generate or Regenerate button: the server makes the summary when the
 * client is read (Brad, 29 Nov; PER-156).
 */

export type AiSummaryPlace = "overview" | "row";

export type AiSummaryState =
  | { kind: "loading" }
  | { kind: "generating" }
  | { kind: "firstWeek"; firstSummaryOn: string | null }
  /** A summary was due but there was nothing to make it from. */
  | { kind: "empty" }
  /** No AI access, the daily limit, or the AI failed, with nothing to show. */
  | { kind: "unavailable" }
  /** The server refused (403 / 404): nothing is shown, kept or not. */
  | { kind: "denied" }
  | { kind: "error"; offline: boolean }
  | { kind: "ready"; summary: WeeklySummary; offlineAsOf: string | null };

export function AiSummaryView({
  place,
  state,
  clientFirst,
  now,
  onRetry,
  askHref,
}: {
  place: AiSummaryPlace;
  state: AiSummaryState;
  clientFirst: string;
  /** Epoch ms for "updated 3h ago". */
  now: number;
  onRetry: () => void;
  /** PER-203: "Ask Sam" opens this (the client's Messages tab). */
  askHref?: string;
}) {
  const t = useT();
  const headingId = useId();
  const s = state.kind === "ready" ? state.summary : null;
  const headline = s ? (s.headline ?? s.summary) : null;
  const range = headline && s ? summaryRange(s.coversDate) : null;
  const name = t("webCoach:aiSummary.title");
  const title = range
    ? t("webCoach:aiSummary.titleRange", { title: name, range })
    : name;
  const age = headline && s ? summaryAge(s.generatedAt, now) : null;

  const header =
    place === "row" ? (
      <div className="ai-sum-head">
        <Sparkle />
        <h2 id={headingId} className="eb ai-sum-eb">
          {title}
        </h2>
        {age && (
          <span className="ai-sum-meta">
            {t("webCoach:aiSummary.updated", { age })}
          </span>
        )}
      </div>
    ) : (
      <div className="ai-sum-head">
        <h2 id={headingId} className="ai-sum-title">
          {title}
        </h2>
        {age && (
          <span className="ai-sum-meta">
            {t("webCoach:aiSummary.updated", { age })}
          </span>
        )}
      </div>
    );

  return (
    <section
      className={place === "row" ? "ai-sum ai-sum-row" : "sec-block ai-sum"}
      aria-labelledby={headingId}
      data-slot={place === "row" ? "row-ai-summary" : "ai-summary"}
    >
      {header}
      <Body
        state={state}
        headline={headline}
        clientFirst={clientFirst}
        onRetry={onRetry}
        askHref={place === "overview" ? askHref : undefined}
      />
    </section>
  );
}

function Body({
  state,
  headline,
  clientFirst,
  onRetry,
  askHref,
}: {
  state: AiSummaryState;
  headline: string | null;
  clientFirst: string;
  onRetry: () => void;
  askHref?: string;
}) {
  const t = useT();
  const retry = (
    <button type="button" className="lk" onClick={onRetry}>
      {t("common:tryAgain")}
    </button>
  );
  switch (state.kind) {
    case "loading":
      return (
        <div className="ai-sum-skel" aria-busy="true">
          <span className="sr-only">{t("common:loadingEllipsis")}</span>
          <Bars />
        </div>
      );
    case "generating":
      return (
        <div className="ai-sum-skel" aria-busy="true">
          <span className="ai-sum-gen">
            {t("webCoach:aiSummary.generating")}
          </span>
          <Bars />
        </div>
      );
    case "firstWeek": {
      const day = firstSummaryDay(state.firstSummaryOn ?? undefined);
      return (
        <p className="ai-sum-first" data-state="first-week">
          <span className="violet" aria-hidden="true">
            <IconClock size={16} />
          </span>
          <span>
            {t("webCoach:aiSummary.firstWeek")}
            {day && (
              <>
                {" "}
                {t("webCoach:aiSummary.firstOn")} <b>{day}</b>.
              </>
            )}
          </span>
        </p>
      );
    }
    case "empty":
      return (
        <p className="hint ai-sum-line">{t("webCoach:aiSummary.empty")}</p>
      );
    case "unavailable":
      return (
        <p className="hint ai-sum-line" role="status">
          {t("webCoach:aiSummary.unavailable")} {retry}
        </p>
      );
    case "denied":
      return (
        <p className="hint ai-sum-line" role="status">
          {t("webCoach:aiSummary.denied", { name: clientFirst })}
        </p>
      );
    case "error":
      return (
        <p className="hint ai-sum-line" role="status">
          {state.offline
            ? t("webCoach:aiSummary.offline", { name: clientFirst })
            : t("webCoach:aiSummary.loadFailed", { name: clientFirst })}{" "}
          {retry}
        </p>
      );
    case "ready": {
      const s = state.summary;
      if (!headline) {
        return (
          <p className="hint ai-sum-line">{t("webCoach:aiSummary.empty")}</p>
        );
      }
      const lines = s.headline ? summaryLines(s.areas) : [];
      const ask = s.headline ? s.ask : null;
      return (
        <>
          {state.offlineAsOf && (
            <p className="hint ai-sum-line" role="status">
              {t("webCoach:aiSummary.offlineShowing", {
                name: clientFirst,
                time: state.offlineAsOf,
              })}
            </p>
          )}
          <p className="ai-sum-headline">{headline}</p>
          {lines.length > 0 && (
            <div
              className="ai-sum-areas"
              role="list"
              aria-label={t("webCoach:aiSummary.areas", { name: clientFirst })}
            >
              {lines.map((line) => (
                <div
                  key={line.area}
                  role="listitem"
                  className="ai-sum-area"
                  data-area={line.area}
                >
                  <span
                    className="ai-sum-dot"
                    data-status={line.status}
                    aria-hidden="true"
                  />
                  <span className="ai-sum-label">{line.label}</span>
                  <span className="ai-sum-text">
                    <span className="sr-only">
                      {t(STATUS_KEYS[line.status])}:{" "}
                    </span>
                    {line.text}
                  </span>
                </div>
              ))}
            </div>
          )}
          {ask && askHref ? (
            <div className="ai-sum-ask ai-sum-ask-k2">
              <p>
                <span className="violet">
                  {t("webCoach:aiSummary.worthCheckIn")}
                </span>{" "}
                {ask}
              </p>
              <Link className="btn v sm ai-sum-askbtn" to={askHref}>
                <IconChat size={16} />
                {t("webCoach:aiSummary.ask", { name: clientFirst })}
              </Link>
            </div>
          ) : ask ? (
            <p className="ai-sum-ask">
              <span className="violet" aria-hidden="true">
                <IconChat size={14} />
              </span>
              <span>
                <span className="violet">
                  {t("webCoach:aiSummary.worthCheckIn")}
                </span>{" "}
                {ask}
              </span>
            </p>
          ) : null}
        </>
      );
    }
  }
}

/** The C1 skeleton: three bars at 92%, 80% and 66%. */
function Bars() {
  return (
    <>
      <span className="ai-sum-bar" style={{ width: "92%" }} />
      <span className="ai-sum-bar" style={{ width: "80%" }} />
      <span className="ai-sum-bar" style={{ width: "66%" }} />
    </>
  );
}

/** The canvas sparkle beside the C8a eyebrow. */
function Sparkle() {
  return (
    <svg
      className="ic s16 violet"
      viewBox="0 0 24 24"
      aria-hidden="true"
      data-icon="sparkle"
    >
      <path d="M9.94 14.06 4 20" />
      <path d="m12 3 1.9 5.8L19.7 10.7l-5.8 1.9L12 18.4l-1.9-5.8L4.3 10.7l5.8-1.9Z" />
    </svg>
  );
}
