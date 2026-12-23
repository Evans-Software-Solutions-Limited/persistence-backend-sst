import { useId, useState } from "react";
import { useT } from "@/lib/useT";
import { FrameSection } from "../clients/frame";
import { BodyMap } from "./BodyMap";
import {
  TONE_COLOR,
  TOP_ROWS,
  changeText,
  liftText,
  liftedText,
  musclesText,
  prCards,
  prDate,
  recordResult,
  setsText,
  strengthFills,
  strengthLabel,
  strengthTone,
  topRows,
  violet,
  workedFills,
  workedLabel,
  workedName,
  muscleLabel,
  MAP_COLORS,
} from "./review";
import type { PrHit, TrainingReview, WorkedRow } from "./types";
import "./training.css";
import { notShared, onlyTheyCanChange } from "../lib/sharing";

/**
 * PER-142: the client's muscle map on the web (canvas C3a Overview, C3.1a
 * Training, C8a expanded row; notes cn11 / n31 "MUSCLE MAP").
 *
 * - **Worked · last 7 days:** violet by hard sets, gold where a PR this week
 *   trains the muscle; "Muscles hit" rows with sets and weight lifted; "+N
 *   more" is a plain violet link that shows the rest in a hover list.
 * - **Strength · 4 weeks:** each muscle's main lift and its e1RM change.
 * - **PRs hit:** a small swipeable card carousel.
 *
 * The C8 row shows only the small Worked map and the top muscles. The C3
 * Overview (PER-203, K2a) draws inside "Training · last 7 days": the small
 * Worked map, the top three muscles and a gold "3 PRs" line, no tabs.
 */

export type MusclesPlace = "overview" | "training" | "row";

/** What the container hands over: the review, or why there isn't one. */
export type MusclesState =
  | { kind: "loading" }
  | { kind: "error"; offline: boolean }
  /** The server refused (403 / 404): nothing is shown, kept or not. */
  | { kind: "denied" }
  /** PER-225: Workouts isn't shared with this coach (403 `not_shared`). */
  | { kind: "notShared" }
  | { kind: "ready"; review: TrainingReview; offlineAsOf: string | null };

const MAP_HEIGHT: Record<MusclesPlace, number> = {
  overview: 96,
  training: 150,
  row: 110,
};

export function MusclesView({
  place,
  state,
  clientFirst,
  onRetry,
}: {
  place: MusclesPlace;
  state: MusclesState;
  clientFirst: string;
  onRetry: () => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<"worked" | "strength">("worked");
  const body = (() => {
    if (state.kind === "loading")
      return <p className="hint">{t("common:loadingEllipsis")}</p>;
    if (state.kind === "notShared") {
      return (
        <p className="hint" role="status">
          {`${notShared()}. ${onlyTheyCanChange(clientFirst)}`}
        </p>
      );
    }
    if (state.kind === "denied") {
      return (
        <p className="hint" role="status">
          {t("webCoach:training.denied", { name: clientFirst })}
        </p>
      );
    }
    if (state.kind === "error") {
      return (
        <p className="hint" role="status">
          {state.offline
            ? t("webCoach:training.offline", { name: clientFirst })
            : t("webCoach:training.loadFailed", { name: clientFirst })}{" "}
          <button type="button" className="lk" onClick={onRetry}>
            {t("common:tryAgain")}
          </button>
        </p>
      );
    }
    const { review, offlineAsOf } = state;
    if (place === "overview") {
      return (
        <>
          {offlineAsOf && (
            <p className="hint" role="status">
              {t("webCoach:training.offlineShowing", {
                name: clientFirst,
                time: offlineAsOf,
              })}
            </p>
          )}
          <WorkedSmall review={review} />
          <PrLine prs={review.prsHit} />
        </>
      );
    }
    return (
      <>
        {offlineAsOf && (
          <p className="hint" role="status">
            {t("webCoach:training.offlineShowing", {
              name: clientFirst,
              time: offlineAsOf,
            })}
          </p>
        )}
        {place === "row" || tab === "worked" ? (
          <Worked review={review} place={place} />
        ) : (
          <Strength review={review} height={MAP_HEIGHT[place]} />
        )}
        {place !== "row" && tab === "worked" && (
          <PrsCarousel prs={review.prsHit} timeZone={review.timezone} />
        )}
      </>
    );
  })();

  if (place === "row") {
    return (
      <div className="tr-muscles" data-slot="row-muscles">
        {body}
      </div>
    );
  }
  if (place === "overview") {
    return (
      <div className="tr-muscles tr-small" data-slot="muscles">
        {body}
      </div>
    );
  }
  return (
    <FrameSection id="muscles" title={t("webCoach:training.title")}>
      <div className="tr-muscles">
        <MapTabs tab={tab} onChange={setTab} />
        {body}
      </div>
    </FrameSection>
  );
}

function MapTabs({
  tab,
  onChange,
}: {
  tab: "worked" | "strength";
  onChange: (t: "worked" | "strength") => void;
}) {
  const t = useT();
  const tabs = [
    ["worked", t("webCoach:training.tabWorked")],
    ["strength", t("webCoach:training.tabStrength")],
  ] as const;
  return (
    <div
      className="tabs tr-tabs"
      role="tablist"
      aria-label={t("webCoach:training.mapLabel")}
    >
      {tabs.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={tab === key}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const swatch = (r: WorkedRow) =>
  r.pr ? MAP_COLORS.gold : violet(r.level || 1);

function MuscleRow({ r }: { r: WorkedRow }) {
  const t = useT();
  return (
    <div className="tr-row" data-muscle={r.muscle}>
      <span
        className="tr-sw"
        style={{ background: swatch(r) }}
        aria-hidden="true"
      />
      <span className="tr-name">
        {workedName(r)}
        {r.pr && (
          <span className="sr-only"> {t("webCoach:training.prThisWeek")}</span>
        )}
      </span>
      <span className="mono tr-sets">{setsText(r.hardSets)}</span>
      <span className="mono tr-lifted">{liftedText(r.volumeKg)}</span>
    </div>
  );
}

function Worked({
  review,
  place,
}: {
  review: TrainingReview;
  place: MusclesPlace;
}) {
  const t = useT();
  const { shown, more } = topRows(review.worked, TOP_ROWS[place]);
  return (
    <div className={`tr-body tr-place-${place}`}>
      <BodyMap
        fills={workedFills(review.worked)}
        gender={review.bodyType}
        height={MAP_HEIGHT[place]}
        label={workedLabel(review)}
      />
      <div className="tr-list">
        <div className="tr-head">
          <span className="eb tr-eb">{t("webCoach:training.musclesHit")}</span>
          <span className="eb tr-col">{t("webCoach:training.setsColumn")}</span>
          <span className="eb tr-col tr-lifted">
            {t("webCoach:training.liftedColumn")}
          </span>
        </div>
        {shown.length === 0 ? (
          <p className="hint">{t("webCoach:training.noTraining")}</p>
        ) : (
          shown.map((r) => <MuscleRow key={r.muscle} r={r} />)
        )}
        {more.length > 0 && <MoreList rows={more} />}
      </div>
    </div>
  );
}

/** K2a: the small Worked map beside the top three muscles and their sets. */
function WorkedSmall({ review }: { review: TrainingReview }) {
  const t = useT();
  const { shown } = topRows(review.worked, TOP_ROWS.overview);
  return (
    <div className="tr-body tr-place-overview">
      <BodyMap
        fills={workedFills(review.worked)}
        gender={review.bodyType}
        height={MAP_HEIGHT.overview}
        label={workedLabel(review)}
      />
      <div
        className="tr-list"
        role="list"
        aria-label={t("webCoach:training.mostWorked")}
      >
        {shown.length === 0 ? (
          <p className="hint">{t("webCoach:training.noTraining")}</p>
        ) : (
          shown.map((r) => (
            <div
              key={r.muscle}
              className="tr-kv"
              role="listitem"
              data-muscle={r.muscle}
            >
              <span>
                {workedName(r)}
                {r.pr && (
                  <span className="sr-only">
                    {" "}
                    {t("webCoach:training.prThisWeek")}
                  </span>
                )}
              </span>
              <span className="mono">{setsText(r.hardSets)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** K2a: "3 PRs · Squat 142.5 kg × 3, Hip thrust, RDL" (gold count). */
function PrLine({ prs }: { prs: PrHit[] }) {
  const t = useT();
  const cards = prCards(prs);
  if (cards.length === 0) return null;
  const [top, ...rest] = cards;
  const names = [
    `${top!.exerciseName} ${recordResult(top!.recordType, top!.value)}`,
    ...rest.map((p) => p.exerciseName),
  ].join(", ");
  return (
    <p className="tr-prline">
      <span className="gold">
        {t("webCoach:training.prCount", { count: cards.length })}
      </span>{" "}
      · {names}
    </p>
  );
}

/**
 * "+N more": a plain violet text link, never a pill (Brad, 29 Oct). On the
 * web it shows the rest in a hover list; focus or a click shows it too.
 */
function MoreList({ rows }: { rows: WorkedRow[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span
      className="tr-more"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="tr-more-btn"
        aria-expanded={open}
        aria-controls={id}
        // A click opens rather than toggles: a real click (or a tap, or
        // Enter after tabbing in) follows mouseenter / focus, which already
        // opened it. Escape and blur close it.
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        {t("webCoach:training.more", { count: rows.length })}
      </button>
      {open && (
        <div
          className="tr-pop"
          id={id}
          role="group"
          aria-label={t("webCoach:training.moreMuscles")}
        >
          {rows.map((r) => (
            <MuscleRow key={r.muscle} r={r} />
          ))}
        </div>
      )}
    </span>
  );
}

function Strength({
  review,
  height,
}: {
  review: TrainingReview;
  height: number;
}) {
  const t = useT();
  return (
    <div className="tr-body">
      <BodyMap
        fills={strengthFills(review.strength)}
        gender={review.bodyType}
        height={height}
        label={strengthLabel(review.strength)}
      />
      <div className="tr-list">
        <div className="tr-head">
          <span className="eb tr-eb">
            {t("webCoach:training.strengthHead")}
          </span>
          <span className="eb tr-col tr-lifted">
            {t("webCoach:training.changeColumn")}
          </span>
        </div>
        {review.strength.length === 0 ? (
          <p className="hint">{t("webCoach:training.noLifts")}</p>
        ) : (
          review.strength.map((r) => {
            const tone = strengthTone(r);
            return (
              <div
                className="tr-row tr-strength"
                key={r.muscle}
                data-muscle={r.muscle}
                data-tone={tone}
              >
                <span
                  className="tr-sw"
                  style={{ background: TONE_COLOR[tone] }}
                  aria-hidden="true"
                />
                <span className="tr-name">
                  {muscleLabel(r.muscle)}
                  <span className="tr-lift">
                    {liftText(r)}
                    {r.record && (
                      <span className="tr-record">
                        {" "}
                        {t("webCoach:training.record")}
                      </span>
                    )}
                  </span>
                </span>
                <span
                  className="mono tr-lifted"
                  style={{
                    color: tone === "flat" ? undefined : TONE_COLOR[tone],
                  }}
                >
                  {changeText(r.change1RmPct)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function PrsCarousel({ prs, timeZone }: { prs: PrHit[]; timeZone: string }) {
  const t = useT();
  const cards = prCards(prs);
  if (cards.length === 0) return null;
  return (
    <div className="tr-prs">
      <div className="tr-prs-head">
        <span className="eb tr-eb tr-gold">
          {t("webCoach:training.prsHit", { count: cards.length })}
        </span>
        <span className="tr-swipe">{t("webCoach:training.swipe")}</span>
      </div>
      <div
        className="tr-cards"
        role="list"
        aria-label={t("webCoach:training.recordsLabel", {
          count: cards.length,
        })}
        tabIndex={0}
      >
        {cards.map((p) => (
          <div className="tr-card" role="listitem" key={p.exerciseId}>
            <TrophyIcon />
            <b className="tr-card-name">{p.exerciseName}</b>
            <span className="mono tr-card-value">
              {recordResult(p.recordType, p.value)}
            </span>
            <span className="tr-card-meta">
              {[prDate(p.achievedAt, timeZone), musclesText(p.muscles)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TrophyIcon() {
  return (
    <svg className="ic s16 tr-gold" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}
