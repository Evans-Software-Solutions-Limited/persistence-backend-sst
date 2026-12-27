import type { ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { ExerciseList, type ForClient } from "../../library/ExerciseList";
import type { BuilderExercise } from "../../library/workoutBuilder";
import type { WorkoutErrors } from "../../library/workoutForm";
import { IconBack } from "../../ui/icons";
import { Notice } from "../../ui/parts";
import { ModalDialog } from "./ModalDialog";
import { changeLine } from "./changeLine";
import { fellShort, joined, lastTimeText } from "./model";
import type { WorkoutLink } from "./openClientWorkout";
import type { ClientWorkoutDetail, WorkoutChange } from "./types";
import { leaveOnClick } from "./useLeaveGuard";

/** What stands in the way of a save (S2, S5, or a refusal in words). */
export type EditorProblem =
  | { kind: "failed" }
  | { kind: "changed" }
  | { kind: "refused"; message: string };

export interface ClientWorkoutEditorProps {
  clientFirst: string;
  clientName: string;
  workoutName: string;
  /** "Lean bulk, week 6 of 12", then "up next" when it is. */
  about: string[];
  /** The client has their own version (C13g). */
  ownVersion: boolean;
  /** How many changes there are to save. */
  changes: number;
  canSave: boolean;
  busy: boolean;
  offline: boolean;
  trainingNow: boolean;
  problem: EditorProblem | null;
  exercises: BuilderExercise[];
  openKey: string | null;
  errors: WorkoutErrors;
  forClient: ForClient;
  lastTime: ClientWorkoutDetail["lastTime"];
  /** The last finished workout's own page. */
  lastTimeLink: WorkoutLink | null;
  library: ClientWorkoutDetail["library"];
  /** From the Library copy to this one; empty when they're the same. */
  differences: WorkoutChange[];
  showDifferences: boolean;
  trainingHref: string;
  /** S4: leaving with changes. */
  leaving: boolean;
  strip: ReactNode;
  onToggle: (key: string) => void;
  onExercise: (index: number, next: BuilderExercise) => void;
  onRemoveExercise: (index: number) => void;
  onMoveExercise: (from: number, to: number) => void;
  onAddExercise: () => void;
  /** Called before leaving; returns false to stay (S4). */
  onLeave: (to: string, state?: unknown) => boolean;
  onCancel: () => void;
  onSave: () => void;
  onTryAgain: () => void;
  onLoadLatest: () => void;
  onGoBack: () => void;
  onKeepEditing: () => void;
  onConfirmLeave: () => void;
  /** The swap, add and save dialogs. */
  children?: ReactNode;
}

/** C13b A workout, open for one client; C13g their own version, later. */
export function ClientWorkoutEditor(p: ClientWorkoutEditorProps) {
  const t = useT();
  const name = p.clientFirst;
  return (
    <>
      <EditorHead
        clientFirst={name}
        trainingHref={p.trainingHref}
        onLeave={p.onLeave}
        title={
          <>
            {p.workoutName}
            {p.ownVersion && (
              <span className="pl plV">
                {t("webCoachTools:clientWorkout.version", { name })}
              </span>
            )}
          </>
        }
        sub={[
          t("webCoachTools:clientWorkout.for", { name: p.clientName }),
          ...p.about,
        ].join(" · ")}
      >
        <span className="cw-count" role="status">
          {p.changes > 0 &&
            t("webCoachTools:clientWorkout.changes", { count: p.changes })}
        </span>
        <button
          type="button"
          className="btn ghost sm"
          disabled={p.busy}
          onClick={p.onCancel}
        >
          {t("common:cancel")}
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={!p.canSave || p.busy || p.offline}
          onClick={p.onSave}
        >
          {p.busy
            ? t("webCoachTools:say.saving")
            : t("webCoachTools:clientWorkout.save")}
        </button>
      </EditorHead>
      {p.strip}
      {p.offline && (
        <Notice tone="info">
          {t("webCoachTools:programmeBuilder.offlineStays")}
        </Notice>
      )}
      {p.trainingNow && (
        <div className="cw-banner info" role="status">
          {t("webCoachTools:clientWorkout.trainingNow", { name })}
        </div>
      )}
      {p.problem && <Problem {...p} problem={p.problem} />}
      <div className="lib-split cw-split">
        {/* What comes back replaces the workout, so nothing is typed into it. */}
        <div inert={p.busy}>
          <ExerciseList
            exercises={p.exercises}
            openKey={p.openKey}
            errors={p.errors}
            onToggle={p.onToggle}
            onExercise={p.onExercise}
            onRemoveExercise={p.onRemoveExercise}
            onMoveExercise={p.onMoveExercise}
            onAddExercise={p.onAddExercise}
            forClient={p.forClient}
          />
        </div>
        <aside className="cw-side">
          <LastTime {...p} />
          {p.showDifferences ? (
            <section aria-labelledby="cw-diff">
              <h2 className="st" id="cw-diff">
                {t("webCoachTools:clientWorkout.different")}
              </h2>
              <ul className="cw-diff">
                {p.differences.map((c, i) => (
                  <li key={i}>{changeLine(c)}</li>
                ))}
              </ul>
              {p.ownVersion && (
                <p className="hint">
                  {t("webCoachTools:clientWorkout.keepsOwn", { name })}
                </p>
              )}
              <button
                type="button"
                className="lk"
                disabled={p.busy || p.offline}
                onClick={p.onGoBack}
              >
                {t("webCoachTools:clientWorkout.goBack")}
              </button>
            </section>
          ) : (
            p.library && (
              <section aria-labelledby="cw-used">
                <h2 className="st" id="cw-used">
                  {t("webCoachTools:clientWorkout.whereUsed")}
                </h2>
                <p className="hint">
                  {p.library.programmes.length > 0
                    ? t("webCoachTools:clientWorkout.usedIn", {
                        count: p.library.clientCount,
                        workout: p.library.name,
                        programmes: joined(
                          p.library.programmes.map((x) => x.name),
                        ),
                      })
                    : t("webCoachTools:clientWorkout.usedBy", {
                        count: p.library.clientCount,
                        workout: p.library.name,
                      })}
                </p>
              </section>
            )
          )}
        </aside>
      </div>
      {p.children}
      {p.leaving && (
        <ModalDialog
          title={t("webCoachTools:clientWorkout.leaveTitle")}
          onClose={p.onKeepEditing}
        >
          <p className="sub cw-dlg-sub">
            {t("webCoachTools:clientWorkout.leaveBody", {
              count: p.changes,
              workout: p.workoutName,
            })}
          </p>
          <div className="footer-bar cw-foot">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onKeepEditing}
            >
              {t("webCoachTools:programmeBuilder.keepEditing")}
            </button>
            <button
              type="button"
              className="btn dang sm"
              onClick={p.onConfirmLeave}
            >
              {t("webCoachTools:clientWorkout.leave")}
            </button>
          </div>
        </ModalDialog>
      )}
    </>
  );
}

function Problem({
  problem,
  busy,
  offline,
  onTryAgain,
  onLoadLatest,
}: Pick<
  ClientWorkoutEditorProps,
  "busy" | "offline" | "onTryAgain" | "onLoadLatest"
> & { problem: EditorProblem }) {
  const t = useT();
  return (
    <div className="cw-banner error" role="alert">
      <span>
        {problem.kind === "failed"
          ? t("webCoachTools:clientWorkout.saveFailed")
          : problem.kind === "changed"
            ? t("webCoachTools:clientWorkout.changedSince")
            : problem.message}
      </span>
      {problem.kind !== "refused" && (
        <button
          type="button"
          className="btn sm ghost"
          disabled={busy || offline}
          onClick={problem.kind === "failed" ? onTryAgain : onLoadLatest}
        >
          {problem.kind === "failed"
            ? t("common:tryAgain")
            : t("webCoachTools:clientWorkout.loadLatest")}
        </button>
      )}
    </div>
  );
}

function LastTime(
  p: Pick<
    ClientWorkoutEditorProps,
    "clientFirst" | "lastTime" | "lastTimeLink" | "onLeave"
  >,
) {
  const t = useT();
  const name = p.clientFirst;
  const s = p.lastTime.session;
  return (
    <section aria-labelledby="cw-last">
      <div className="cw-side-head">
        <h2 className="st" id="cw-last">
          {t("webCoachTools:clientWorkout.lastTime", { name })}
        </h2>
        {p.lastTimeLink && (
          <Link
            className="lk"
            {...p.lastTimeLink}
            onClick={leaveOnClick(() =>
              p.onLeave(p.lastTimeLink!.to, p.lastTimeLink!.state),
            )}
          >
            {t("webCoachTools:clientWorkout.openIt")}
          </Link>
        )}
      </div>
      {p.lastTime.status === "not_shared" ? (
        <p className="hint">{t("webCoach:overview.notShared", { name })}</p>
      ) : !s ? (
        <p className="hint">
          {t("webCoachTools:clientWorkout.never", { name })}
        </p>
      ) : (
        <>
          <ul className="cw-last">
            {s.exercises
              .filter((ex) => ex.sets.length > 0)
              .map((ex, i) => (
                <li key={`${ex.exerciseId}-${i}`}>
                  <span>{ex.name}</span>
                  <span
                    className="mono"
                    data-short={fellShort(ex) || undefined}
                  >
                    {lastTimeText(ex.sets)}
                    {fellShort(ex) && (
                      <span className="sr-only">
                        {`, ${t("webCoachTools:clientWorkout.fewerThanPlanned")}`}
                      </span>
                    )}
                  </span>
                </li>
              ))}
          </ul>
          {s.exercises
            .filter((ex) => ex.notes)
            .map((ex, i) => (
              <p key={i} className="cw-said">
                {/* Logged by a coach, the notes are the coach's own. */}
                {s.loggedBy === "client"
                  ? t("webCoachTools:clientWorkout.noteOn", {
                      name,
                      exercise: ex.name,
                      text: ex.notes!,
                    })
                  : t("webCoachTools:clientWorkout.said", {
                      name: ex.name,
                      text: ex.notes!,
                    })}
              </p>
            ))}
          {s.notes && (
            <p className="cw-said">
              {s.loggedBy === "client"
                ? t("webCoachTools:clientWorkout.said", { name, text: s.notes })
                : t("webCoachTools:clientWorkout.quote", { text: s.notes })}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** The page's heading with its way back and buttons (C13b, C13h). */
export function EditorHead({
  clientFirst,
  trainingHref,
  title,
  sub,
  onLeave,
  children,
}: {
  clientFirst: string;
  trainingHref: string;
  title: ReactNode;
  sub?: string;
  onLeave?: (to: string) => boolean;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <header className="lib-head cw-head">
      <div>
        <Link
          className="back-link"
          to={trainingHref}
          onClick={leaveOnClick(() => !onLeave || onLeave(trainingHref))}
        >
          <IconBack size={16} />
          {t("webCoachTools:clientWorkout.training", { name: clientFirst })}
        </Link>
        <h1 className="h1">{title}</h1>
        {sub && <span className="sub">{sub}</span>}
      </div>
      {children}
    </header>
  );
}

/** S3: opening the workout. */
export function OpeningWorkout({
  clientFirst,
  workoutName,
  trainingHref,
  strip,
}: {
  clientFirst: string;
  workoutName: string | undefined;
  trainingHref: string;
  strip: ReactNode;
}) {
  const t = useT();
  return (
    <>
      <EditorHead
        clientFirst={clientFirst}
        trainingHref={trainingHref}
        title={workoutName ?? t("webCoach:say.workout")}
      >
        <button type="button" className="btn v sm" disabled>
          {t("webCoachTools:clientWorkout.save")}
        </button>
      </EditorHead>
      {strip}
      <div className="cw-skel" role="status">
        <span className="sr-only">{t("common:loadingEllipsis")}</span>
        {[70, 90, 60, 80].map((w) => (
          <span key={w} aria-hidden="true" style={{ width: `${w}%` }} />
        ))}
      </div>
    </>
  );
}

/** S6: the workout has left the client's plan. */
export function WorkoutGone({
  clientFirst,
  workoutName,
  trainingHref,
  asked,
  strip,
}: {
  clientFirst: string;
  workoutName: string | undefined;
  trainingHref: string;
  /** Opened from something the client said. */
  asked: boolean;
  strip: ReactNode;
}) {
  const t = useT();
  const name = clientFirst;
  return (
    <>
      <EditorHead
        clientFirst={name}
        trainingHref={trainingHref}
        title={
          workoutName
            ? t("webCoachTools:clientWorkout.goneTitle", {
                workout: workoutName,
                name,
              })
            : t("webCoachTools:clientWorkout.goneTitleUnnamed", { name })
        }
        sub={
          asked
            ? t("webCoachTools:clientWorkout.goneAsked", { name })
            : t("webCoachTools:clientWorkout.gonePick")
        }
      />
      {strip}
      <div>
        <Link className="btn v sm" to={trainingHref}>
          {t("webCoachTools:clientWorkout.seeTraining", { name })}
        </Link>
      </div>
    </>
  );
}
