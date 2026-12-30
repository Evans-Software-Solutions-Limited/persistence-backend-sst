import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useForm } from "react-hook-form";
import type {
  ClientWorkout,
  ClientWorkoutError,
  SavedClientWorkout,
  WorkoutChangeScope,
} from "@/domain/models/clientWorkout";
import {
  DURATION_MAX_SECONDS,
  DURATION_STEP_SECONDS,
  REST_MAX_SECONDS,
  addDraftSet,
  addedExercise,
  draftChanges,
  draftInputs,
  draftOf,
  nextSupersetGroup,
  plannedLine,
  removeDraftSet,
  setLabel,
  stepRest,
  stepSet,
  type DraftExercise,
} from "@/domain/services/clientWorkoutDraft.service";
import {
  alsoSwapInput,
  clientLeft,
  alsoSwapOptions,
  changesLine,
  lastTimeOf,
  openProblem,
  refusedLine,
  saveLabel,
  saveNote,
  saveOptions,
  setsText,
  versionLines,
  workoutRow,
} from "@/domain/services/clientWorkoutView.service";
import { clientAssignment } from "@/domain/services/coachClientProgrammes.service";
import {
  firstName,
  restLabel,
  workoutLine,
} from "@/domain/services/coachQuickEdit.service";
import { MAX_SETS, MAX_SET_REPS } from "@/domain/services/setTargets.service";
import { initialsOf } from "@/shared/utils";
import { messageAt } from "@/shared/form";
import {
  useClientWorkoutEdit,
  type ClientWorkoutOrigin,
} from "@/state/client-workout-edit";
import { keptClientWorkouts, workoutIds } from "@/state/kept-client-workouts";
import {
  applyWorkoutErrors,
  clientWorkoutResolver,
  type ClientWorkoutValues,
} from "@/ui/forms/clientWorkoutForm";
import { AddExercisePopover } from "@/ui/components/workouts/AddExercisePopover";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { useNoBackSwipeWhile } from "@/ui/hooks/useNoBackSwipeWhile";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { clientSessionHref } from "@/ui/hooks/useOpenClientWorkout";
import { useSwapChoices } from "@/ui/hooks/useSwapChoices";
import {
  CoachQuickEditPresenter,
  type AskedVM,
  type CoachQuickEditPresenterProps,
} from "@/ui/presenters/coach/CoachQuickEditPresenter";
import {
  QuickEditSheet,
  SaveChangeSheet,
  SwapExerciseSheet,
} from "@/ui/presenters/coach/ClientWorkoutSheets";
import { useT } from "@/ui/hooks/useT";
import { showPopUp } from "@/ui/components/foundation";

/**
 * PER-262 (canvas C14b–C14f, C14k, C14l): `/clients/[id]/quick-edit`, a
 * client's workout as their coach changes it. Opened from Training, a
 * check-in, a finished workout or a chat message (`useOpenClientWorkout`);
 * Quick edit is this screen on the client's next workout.
 *
 * The coach edits one draft of the whole workout, and one Save sends it with
 * who it's for. With no signal the draft is kept on the phone and Save waits;
 * it never saves by itself, because the workout may have moved on.
 */

type Loaded =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "problem"; error: ClientWorkoutError }
  | { status: "ready"; read: ClientWorkout; week: number | null };

/**
 * What's open over the list. One at a time: each is a sheet of its own, so one
 * steps aside for the next.
 */
type Mode = "list" | "exercise" | "swap" | "add" | "save";

const BACK_LABEL = {
  training: "coach:quickEdit.back",
  checkIns: "coachTools:response.back",
  messages: "back",
} as const satisfies Record<ClientWorkoutOrigin, string>;

const NONE: readonly string[] = [];

const isConnection = (e: ClientWorkoutError) => openProblem(e) === "offline";

export function CoachQuickEditContainer() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
    workoutId?: string;
    workoutName?: string;
    name?: string;
    editKey?: string;
  }>();
  const { id: clientId, workoutId, editKey } = params;
  const { api } = useAdapters();
  const userId = useAuth().session?.userId ?? null;
  const online = useOnlineStatus();
  const unit = useProfilePage().payload?.profile.weightUnit ?? "kg";
  const context = useClientWorkoutEdit((s) =>
    editKey ? s.contexts[editKey] : undefined,
  );
  const finish = useClientWorkoutEdit((s) => s.finish);
  const ask = context?.ask ?? null;
  const origin = context?.origin ?? "training";
  const replyFollows = origin === "messages" && ask?.kind === "message";
  const fullName = params.name ?? t("coach:calendar.client");
  const who = firstName(params.name) ?? t("coach:words.thisClient");

  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [reload, setReload] = useState(0);
  // The id to load by once the route's isn't the one: their version's, after
  // going back to the Library copy, or one that's gone.
  const liveId = useRef<string | null>(null);
  /**
   * Saved, and the screen is closing. `saving` stays on, so nothing on it can
   * be pressed again; only leaving works, in case it hasn't closed.
   */
  const [isSaved, setIsSaved] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  /** A copy of this draft is on the phone. */
  const isKept = useRef(false);

  const form = useForm<ClientWorkoutValues>({
    resolver: clientWorkoutResolver,
    defaultValues: { exercises: [], scope: "client", alsoSwap: [] },
  });
  const { exercises, scope, alsoSwap } = form.watch();

  const show = useCallback(
    (read: ClientWorkout, week: number | null, draft?: DraftExercise[]) => {
      // The narrowest one there is; "Everyone" is only ever the coach's pick.
      const first = saveOptions(read, "").find(
        (o) => o.enabled && o.scope !== "everyone",
      );
      form.reset({
        exercises: draft ?? draftOf(read.workout),
        scope: first?.scope ?? "client",
        alsoSwap: [],
      });
      setLoaded({ status: "ready", read, week });
    },
    [form],
  );

  useEffect(() => {
    // The account says which kept change is this coach's, so it comes first.
    if (!clientId || !userId) return;
    const mine = ++request.current;
    const stale = () => mine !== request.current;
    void (async () => {
      let opening = liveId.current ?? workoutId;
      if (!opening) {
        const all = await api.getClientWorkouts(clientId);
        if (stale()) return;
        if (!all.ok) return setLoaded({ status: "problem", error: all.error });
        opening = all.value.workouts.find((w) => w.isNext)?.workoutId;
        if (!opening) return setLoaded({ status: "empty" });
      }
      let read = await api.getClientWorkout(clientId, opening);
      const kept = await keptClientWorkouts.read(
        userId,
        clientId,
        read.ok ? workoutIds(read.value) : [opening],
      );
      // This id is gone, but the change was made on the same workout by
      // another: it opens there, and is dropped only once that's gone too.
      const others = kept
        ? workoutIds(kept.read).filter((id) => id !== opening)
        : [];
      for (const id of others) {
        if (stale()) return;
        if (read.ok || openProblem(read.error) !== "gone") break;
        read = await api.getClientWorkout(clientId, id);
        if (read.ok && !stale()) liveId.current = id;
      }
      if (stale()) return;
      if (!read.ok) {
        if (kept && isConnection(read.error)) {
          isKept.current = true;
          return show(kept.read, kept.week, kept.exercises);
        }
        if (
          kept &&
          (openProblem(read.error) === "gone" || clientLeft(read.error))
        )
          void keptClientWorkouts.drop(userId, clientId, workoutIds(kept.read));
        return setLoaded({ status: "problem", error: read.error });
      }
      if (kept) {
        isKept.current = true;
        const moved = kept.read.revision !== read.value.revision;
        setConflict(moved);
        show(moved ? kept.read : read.value, kept.week, kept.exercises);
      } else {
        show(read.value, null);
      }
      const programmeId = read.value.programme?.programmeId;
      if (!programmeId) return;
      // The week is the programme's, so it's read there; the line does
      // without it if that fails.
      const programme = await api.getProgram(programmeId);
      if (stale() || !programme.ok) return;
      const a = clientAssignment(programme.value, clientId);
      if (a)
        setLoaded((l) =>
          l.status === "ready"
            ? { ...l, week: a.weekOfProgramme?.week ?? a.currentWeek }
            : l,
        );
    })();
    const requests = request;
    return () => {
      requests.current++;
    };
  }, [api, clientId, workoutId, userId, reload, show]);

  const ready = loaded.status === "ready" ? loaded : null;
  const read = ready?.read ?? null;
  const week = ready?.week ?? null;
  const saved = useMemo(() => (read ? draftOf(read.workout) : []), [read]);
  const changes = useMemo(
    () => (read ? draftChanges(saved, exercises) : []),
    [read, saved, exercises],
  );
  const dirty = changes.length > 0;

  // Kept while there's no signal, and dropped once there's nothing to keep.
  const keep = useCallback(() => {
    if (!userId || !clientId || !read) return;
    isKept.current = true;
    void keptClientWorkouts.keep(userId, {
      clientId,
      openedId: workoutId,
      read,
      week,
      exercises,
    });
  }, [userId, clientId, workoutId, read, week, exercises]);
  const drop = useCallback(() => {
    isKept.current = false;
    if (userId && clientId && read)
      void keptClientWorkouts.drop(userId, clientId, workoutIds(read));
  }, [userId, clientId, read]);
  useEffect(() => {
    if (isSaved) return;
    if (dirty && !online) keep();
    else if (!dirty && isKept.current) drop();
  }, [isSaved, dirty, online, keep, drop]);

  const again = useCallback(() => {
    setLoaded({ status: "loading" });
    setConflict(false);
    setFailed(false);
    setReload((n) => n + 1);
  }, []);
  const loadLatest = useCallback(() => {
    if (!userId || !clientId || !read) return again();
    isKept.current = false;
    // What's on screen is out of date from here on: nothing to edit or start.
    setLoaded({ status: "loading" });
    // Dropped first, or the read would bring the old change back.
    void keptClientWorkouts
      .drop(userId, clientId, workoutIds(read))
      .then(again, again);
  }, [userId, clientId, read, again]);

  const [mode, setMode] = useState<Mode>("list");
  const [editing, setEditing] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const swapFromSheet = useRef(false);
  const index = exercises.findIndex((e) => e.key === editing);
  const current = index >= 0 ? exercises[index]! : null;

  const setExercises = useCallback(
    (next: DraftExercise[]) => {
      form.setValue("exercises", next, { shouldDirty: true });
      form.clearErrors("exercises");
      setFailed(false);
    },
    [form],
  );
  const change = (to: (e: DraftExercise) => DraftExercise) =>
    setExercises(exercises.map((e) => (e.key === editing ? to(e) : e)));

  // Nothing opens while a change is on its way: an edit made now would be lost.
  const openExercise = (at: number) => {
    const e = exercises[at];
    if (!e || saving) return;
    setEditing(e.key);
    setNoteOpen(e.note.length > 0);
    setMode("exercise");
  };
  const openSwap = (key: string, fromSheet: boolean) => {
    if (saving) return;
    setEditing(key);
    setPicked(null);
    swapFromSheet.current = fromSheet;
    setMode("swap");
  };
  // Closing a sheet in code to open another also calls its onClose, so a
  // dismiss only counts while its own sheet is the one open.
  const closing = (from: Mode, to: () => Mode) => () =>
    setMode((m) => (m === from ? to() : m));

  const swap = useSwapChoices({
    exerciseId: mode === "swap" ? (current?.exerciseId ?? null) : null,
    excludeIds: exercises.map((e) => e.exerciseId),
    doneIds: read?.doneExerciseIds ?? NONE,
    doneLabel: t("coach:clientWorkout.didBefore", { name: who }),
  });
  const chosen = swap.choices.find((c) => c.id === picked) ?? null;
  const onSwap = () => {
    if (!chosen) return;
    change((e) => ({ ...e, exerciseId: chosen.id, name: chosen.name }));
    setMode(swapFromSheet.current ? "exercise" : "list");
  };

  const onAdd = (
    chosenExercises: { id: string; name?: string }[],
    asSuperset = false,
  ) => {
    const next = [...exercises];
    const group =
      asSuperset && read && chosenExercises.length > 1
        ? nextSupersetGroup(read.workout, exercises)
        : null;
    for (const e of chosenExercises)
      next.push(
        addedExercise(
          next,
          { id: e.id, name: e.name ?? t("coach:quickEdit.exercise") },
          group,
        ),
      );
    setExercises(next);
    const only = chosenExercises.length === 1 ? next[next.length - 1]! : null;
    if (only) {
      setEditing(only.key);
      setNoteOpen(false);
    }
    setMode(only ? "exercise" : "list");
  };

  const leaveAfterSave = useLeaveAfterSave();
  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else
      router.replace({
        pathname: "/(app)/clients/[id]",
        params: { id: clientId, tab: "training" },
      } as never);
  }, [router, clientId]);

  const tellOpener = (
    value: SavedClientWorkout,
    reached: WorkoutChangeScope,
  ) => {
    if (!editKey || !clientId) return;
    finish(editKey, {
      clientId,
      changeId: value.changeId,
      workoutId: value.workoutId,
      workoutName: value.name,
      scope: reached,
      changes: value.changes,
    });
  };

  /**
   * The workout is as it was, but it can't be changed that way any more: the
   * client may have done the next one. Read what's still possible and leave
   * the change as it is, for the coach to pick again.
   */
  const readReach = async (was: ClientWorkout) => {
    const mine = request.current;
    const now = await api.getClientWorkout(clientId!, was.workout.id);
    if (mine !== request.current) return;
    if (now.ok && now.value.revision !== was.revision) {
      setConflict(true);
      setMode("list");
      return;
    }
    setFailed(true);
    if (!now.ok) return;
    setLoaded((l) => (l.status === "ready" ? { ...l, read: now.value } : l));
    const options = saveOptions(now.value, "").filter((o) => o.enabled);
    if (!options.some((o) => o.scope === form.getValues("scope")))
      form.setValue(
        "scope",
        options.find((o) => o.scope !== "everyone")?.scope ?? "client",
      );
  };

  /** A refused save or a refused way back: what the screen shows for it. */
  const refused = async (error: ClientWorkoutError) => {
    if (error.serverCode === "reach_unavailable") return readReach(read!);
    if (error.status === 409) {
      setConflict(true);
      setMode("list");
      return;
    }
    const problem = openProblem(error);
    if (problem === "gone") {
      // Opening it again finds it by its other id, or drops the change.
      if (dirty) keep();
      setMode("list");
      return again();
    }
    if (problem === "refused") {
      if (clientLeft(error)) drop();
      else if (dirty) keep();
      setMode("list");
      setLoaded({ status: "problem", error });
      return;
    }
    if (applyWorkoutErrors(error, exercises, form.setError)) {
      setMode("list");
      return;
    }
    if (problem === "offline" && dirty) keep();
    setFailed(true);
  };

  const onSave = form.handleSubmit(async (v) => {
    if (!read || !clientId || saving) return;
    setSaving(true);
    setFailed(false);
    const also =
      v.scope === "everyone" ? [] : alsoSwapInput(read, changes, v.alsoSwap);
    const result = await api.saveClientWorkout(clientId, read.workout.id, {
      revision: read.revision,
      scope: v.scope,
      exercises: draftInputs(read.workout, v.exercises),
      ...(also.length > 0 ? { alsoSwap: also } : {}),
      ...(replyFollows ? { replyFollows: true } : {}),
    });
    if (!result.ok) {
      await refused(result.error);
      return setSaving(false);
    }
    setIsSaved(true);
    drop();
    tellOpener(result.value, v.scope);
    setMode("list");
    leaveAfterSave(goBack);
  });

  const backToLibrary = async () => {
    if (!read || !clientId || saving) return;
    setSaving(true);
    const result = await api.removeClientWorkoutVersion(
      clientId,
      read.workout.id,
      {
        revision: read.revision,
        ...(replyFollows ? { replyFollows: true } : {}),
      },
    );
    if (!result.ok) {
      await refused(result.error);
      setSaving(false);
      const problem = openProblem(result.error);
      if (
        result.error.serverCode === "reach_unavailable" ||
        (result.error.status !== 409 &&
          (problem === "offline" || problem === "failed"))
      )
        showPopUp(t("coach:quickEdit.error.failed"));
      return;
    }
    tellOpener(result.value, read.version === "once" ? "next" : "client");
    // A reply can follow one change only, so chat hears about this one now.
    if (replyFollows) {
      setIsSaved(true);
      drop();
      return leaveAfterSave(goBack);
    }
    setSaving(false);
    liveId.current = result.value.workoutId;
    loadLatest();
  };
  const onBackToLibrary = () =>
    !saving &&
    showPopUp(
      t("coach:clientWorkout.backToLibrary"),
      dirty && read
        ? t("coach:clientWorkout.leaveBody", { workout: read.workout.name })
        : undefined,
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("coach:clientWorkout.backToLibrary"),
          style: "destructive",
          onPress: () => void backToLibrary(),
        },
      ],
    );

  // With no signal the change is kept, so there's nothing to lose by leaving.
  const asksToLeave = dirty && online && read !== null && !isSaved;
  const onBack = useCallback(() => {
    // Through the same check as the closing itself: once this screen is no
    // longer in front, another tap mustn't close the one behind it.
    if (isSaved) return leaveAfterSave(goBack);
    if (saving) return;
    if (!asksToLeave) return goBack();
    showPopUp(
      t("coach:clientWorkout.leaveTitle"),
      t("coach:clientWorkout.leaveBody", { workout: read!.workout.name }),
      [
        {
          text: t("coach:clientWorkout.keepEditing"),
          style: "cancel",
          look: "choice",
        },
        {
          text: t("coach:clientWorkout.leave"),
          style: "destructive",
          onPress: () => {
            drop();
            goBack();
          },
        },
      ],
    );
  }, [isSaved, leaveAfterSave, saving, asksToLeave, goBack, t, read, drop]);
  useNoBackSwipeWhile(asksToLeave || (saving && !isSaved));
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        // An open sheet closes first: its own handler takes it from here.
        if (mode !== "list" || (!asksToLeave && !saving)) return false;
        onBack();
        return true;
      });
      return () => sub.remove();
    }, [mode, asksToLeave, saving, onBack]),
  );

  const errors = form.formState.errors;
  const byKey = new Map(saved.map((e) => [e.key, e]));
  const rows = read
    ? exercises.map((e, i) => {
        const before = byKey.get(e.key) ?? null;
        return {
          ...workoutRow(e, {
            read,
            saved: before,
            edited: draftChanges(before ? [before] : [], [e]).length > 0,
            planned: plannedLine(e),
            unit,
          }),
          error: messageAt(errors, `exercises.${i}.exerciseId`) ?? null,
        };
      })
    : [];

  const openName = read?.workout.name ?? params.workoutName ?? "";
  const asked: AskedVM | null = !ask
    ? null
    : ask.kind === "checkIn"
      ? { ...ask, initials: initialsOf(fullName) }
      : {
          kind: "message",
          initials: initialsOf(fullName),
          lead:
            ask.exerciseName || openName
              ? t("coach:clientWorkout.asked", {
                  name: who,
                  exercise: ask.exerciseName || openName,
                })
              : who,
          text: t("coach:clientWorkout.quoted", { text: ask.text }),
        };

  const banner: CoachQuickEditPresenterProps["banner"] = !read
    ? null
    : conflict
      ? {
          tone: "warning",
          text: t("coach:clientWorkout.conflict"),
          action: {
            label: t("coach:clientWorkout.loadLatest"),
            onPress: loadLatest,
          },
        }
      : !online && dirty
        ? {
            tone: "warning",
            text: t("coach:clientWorkout.offline"),
            action: null,
          }
        : read.trainingNow
          ? {
              tone: "info",
              text: t("coach:clientWorkout.trainingNow", { name: who }),
              action: null,
            }
          : null;

  const problem = ((): CoachQuickEditPresenterProps["problem"] => {
    if (loaded.status !== "problem") return null;
    switch (openProblem(loaded.error)) {
      case "gone":
        return {
          title: params.workoutName
            ? t("coach:clientWorkout.goneTitle", {
                workout: params.workoutName,
                name: who,
              })
            : t("coach:quickEdit.error.gone"),
          text: ask ? t("coach:clientWorkout.goneBody", { name: who }) : "",
          action: {
            label: t("coach:clientWorkout.seeTraining", { name: who }),
            onPress: () =>
              router.replace({
                pathname: "/(app)/clients/[id]",
                params: {
                  id: clientId,
                  tab: "training",
                  ...(params.name ? { name: params.name } : {}),
                },
              } as never),
          },
        };
      case "refused":
        return {
          title: null,
          text: refusedLine(loaded.error.serverCode, who),
          action: null,
        };
      default:
        return {
          title: null,
          text: t("coach:quickEdit.loadFailed"),
          action: { label: t("tryAgain"), onPress: again },
        };
    }
  })();

  const last = current && read ? lastTimeOf(read, current.exerciseId) : null;
  const lastSets = last ? setsText(last.sets, unit) : null;
  const timed = current?.durationSeconds ?? null;
  const reach = read?.reach.everyone.changes.length ?? 0;
  const existingIds = exercises.map((e) => e.exerciseId);

  const sheets = read ? (
    <>
      <QuickEditSheet
        visible={mode === "exercise"}
        onClose={closing("exercise", () => "list")}
        exerciseName={current?.name ?? ""}
        lastTime={
          lastSets
            ? t("coach:clientWorkout.lastTime", { sets: lastSets })
            : null
        }
        clientNote={
          last?.notes
            ? t("coach:clientWorkout.clientSaid", {
                name: who,
                text: last.notes,
              })
            : null
        }
        sets={(current?.sets ?? []).map((s, i) => ({
          label: setLabel(current!, i),
          canStepDown:
            timed !== null ? timed >= 2 * DURATION_STEP_SECONDS : s.min > 1,
          canStepUp:
            timed !== null
              ? timed + DURATION_STEP_SECONDS <= DURATION_MAX_SECONDS
              : s.max < MAX_SET_REPS,
        }))}
        timed={timed !== null}
        canAddSet={(current?.sets.length ?? 0) < MAX_SETS}
        rest={restLabel(current?.restSeconds ?? 0)}
        canRestDown={(current?.restSeconds ?? 0) > 0}
        canRestUp={(current?.restSeconds ?? 0) < REST_MAX_SECONDS}
        note={current?.note ?? ""}
        noteOpen={noteOpen}
        noteLabel={t("coach:clientWorkout.addNote", { name: who })}
        canRemove={exercises.length > 1}
        onStep={(set, delta) => change((e) => stepSet(e, set, delta))}
        onAddSet={() => change(addDraftSet)}
        onRemoveSet={() => change(removeDraftSet)}
        onRest={(delta) => change((e) => stepRest(e, delta))}
        onSwapExercise={() => current && openSwap(current.key, true)}
        onOpenNote={() => setNoteOpen(true)}
        onNote={(note) => change((e) => ({ ...e, note }))}
        onRemove={() => {
          setExercises(exercises.filter((e) => e.key !== editing));
          setMode("list");
        }}
      />
      <SwapExerciseSheet
        visible={mode === "swap"}
        onClose={closing("swap", () =>
          swapFromSheet.current ? "exercise" : "list",
        )}
        exerciseName={current?.name ?? ""}
        query={swap.query}
        onQuery={swap.setQuery}
        status={swap.status}
        matches={swap.matches}
        choices={swap.choices}
        pickedId={chosen?.id ?? null}
        onPick={setPicked}
        onSwap={onSwap}
        onRetry={swap.retry}
      />
      <SaveChangeSheet
        visible={mode === "save"}
        onClose={closing("save", () => "list")}
        summary={changesLine(changes)}
        options={saveOptions(read, who)}
        scope={scope}
        onScope={(s) => form.setValue("scope", s)}
        alsoSwap={
          scope === "everyone" ? [] : alsoSwapOptions(read, changes, who)
        }
        ticked={alsoSwap}
        onTick={(tick) =>
          form.setValue(
            "alsoSwap",
            alsoSwap.includes(tick)
              ? alsoSwap.filter((x) => x !== tick)
              : [...alsoSwap, tick],
          )
        }
        note={saveNote(scope, who, reach)}
        saveLabel={saveLabel(scope, who, reach)}
        saving={saving}
        canSave={
          online &&
          saveOptions(read, who).some((o) => o.enabled && o.scope === scope)
        }
        error={failed ? t("coach:clientWorkout.save.failed") : null}
        onSave={() => void onSave()}
      />
      <AddExercisePopover
        visible={mode === "add"}
        onClose={closing("add", () => "list")}
        onAddExercises={(picks) => onAdd(picks)}
        onAddSuperset={(picks) => onAdd(picks, true)}
        existingExerciseIds={existingIds}
      />
    </>
  ) : undefined;

  return (
    <CoachQuickEditPresenter
      status={loaded.status}
      eyebrow={
        read?.isNext
          ? t("coach:quickEdit.clientNext", { name: fullName })
          : fullName
      }
      workoutName={openName}
      versionLabel={
        read?.version === "ongoing"
          ? t("coach:clientWorkout.version", { name: who })
          : null
      }
      line={
        read
          ? workoutLine(read.programme?.name ?? null, week, exercises.length)
          : ""
      }
      problem={problem}
      asked={asked}
      banner={banner}
      versionLines={read ? versionLines(read) : []}
      onBackToLibrary={
        read &&
        read.version !== "library" &&
        read.library &&
        online &&
        !conflict
          ? onBackToLibrary
          : null
      }
      rows={rows}
      canSave={dirty && online && !conflict && !saving}
      backLabel={t(BACK_LABEL[origin])}
      onBack={onBack}
      onSave={() => {
        setFailed(false);
        setMode("save");
      }}
      onOpenExercise={openExercise}
      onSwapExercise={(i) => openSwap(exercises[i]!.key, false)}
      onAddExercise={() => !saving && setMode("add")}
      // The saved workout is what starts, so not over an unsaved change, and
      // not while the client is in it. It takes this screen's place, so
      // leaving the session lands where the workout was opened.
      onStartSession={
        read && !dirty && !conflict && !saving && !read.trainingNow
          ? () =>
              router.replace(
                clientSessionHref({
                  workoutId: read.workout.id,
                  clientId,
                  clientName: params.name,
                }),
              )
          : null
      }
      sheet={sheets}
    />
  );
}
