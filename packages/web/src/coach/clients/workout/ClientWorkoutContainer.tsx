import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useLocation, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, firstMessage, messageAt } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../../api/coachApi";
import type { RosterClient } from "../../api/types";
import { useOnline } from "../../hooks/coachQueries";
import { useDraftNames } from "../../library/useDraftNames";
import { useExercisePicker } from "../../library/useExercisePicker";
import {
  moveExercise,
  removeExercise,
  swapExercise,
  toWorkoutInput,
  workoutValues,
  type WorkoutValues,
} from "../../library/workoutBuilder";
import {
  repsOutOfRange,
  workoutErrors,
  workoutResolver,
  workoutServerFields,
  type WorkoutErrors,
} from "../../library/workoutForm";
import { firstName } from "../../lib/people";
import { LoadError } from "../../ui/parts";
import { useClientProgrammes } from "../AssignFromClient";
import {
  refreshClientWorkouts,
  useClientWorkoutApi,
  useOpenWorkout,
} from "./api";
import { Asked } from "./Asked";
import { handedBack } from "./changeLine";
import { ClientGate } from "./ClientGate";
import {
  ClientWorkoutEditor,
  EditorHead,
  OpeningWorkout,
  WorkoutGone,
  type EditorProblem,
} from "./ClientWorkoutEditor";
import { alsoOptions, changeSummary, draftChanges, wasName } from "./model";
import {
  finishedWorkoutLink,
  openedWith,
  savedChangeState,
  trainingPath,
  type ChangeScope,
  type OpenContext,
} from "./openClientWorkout";
import { isChanged, isGone, isOutdated, refusal } from "./refusal";
import { SaveChangeDialog } from "./SaveChangeDialog";
import {
  SCOPE_OF,
  alsoSwaps,
  reachOptions,
  saveResolver,
  type SaveValues,
} from "./saveForm";
import type { ClientWorkoutDetail, SavedClientWorkout } from "./types";
import {
  leaveRule,
  useLeaveGuard,
  useStillHere,
  type EditorRequest,
} from "./useLeaveGuard";
import { useSwapExercise } from "./useSwapExercise";

/**
 * `/coach/clients/:clientId/training/workouts/:workoutId` (PER-262, C13b–g
 * and S1–S6): the Library's workout editor for one client.
 */
export function ClientWorkoutContainer() {
  const { workoutId = "" } = useParams();
  return (
    <ClientGate>
      {(client) => (
        <OpenWorkout
          key={`${client.id}:${workoutId}`}
          client={client}
          workoutId={workoutId}
        />
      )}
    </ClientGate>
  );
}

/** What the last try was, for "Try again" (S2). */
type Attempt = { kind: "save"; values: SaveValues } | { kind: "drop" };

/** The workout as opened: a save goes out with this copy's revision. */
interface Opened {
  detail: ClientWorkoutDetail;
  values: WorkoutValues;
}

const openedFrom = (detail: ClientWorkoutDetail): Opened => ({
  detail,
  values: workoutValues(detail.workout),
});

/** Reads the workout (S3, S6, failed), then hands it to the editor. */
function OpenWorkout({
  client,
  workoutId,
}: {
  client: RosterClient;
  workoutId: string;
}) {
  const t = useT();
  const location = useLocation();
  const [context] = useState(() => openedWith(location.state));
  const name = firstName(client.name);
  const read = useOpenWorkout(client.id, workoutId);
  // Each copy opened gets its own editor, so nothing carries over from the last.
  const [opened, setOpened] = useState<{ copy: number; from: Opened } | null>(
    null,
  );
  const [gone, setGone] = useState(false);
  const open = (detail: ClientWorkoutDetail) =>
    setOpened({ copy: (opened?.copy ?? 0) + 1, from: openedFrom(detail) });
  if (read.data && !opened) open(read.data);

  const shared = {
    clientFirst: name,
    workoutName: opened?.from.detail.workout.name ?? context.workoutName,
    trainingHref: trainingPath(client.id),
    strip: context.ask && (
      <Asked client={client} ask={context.ask} returnTo={context.returnTo} />
    ),
  };
  if (gone || (!opened && isGone(read.error)))
    return <WorkoutGone {...shared} asked={context.ask !== undefined} />;
  if (opened)
    return (
      <Editor
        key={opened.copy}
        client={client}
        workoutId={workoutId}
        context={context}
        opened={opened.from}
        latest={read.data ?? opened.from.detail}
        onOpen={open}
        onGone={() => setGone(true)}
        reload={() => read.refetch()}
      />
    );
  if (!read.isError) return <OpeningWorkout {...shared} />;
  return (
    <>
      <EditorHead
        clientFirst={name}
        trainingHref={shared.trainingHref}
        title={shared.workoutName ?? t("webCoach:say.workout")}
      />
      {shared.strip}
      <LoadError
        message={
          refusal(read.error, name) ??
          t("webCoachTools:workoutBuilder.loadFailed")
        }
        onRetry={() => void read.refetch()}
      />
    </>
  );
}

function Editor({
  client,
  workoutId,
  context,
  opened,
  latest,
  onOpen,
  onGone,
  reload,
}: {
  client: RosterClient;
  workoutId: string;
  context: OpenContext;
  opened: Opened;
  /** The newest read: another revision, or the same one in another language. */
  latest: ClientWorkoutDetail;
  onOpen: (detail: ClientWorkoutDetail) => void;
  onGone: () => void;
  reload: () => Promise<{ data?: ClientWorkoutDetail; error: unknown }>;
}) {
  const t = useT();
  const api = useClientWorkoutApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const name = firstName(client.name);
  const training = trainingPath(client.id);
  const programmes = useClientProgrammes(client.id);

  const form = useForm<WorkoutValues>({
    resolver: workoutResolver,
    defaultValues: opened.values,
  });
  const draft = form.watch();
  const newer = latest.revision !== opened.detail.revision;
  const detail = newer ? opened.detail : latest;
  const values: WorkoutValues = {
    ...draft,
    exercises: useDraftNames(draft.exercises, detail.workout.exercises),
  };
  const base = useDraftNames(opened.values.exercises, detail.workout.exercises);
  const changes = draftChanges(base, values.exercises);
  const dirty = changes.length > 0;
  const [request, setRequest] = useState<EditorRequest | null>(null);
  const busy = request !== null;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [problem, setProblem] = useState<EditorProblem | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  // A newer copy takes over only while there is nothing to lose. Otherwise
  // the save is refused and the coach chooses when to load it (S5). Not while
  // a request is out: the newer copy may be its own, and it has yet to finish.
  // Nor once the page has said it changed: the coach loads it from there.
  useEffect(() => {
    if (newer && !dirty && !busy && problem?.kind !== "changed") onOpen(latest);
  });
  const saveForm = useForm<SaveValues>({
    resolver: saveResolver,
    defaultValues: { reach: "from_now_on", also: [] },
  });
  const choice = saveForm.watch();

  function set(exercises: WorkoutValues["exercises"]) {
    // The answer replaces the workout, so a dialog left open can't change it.
    if (busy) return;
    form.clearErrors("exercises");
    form.setValue("exercises", exercises, { shouldDirty: true });
  }
  const picker = useExercisePicker(values.exercises, (added) => {
    set([...values.exercises, ...added]);
    if (added[0]) setOpenKey(added[0].key);
  });
  const swap = useSwapExercise({
    exercises: values.exercises,
    clientFirst: name,
    doneExerciseIds: detail.doneExerciseIds,
    onSwap: (index, to) =>
      set(
        values.exercises.map((ex, i) =>
          i === index ? swapExercise(ex, to) : ex,
        ),
      ),
  });

  const rule = leaveRule(dirty, request);
  /** S4: with changes, ask first. True when it's fine to go now. */
  function ask(then: () => void): boolean {
    if (rule === "ask") setLeaving(() => then);
    return rule === "go";
  }
  const onLeave = (to: string, state?: unknown) =>
    ask(() => void navigate(to, { state }));

  useLeaveGuard(rule, (to) => void onLeave(to));
  const stillHere = useStillHere();

  const strip = context.ask && (
    <Asked
      client={client}
      ask={context.ask}
      returnTo={context.returnTo}
      onLeave={onLeave}
    />
  );
  const live = workoutErrors(values);
  const server = form.formState.errors;
  const errors: WorkoutErrors = {
    exercises: form.formState.isSubmitted ? live.exercises : undefined,
    byExercise: { ...live.byExercise },
  };
  errors.exercises ??= messageAt(server, "exercises");
  values.exercises.forEach((_, i) => {
    const m = messageAt(server, `exercises.${i}`);
    if (m) errors.byExercise[i] ??= m;
  });

  const options = reachOptions(detail.reach);
  const also = alsoOptions(changes, detail.otherWorkouts);
  const assignment = detail.programme?.programmeAssignmentId;
  const programme = programmes.programmes.find(
    (p) => p.assignmentId === assignment,
  );
  const about = [
    programme
      ? programme.week.of === null
        ? t("webCoachTools:clientWorkout.programmeWeek", {
            programme: programme.name,
            week: programme.week.week,
          })
        : t("webCoachTools:clientWorkout.programmeWeekOf", {
            programme: programme.name,
            week: programme.week.week,
            weeks: programme.week.of,
          })
      : detail.programme?.name,
    detail.isNext ? t("webCoachTools:clientWorkout.upNext") : undefined,
  ].filter((s): s is string => !!s);

  function finish(saved: SavedClientWorkout, scope: ChangeScope) {
    // Gone elsewhere while it saved: don't pull the coach back.
    if (stillHere())
      void navigate(context.returnTo ?? training, {
        state: savedChangeState({
          changeId: saved.changeId,
          clientId: client.id,
          workoutId: saved.workoutId,
          workoutName: saved.name,
          scope,
          changes: saved.changes.map(handedBack),
          clientsChanged: saved.clientsChanged.length,
        }),
      });
    void refreshClientWorkouts(queryClient, client.id);
  }

  /**
   * What was offered isn't any more. Read what is, and leave the changes as
   * they are for the coach to pick again. Only another revision is a change
   * to the workout itself.
   */
  async function readAgain(kind: Attempt["kind"]) {
    const { data, error } = await reload();
    const now = data && !error ? data : detail;
    if (now.revision !== opened.detail.revision) {
      setAsking(false);
      return setProblem({ kind: "changed" });
    }
    const message = t("webCoachTools:clientWorkout.saveFailed");
    const left = reachOptions(now.reach);
    if (kind === "drop" || !left[0]) {
      setAsking(false);
      return setProblem({ kind: "refused", message });
    }
    if (!left.includes(saveForm.getValues("reach")))
      saveForm.setValue("reach", left[0]);
    saveForm.setError("reach", { type: "server", message });
  }

  /** Where a refused save shows: a field, a banner, or the page itself. */
  async function refused(e: unknown, kind: Attempt["kind"]) {
    if (isOutdated(e)) return readAgain(kind);
    setAsking(false);
    if (isGone(e)) return onGone();
    if (isChanged(e)) return setProblem({ kind: "changed" });
    const message = refusal(e, name);
    if (message) return setProblem({ kind: "refused", message });
    if (isCoachApiError(e) && e.status === 422 && onFields(e.body, e.code))
      return;
    if (applyServerErrors(e, form.setError, workoutServerFields())) return;
    setProblem({ kind: "failed" });
  }

  /** The 422s that name an exercise, on that exercise. */
  function onFields(body: Record<string, unknown> | null, code: string | null) {
    const at =
      code === "invalid_reps_range" && typeof body?.index === "number"
        ? [body.index]
        : code === "exercise_not_found" && Array.isArray(body?.exerciseIds)
          ? values.exercises.flatMap((ex, i) =>
              (body.exerciseIds as unknown[]).includes(ex.exerciseId)
                ? [i]
                : [],
            )
          : [];
    const message =
      code === "invalid_reps_range"
        ? repsOutOfRange()
        : t("webCoachTools:clientWorkout.exerciseGone");
    const known = at.filter((i) => i < values.exercises.length);
    for (const i of known)
      form.setError(`exercises.${i}`, { type: "server", message });
    return known.length > 0;
  }

  async function run(next: Attempt) {
    setRequest(next.kind);
    setProblem(null);
    setAttempt(next);
    // "Try again" waits behind the same dialog as the first try.
    setAsking(next.kind === "save");
    const replyFollows = context.ask?.from === "message";
    const { revision } = opened.detail;
    try {
      if (next.kind === "drop") {
        finish(
          await api.dropVersion(client.id, workoutId, revision, replyFollows),
          "library",
        );
        return;
      }
      const alsoSwap = alsoSwaps(next.values, also);
      finish(
        await api.save(client.id, workoutId, {
          revision,
          reach: next.values.reach,
          exercises: toWorkoutInput(values).exercises,
          ...(alsoSwap.length > 0 ? { alsoSwap } : {}),
          replyFollows,
        }),
        SCOPE_OF[next.values.reach],
      );
    } catch (e) {
      await refused(e, next.kind);
    } finally {
      setRequest(null);
    }
  }

  async function loadLatest() {
    setRequest("load");
    const { data, error } = await reload();
    setRequest(null);
    if (isGone(error)) onGone();
    else if (data && !error) onOpen(data);
  }

  const goBack = () => void run({ kind: "drop" });
  // A failed save whose changes were then undone has nothing to try again.
  const nothingToSave =
    problem?.kind === "failed" && attempt?.kind === "save" && !dirty;
  const cancelTo = context.returnTo ?? training;
  const last = detail.lastTime.session;

  return (
    <ClientWorkoutEditor
      clientFirst={name}
      clientName={client.name}
      workoutName={detail.workout.name}
      about={about}
      ownVersion={detail.version === "ongoing"}
      changes={changes.length}
      canSave={dirty && options.length > 0}
      busy={busy}
      offline={!online}
      trainingNow={detail.trainingNow}
      problem={nothingToSave ? null : problem}
      exercises={values.exercises}
      openKey={openKey}
      errors={errors}
      forClient={{
        wasName: (ex) => wasName(ex, base, detail.differences),
        onSwap: swap.start,
      }}
      lastTime={detail.lastTime}
      lastTimeLink={
        last &&
        finishedWorkoutLink({
          clientId: client.id,
          sessionId: last.sessionId,
          ask: context.ask,
          returnTo: context.returnTo,
          workoutName: last.name,
        })
      }
      library={detail.version === "library" ? detail.library : null}
      differences={detail.differences}
      showDifferences={detail.version !== "library" && detail.library !== null}
      trainingHref={training}
      leaving={leaving !== null}
      strip={strip}
      onToggle={(k) => setOpenKey(openKey === k ? null : k)}
      onExercise={(i, next) =>
        set(values.exercises.map((ex, j) => (j === i ? next : ex)))
      }
      onRemoveExercise={(i) => set(removeExercise(values.exercises, i))}
      onMoveExercise={(from, to) =>
        set(moveExercise(values.exercises, from, to))
      }
      onAddExercise={picker.start}
      onLeave={onLeave}
      onCancel={() => {
        if (onLeave(cancelTo)) void navigate(cancelTo);
      }}
      onSave={() =>
        void form.handleSubmit(() => {
          saveForm.reset({ reach: options[0], also: [] });
          setAsking(true);
        })()
      }
      onTryAgain={() => {
        if (!attempt) return;
        // There may be changes since the coach last let them go.
        if (attempt.kind === "drop") {
          if (ask(goBack)) goBack();
        } else
          void form.handleSubmit(() => {
            saveForm.reset(attempt.values);
            return run(attempt);
          })();
      }}
      onLoadLatest={() => void loadLatest()}
      onGoBack={() => {
        if (ask(goBack)) goBack();
      }}
      onKeepEditing={() => setLeaving(null)}
      onConfirmLeave={() => {
        leaving?.();
        setLeaving(null);
      }}
    >
      {picker.dialog}
      {swap.dialog}
      {asking && (
        <SaveChangeDialog
          clientFirst={name}
          workoutName={detail.workout.name}
          summary={changeSummary(detail.workout.name, changes)}
          options={options}
          reach={choice.reach}
          everyone={detail.reach.everyone}
          also={also}
          ticked={choice.also}
          error={firstMessage(saveForm.formState.errors) ?? null}
          busy={busy}
          onReach={(r) => saveForm.setValue("reach", r)}
          onAlso={(key, on) =>
            saveForm.setValue(
              "also",
              on ? [...choice.also, key] : choice.also.filter((k) => k !== key),
            )
          }
          onSave={() =>
            void saveForm.handleSubmit((v) =>
              run({ kind: "save", values: v }),
            )()
          }
          onBack={() => {
            if (!busy) setAsking(false);
          }}
        />
      )}
    </ClientWorkoutEditor>
  );
}
