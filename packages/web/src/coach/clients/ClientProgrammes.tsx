import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import type { CoachClientAssignment, ProgramSummary } from "../library/types";
import { IconChevron, IconChevronDown } from "../ui/icons";
import { Dialog, Notice } from "../ui/parts";
import {
  collapsedProgrammeLine,
  programmeWorkoutLine,
  singleWorkoutMeta,
  type ClientProgramme,
} from "./programmes";
import type { WorkoutLink } from "./workout/openClientWorkout";
import "./workout/clientWorkout.css";

/**
 * C3.1a Programmes on the web (PER-140), filling PER-151's `programmes`
 * slot. PER-204 (K3a): each programme is its own collapsible block, the
 * first open, listing its workouts in programme order with "6 exercises ·
 * Done" or "· Next" (no weekdays, times or end dates) and a PR pill on a
 * workout that set a record in the last 7 days. Single workouts follow when
 * there are any. Assign lives in the client header (PER-203); the empty
 * state links to it. PER-220 owns Start session.
 */
export interface ClientProgrammesViewProps {
  status: "loading" | "error" | "ready";
  programmes: ClientProgramme[];
  singles: CoachClientAssignment[];
  /** The roster's programme line while the order can't be read. */
  fallbackLine: string;
  /** Each workout's exercise count, by workout id, once the Library is read. */
  exerciseCounts?: ReadonlyMap<string, number>;
  /** PER-262: how each workout opens, and whether it's the client's own. */
  clientFirst: string;
  openFor: OpenFor;
  /** Workout names with a record in the last 7 days (the PR pill). */
  prWorkouts?: ReadonlySet<string>;
  onAssign: () => void;
  onRetry: () => void;
}

/** One workout of the client's: `assignmentId` null for a single workout. */
export type OpenFor = (
  assignmentId: string | null,
  workout: { workoutId: string; name: string },
) => {
  /** Null when this coach can't open the client's workouts. */
  link: WorkoutLink | null;
  /** The client has their own version (C13a). */
  own: boolean;
  exerciseCount: number | null;
};

/** "Programmes" as a plain section: loading, failed or none yet. */
function ProgrammesSection({ children }: { children: ReactNode }) {
  const t = useT();
  const headingId = useId();
  return (
    <section className="sec-block" aria-labelledby={headingId}>
      <h2 id={headingId} className="st" style={{ margin: 0 }}>
        {t("webCoach:say.programmes")}
      </h2>
      {children}
    </section>
  );
}

function ProgrammeBlock({
  prog,
  initiallyOpen,
  exerciseCounts,
  prWorkouts,
  clientFirst,
  openFor,
}: {
  prog: ClientProgramme;
  initiallyOpen: boolean;
  clientFirst: string;
  openFor: OpenFor;
  exerciseCounts: ReadonlyMap<string, number>;
  prWorkouts: ReadonlySet<string>;
}) {
  const t = useT();
  const [open, setOpen] = useState(initiallyOpen);
  const listId = useId();
  return (
    <section
      className="sec-block cp-block"
      aria-label={prog.name}
      data-open={open}
    >
      <h2 className="cp-h">
        <button
          type="button"
          className="cp-toggle"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="cp-title">
            <span className="n">{prog.name}</span>
            <span className="s">
              {open ? prog.line : collapsedProgrammeLine(prog)}
            </span>
          </span>
          <IconChevronDown size={16} />
        </button>
      </h2>
      <ol className="cp-list" id={listId} hidden={!open}>
        {prog.workouts.map((w, i) => {
          const { link, own, exerciseCount } = openFor(prog.assignmentId, w);
          const line = programmeWorkoutLine(
            exerciseCount ?? exerciseCounts.get(w.workoutId) ?? null,
            w.estimatedDurationMinutes,
            w.state,
            prog.workouts[i - 1]?.state === "next",
          );
          return (
            <WorkoutRow key={w.key} link={link} next={w.state === "next"}>
              <span className="n">
                {w.name}
                {own && <OwnVersion name={clientFirst} />}
                {prWorkouts.has(w.name) && (
                  <span className="pl gold">
                    {t("webCoach:clientProgrammes.pr")}
                  </span>
                )}
              </span>
              {line && (
                <span className="s" data-next={w.state === "next" || undefined}>
                  {line}
                </span>
              )}
            </WorkoutRow>
          );
        })}
      </ol>
    </section>
  );
}

/** A workout of the client's; a chevron and the whole row open it (C13a). */
function WorkoutRow({
  link,
  next = false,
  children,
}: {
  link: WorkoutLink | null;
  next?: boolean;
  children: ReactNode;
}) {
  if (!link) return <li className="cp-row">{children}</li>;
  return (
    <li className="cp-row link" data-next={next || undefined}>
      <Link className="cw-open" {...link}>
        <span>{children}</span>
        <IconChevron size={16} />
      </Link>
    </li>
  );
}

function OwnVersion({ name }: { name: string }) {
  const t = useT();
  return (
    <span className="pl plV">
      {t("webCoachTools:clientWorkout.version", { name })}
    </span>
  );
}

const NO_COUNTS: ReadonlyMap<string, number> = new Map();
const NO_PRS: ReadonlySet<string> = new Set();

export function ClientProgrammesView(p: ClientProgrammesViewProps) {
  const t = useT();
  if (p.status === "loading")
    return (
      <div data-slot="programmes">
        <ProgrammesSection>
          <p className="sub" role="status" style={{ margin: "4px 0 8px" }}>
            {t("webCoach:clientProgrammes.loading")}
          </p>
        </ProgrammesSection>
      </div>
    );
  if (p.status === "error")
    return (
      <div data-slot="programmes">
        <ProgrammesSection>
          <p className="sub" style={{ margin: "4px 0 4px" }}>
            {p.fallbackLine}
          </p>
          <Notice tone="error">
            <span style={{ flex: 1 }}>
              {t("webCoach:clientProgrammes.orderFailed")}
            </span>
            <button type="button" className="btn xs ghost" onClick={p.onRetry}>
              {t("common:tryAgain")}
            </button>
          </Notice>
        </ProgrammesSection>
      </div>
    );
  return (
    <div data-slot="programmes" className="cp-col">
      {p.programmes.length === 0 && (
        <ProgrammesSection>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            {t("webCoach:clientProgrammes.none")}
          </p>
          <button type="button" className="lk" onClick={p.onAssign}>
            {t("webCoach:clientProgrammes.assignOne")}
          </button>
        </ProgrammesSection>
      )}
      {p.programmes.map((prog, i) => (
        <ProgrammeBlock
          key={prog.assignmentId}
          prog={prog}
          initiallyOpen={i === 0}
          exerciseCounts={p.exerciseCounts ?? NO_COUNTS}
          prWorkouts={p.prWorkouts ?? NO_PRS}
          clientFirst={p.clientFirst}
          openFor={p.openFor}
        />
      ))}
      {p.singles.length > 0 && <SingleWorkouts {...p} />}
    </div>
  );
}

function SingleWorkouts({
  singles,
  clientFirst,
  openFor,
}: Pick<ClientProgrammesViewProps, "singles" | "clientFirst" | "openFor">) {
  const t = useT();
  const headingId = useId();
  return (
    <section className="sec-block" aria-labelledby={headingId}>
      <h2 id={headingId} className="st" style={{ margin: 0 }}>
        {t("webCoach:clientProgrammes.singles")}
      </h2>
      <ul className="cp-list">
        {singles.map((a) => {
          const name = a.name ?? t("webCoach:say.workout");
          const { link, own } = openFor(null, { workoutId: a.workoutId, name });
          return (
            <WorkoutRow key={a.assignmentId} link={link}>
              <span className="n">
                {name}
                {own && <OwnVersion name={clientFirst} />}
              </span>
              <span className="s">{singleWorkoutMeta(a)}</span>
            </WorkoutRow>
          );
        })}
      </ul>
    </section>
  );
}

/** Step one of "+ Assign": which programme (then PER-152's dialog). */
export function PickProgrammeDialog({
  clientFirst,
  programmes,
  selected,
  fieldError,
  onPick,
  onNext,
  onClose,
}: {
  clientFirst: string;
  /** null while the list loads. */
  programmes: ProgramSummary[] | null;
  selected: string;
  fieldError: string | null;
  onPick: (id: string) => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog
      title={t("webCoach:clientProgrammes.assignTitle")}
      onClose={onClose}
    >
      <span className="sub" style={{ marginTop: -8 }}>
        {t("webCoach:clientProgrammes.assignFor", { name: clientFirst })}
      </span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onNext();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="fl">{t("webCoach:say.programme")}</legend>
          <div
            className="lib-dlg-list"
            role="radiogroup"
            aria-label={t("webCoach:say.programme")}
          >
            {programmes === null ? (
              <p className="sub">{t("common:loadingEllipsis")}</p>
            ) : programmes.length === 0 ? (
              <p className="hint">
                {t("webCoach:clientProgrammes.noneWithWorkouts")}
              </p>
            ) : (
              programmes.map((prog) => (
                <label key={prog.id} className="lib-pick">
                  <input
                    type="radio"
                    className="pick"
                    name="programme"
                    checked={selected === prog.id}
                    onChange={() => onPick(prog.id)}
                  />
                  {/* PER-204: name over its length, not run together. */}
                  <span className="tx cp-pick-tx">
                    <span className="n">{prog.name}</span>
                    <span className="s">
                      {prog.durationWeeks === null
                        ? t("webCoach:say.ongoing")
                        : t("webCoach:clientProgrammes.weeksShort", {
                            count: prog.durationWeeks,
                          })}{" "}
                      ·{" "}
                      {t("webCoach:clientProgrammes.perWeek", {
                        count: prog.daysPerWeek,
                      })}
                    </span>
                  </span>
                </label>
              ))
            )}
          </div>
          {fieldError && (
            <span className="err" role="alert">
              {fieldError}
            </span>
          )}
        </fieldset>
        <div className="footer-bar">
          <button type="button" className="btn ghost sm" onClick={onClose}>
            {t("common:cancel")}
          </button>
          <button type="submit" className="btn v sm">
            {t("webCoach:say.next")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
