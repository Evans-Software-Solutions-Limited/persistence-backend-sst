import { type Translate, t as translate } from "@persistence/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, type UseFormSetError } from "react-hook-form";
import type {
  CoachSession,
  SessionKind,
  SessionScope,
  SessionWorkoutOption,
} from "@/domain/models/coachCalendar";
import type { CoachSessionWriteError } from "@/domain/ports/api.port";
import {
  ALL_KINDS,
  CLIENT_KINDS,
  bookedAttendees,
  firstNameOf,
  personName,
} from "@/domain/services/coachCalendar.service";
import { applyServerErrors, applyValues, fieldMessages } from "@/shared/form";
import {
  SCHEDULE_MESSAGE_FIELDS,
  SCHEDULE_REFUSALS,
  SCHEDULE_SERVER_FIELDS,
  WORKOUT_GONE,
  blankValues,
  earliestDay,
  isEmptyPatch,
  latestDay,
  nextHour,
  scheduleResolver,
  sessionValues,
  toNewSession,
  toPatch,
  type ScheduleValues,
} from "@/ui/forms/scheduleSessionForms";
import { useClientProgrammeWorkouts } from "@/ui/hooks/useClientProgrammeWorkouts";
import { useCoachSessionActions } from "@/ui/hooks/useCoachCalendar";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  ScheduleSheetPresenter,
  type ScheduleChooser,
} from "@/ui/presenters/coachCalendar/ScheduleSheetPresenter";
import { useT } from "@/ui/hooks/useT";

export type PickableClient = { id: string; name: string };

export type ScheduleTarget =
  | {
      mode: "create";
      /** From Client Detail (C4c): this client only. */
      client?: PickableClient;
      /** First suggested start; the next whole hour when absent. */
      start?: Date;
    }
  | { mode: "edit"; session: CoachSession };

const FIELDS = [
  "kind",
  "clientIds",
  "date",
  "time",
  "durationMin",
  "location",
  "videoUrl",
  "workoutId",
  "repeatWeeks",
  "repeatDays",
  "reminderMinutes",
  "notes",
] as const satisfies readonly (keyof ScheduleValues)[];

function newRequestKey(): string {
  return `ses-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** What the sheet says when a write is refused; null when a field says it. */
export function writeError(
  e: CoachSessionWriteError,
  setError: UseFormSetError<ScheduleValues>,
): string | null {
  if (e.serverCode === "workout_not_found") {
    setError("workoutId", { type: "server", message: WORKOUT_GONE });
    return null;
  }
  const known = e.serverCode ? SCHEDULE_REFUSALS[e.serverCode] : undefined;
  if (known) return known;
  if (
    applyServerErrors(e, setError, SCHEDULE_SERVER_FIELDS, {
      fieldsInMessage: SCHEDULE_MESSAGE_FIELDS,
    })
  ) {
    return null;
  }
  return translate("coach:schedule.saveFailed");
}

/** The same refusal, in the language on screen. */
function refusalText(e: CoachSessionWriteError, t: Translate): string {
  const known = e.serverCode ? SCHEDULE_REFUSALS[e.serverCode] : undefined;
  return known ?? t("coach:schedule.saveFailed");
}

/**
 * Schedule, or edit, a session on iPhone (C4c, PER-144 part 2). Owns the
 * react-hook-form and the write: online, 422/404 land on fields and a 409
 * shows the latest copy and says so; offline (or with no answer) the
 * booking is saved on the phone and queued.
 */
export function ScheduleSheetContainer({
  target,
  clients = null,
  onClose,
  onSaved,
  onLocalWrite,
  now = () => new Date(),
}: {
  target: ScheduleTarget;
  /** Active clients for "Who" (from the calendar); null from Client Detail. */
  clients?: PickableClient[] | null;
  onClose(): void;
  /** `open` is false when the sheet was closed before the save landed. */
  onSaved(message: string, saved: { startsAt: string; open: boolean }): void;
  onLocalWrite?: () => void;
  now?: () => Date;
}) {
  const t = useT();
  const online = useOnlineStatus();
  const actions = useCoachSessionActions({ online, onLocalWrite });
  const workoutsState = useWorkouts();
  const editing = target.mode === "edit" ? target.session : null;
  const fixedClient = target.mode === "create" ? (target.client ?? null) : null;
  const isNew = editing === null;
  const [idempotencyKey] = useState(newRequestKey);
  const [scope, setScope] = useState<SessionScope | null>(
    editing?.seriesId ? "this" : null,
  );
  const [chooser, setChooser] = useState<ScheduleChooser | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CoachSessionWriteError | null>(null);

  // The sheet mounts once per target, so its starting values are fixed.
  const [defaults] = useState<ScheduleValues>(() =>
    editing
      ? sessionValues(editing)
      : blankValues({
          clientIds: fixedClient ? [fixedClient.id] : [],
          start:
            (target.mode === "create" ? target.start : undefined) ??
            nextHour(now()),
        }),
  );
  const [resolver] = useState(() => scheduleResolver(isNew, now));
  const form = useForm<ScheduleValues>({ resolver, defaultValues: defaults });
  const values = form.watch();
  const errors = fieldMessages(form.formState.errors, FIELDS);

  const kinds: SessionKind[] = editing
    ? editing.kind === "own_training" || editing.attendees.length === 0
      ? ALL_KINDS
      : CLIENT_KINDS
    : fixedClient
      ? CLIENT_KINDS
      : ALL_KINDS;

  // PER-195 (C4c "Upper B · from Lean bulk"): one client's live
  // programme comes first, in programme order, then the coach's library.
  const booked = editing ? bookedAttendees(editing) : [];
  const oneClient =
    fixedClient?.id ??
    (editing
      ? booked.length === 1
        ? booked[0]!.clientId
        : null
      : values.clientIds.length === 1
        ? values.clientIds[0]!
        : null);
  const programme = useClientProgrammeWorkouts(oneClient);
  // The workout the coach chose by hand: kept, and still listed, when the
  // clients change and it is no longer one of the programme's.
  const pickedWorkout = useRef<SessionWorkoutOption | null>(null);
  const workouts = useMemo<SessionWorkoutOption[]>(() => {
    const fromPlan = programme.options;
    const planIds = new Set(fromPlan.map((w) => w.id));
    const mine = workoutsState.mine.workouts
      .filter((w) => !planIds.has(w.id))
      .map((w) => ({ id: w.id, name: w.name }));
    const all = [...fromPlan, ...mine];
    const kept = editing?.workout ?? pickedWorkout.current;
    return kept && !all.some((w) => w.id === kept.id) ? [kept, ...all] : all;
  }, [programme.options, workoutsState.mine.workouts, editing]);

  // A new session with one client starts on their Next, as C4c draws it,
  // until the coach picks a workout themselves. The default follows the
  // client: another client gets their own Next, and several clients (or
  // none) get no workout, so one client's programme is never booked for
  // another without the coach seeing it.
  const autoWorkout = useRef<string | null>(null);
  const handPicked = useRef(false);
  const next = programme.nextWorkoutId;
  useEffect(() => {
    if (!isNew || handPicked.current) return;
    const current = form.getValues("workoutId");
    if (current !== "" && current !== autoWorkout.current) return;
    autoWorkout.current = next;
    if (current !== (next ?? "")) form.setValue("workoutId", next ?? "");
  }, [form, isNew, next]);

  const names = useMemo(() => {
    const out: Record<string, string> = {};
    for (const c of clients ?? []) out[c.id] = c.name;
    if (fixedClient) out[fixedClient.id] = fixedClient.name;
    return out;
  }, [clients, fixedClient]);

  const title = editing
    ? t("coach:schedule.editSession")
    : fixedClient
      ? t("coach:schedule.titleWith", { name: firstNameOf(fixedClient.name) })
      : t("coach:schedule.schedule");
  const getsLabel = fixedClient
    ? t("coach:schedule.gets", { name: firstNameOf(fixedClient.name) })
    : booked.length === 1
      ? t("coach:schedule.gets", { name: firstNameOf(booked[0]!.name) })
      : values.clientIds.length === 1 && names[values.clientIds[0]!]
        ? t("coach:schedule.gets", {
            name: firstNameOf(names[values.clientIds[0]!]),
          })
        : t("coach:schedule.clientsGet");

  const closeAfterSave = useLeaveAfterSave();
  const submit = form.handleSubmit(async (v) => {
    setBusy(true);
    setError(null);
    // The plain name: "from Lean bulk" is only how the sheet offers it.
    const workoutName =
      workouts.find((w) => w.id === v.workoutId)?.name ?? null;
    try {
      if (editing) {
        const patch = toPatch(editing, v);
        if (isEmptyPatch(patch)) {
          onClose();
          return;
        }
        const result = await actions.edit(
          editing,
          patch,
          scope ?? "this",
          workoutName,
        );
        if (!result.ok) {
          setError(
            writeError(result.error, form.setError) === null
              ? null
              : result.error,
          );
          return;
        }
        let open = false;
        closeAfterSave(() => {
          open = true;
          onClose();
        });
        onSaved(
          result.queued
            ? translate("coach:schedule.savedOffline")
            : scope === "series" && result.sessions.length > 1
              ? translate("coach:schedule.updated", {
                  count: result.sessions.length,
                })
              : translate("coach:schedule.updatedOne"),
          { startsAt: editing.startsAt, open },
        );
        return;
      }
      const input = toNewSession(v);
      const result = await actions.create(input, {
        idempotencyKey,
        names,
        workoutName,
      });
      if (!result.ok) {
        setError(
          writeError(result.error, form.setError) === null
            ? null
            : result.error,
        );
        return;
      }
      let open = false;
      closeAfterSave(() => {
        open = true;
        onClose();
      });
      onSaved(
        result.queued
          ? translate("coach:schedule.scheduledOffline")
          : result.sessions.length > 1
            ? translate("coach:schedule.scheduled", {
                count: result.sessions.length,
              })
            : translate("coach:schedule.scheduledOne"),
        { startsAt: input.startsAt, open },
      );
    } finally {
      setBusy(false);
    }
  });

  const at = now();
  return (
    <ScheduleSheetPresenter
      visible
      title={title}
      mode={target.mode}
      values={values}
      errors={errors}
      onChange={(changed) => {
        if (changed.workoutId !== values.workoutId) {
          // A hand pick (None included) is the coach's: no default
          // replaces it.
          handPicked.current = true;
          pickedWorkout.current =
            workouts.find((w) => w.id === changed.workoutId) ?? null;
        }
        applyValues(form, changed);
      }}
      kinds={kinds}
      clients={isNew && !fixedClient ? (clients ?? []) : null}
      withNames={
        editing && booked.length > 0
          ? booked.map((a) => personName(a.name)).join(", ")
          : null
      }
      getsLabel={getsLabel}
      workouts={workouts}
      scope={scope}
      onScope={setScope}
      chooser={chooser}
      onChooser={setChooser}
      dateOpen={dateOpen}
      onDateOpen={setDateOpen}
      minDate={earliestDay(at)}
      maxDate={latestDay(at)}
      busy={busy}
      offline={!online}
      error={error ? refusalText(error, t) : null}
      onSubmit={() => void submit()}
      onClose={onClose}
    />
  );
}
