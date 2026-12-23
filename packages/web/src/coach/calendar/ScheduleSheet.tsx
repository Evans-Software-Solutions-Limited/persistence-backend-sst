import type { UseFormReturn } from "react-hook-form";
import { useT } from "@/lib/useT";
import { firstName } from "../lib/people";
import { Dialog, Notice } from "../ui/parts";
import { kindLabel, lengthLabel, reminderLabel, weekdayName } from "./lib";
import {
  LENGTH_OPTIONS,
  REMINDER_OPTIONS,
  REPEAT_OPTIONS,
  startsAtOf,
  type ScheduleValues,
} from "./scheduleForm";
import type { SessionKind, SessionScope, WorkoutOption } from "./types";
import "./calendar.css";

/**
 * C4c "Schedule with Sam" on the web (PER-144): a pure presenter over the
 * container's react-hook-form. Kind tabs, date and time, length and place,
 * linked workout, weekly repeat, and what the client gets (invite and
 * reminder).
 */

export interface PickableClient {
  id: string;
  name: string;
}

export interface ScheduleSheetProps {
  form: UseFormReturn<ScheduleValues>;
  mode: "create" | "edit";
  /** Kinds offered as tabs (Your training only from the calendar). */
  kinds: SessionKind[];
  /** Set when scheduling from Client Detail: no client picker. */
  fixedClient: PickableClient | null;
  /** The coach's active clients, for the picker (calendar only). */
  clients: PickableClient[];
  /** Read-only list of who is booked, on Edit. */
  bookedNames: string[];
  workouts: WorkoutOption[];
  /** The session's own workout on Edit, offered even if not in the list. */
  linkedWorkout?: WorkoutOption | null;
  /** Edit of a repeating session: this one, or this and later. */
  scope: SessionScope | null;
  onScope: (s: SessionScope) => void;
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
  onClose: () => void;
}

export function ScheduleSheet({
  form,
  mode,
  kinds,
  fixedClient,
  clients,
  bookedNames,
  workouts,
  linkedWorkout = null,
  scope,
  onScope,
  busy,
  error,
  onSubmit,
  onClose,
}: ScheduleSheetProps) {
  const t = useT();
  const { register, watch, setValue, formState } = form;
  const errors = formState.errors;
  const kind = watch("kind");
  const clientIds = watch("clientIds");
  const values = watch();
  const start = startsAtOf(values);
  const own = kind === "own_training";
  const title =
    mode === "edit"
      ? t("webCoach:schedule.editSession")
      : fixedClient
        ? t("webCoach:schedule.withName", {
            name: firstName(fixedClient.name),
          })
        : t("webCoach:schedule.title");
  const gets = fixedClient
    ? t("webCoach:schedule.nameGets", { name: firstName(fixedClient.name) })
    : bookedNames.length === 1
      ? t("webCoach:schedule.nameGets", { name: firstName(bookedNames[0]!) })
      : t("webCoach:schedule.clientsGet");

  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="cal-sheet"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div
          className="tabs"
          role="tablist"
          aria-label={t("webCoach:schedule.kind")}
        >
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => {
                setValue("kind", k, {
                  shouldDirty: true,
                  shouldValidate: false,
                });
                // Your training books no one: drop clients ticked in the
                // hidden Who list, or their error would block Schedule.
                if (k === "own_training" && clientIds.length > 0) {
                  setValue("clientIds", [], { shouldDirty: true });
                  form.clearErrors("clientIds");
                }
              }}
            >
              {kindLabel(k)}
            </button>
          ))}
        </div>

        {!own && !fixedClient && mode === "create" && (
          <fieldset className="cal-clients">
            <legend className="fl">{t("webCoach:schedule.who")}</legend>
            {clients.length === 0 ? (
              <span className="hint">{t("webCoach:schedule.noClients")}</span>
            ) : (
              clients.map((c) => (
                <label key={c.id} className="cal-check">
                  <input
                    type="checkbox"
                    checked={clientIds.includes(c.id)}
                    onChange={(e) =>
                      setValue(
                        "clientIds",
                        e.target.checked
                          ? [...clientIds, c.id]
                          : clientIds.filter((id) => id !== c.id),
                        { shouldDirty: true },
                      )
                    }
                  />
                  {c.name}
                </label>
              ))
            )}
            {errors.clientIds?.message && (
              <span className="err" role="alert">
                {errors.clientIds.message}
              </span>
            )}
          </fieldset>
        )}
        {mode === "edit" && bookedNames.length > 0 && (
          <Row
            label={t("webCoach:schedule.bookedWith")}
            value={bookedNames.join(", ")}
          />
        )}

        <div className="cal-pair">
          <Field
            label={t("webCoach:schedule.date")}
            error={errors.date?.message}
            wide
          >
            <input
              className="fld"
              type="date"
              aria-invalid={!!errors.date}
              {...register("date")}
            />
          </Field>
          <Field
            label={t("webCoach:schedule.time")}
            error={errors.time?.message}
          >
            <input
              className="fld"
              type="time"
              step={300}
              aria-invalid={!!errors.time}
              {...register("time")}
            />
          </Field>
        </div>
        <div className="cal-pair">
          <Field
            label={t("webCoach:schedule.length")}
            error={errors.durationMin?.message}
          >
            <select
              className="fld"
              aria-invalid={!!errors.durationMin}
              {...register("durationMin", { valueAsNumber: true })}
            >
              {lengthChoices(values.durationMin).map((m) => (
                <option key={m} value={m}>
                  {lengthLabel(m)}
                </option>
              ))}
            </select>
          </Field>
          {kind === "in_person" && (
            <Field
              label={t("webCoach:schedule.where")}
              error={errors.location?.message}
              wide
            >
              <input
                className="fld"
                placeholder={t("webCoach:schedule.studio")}
                aria-invalid={!!errors.location}
                {...register("location")}
              />
            </Field>
          )}
          {kind === "video" && (
            <Field
              label={t("webCoach:schedule.videoLink")}
              error={errors.videoUrl?.message}
              wide
            >
              <input
                className="fld"
                type="url"
                inputMode="url"
                placeholder={t("webCoach:schedule.linkPlaceholder")}
                aria-invalid={!!errors.videoUrl}
                {...register("videoUrl")}
              />
            </Field>
          )}
        </div>

        <label className="cal-row">
          <span>{t("webCoach:say.workout")}</span>
          <select
            className="fld"
            aria-label={t("webCoach:say.workout")}
            aria-invalid={!!errors.workoutId}
            {...register("workoutId")}
          >
            <option value="">{t("webCoach:schedule.none")}</option>
            {workoutChoices(workouts, linkedWorkout).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        {errors.workoutId?.message && (
          <span className="err" role="alert">
            {errors.workoutId.message}
          </span>
        )}

        {mode === "create" ? (
          <label className="cal-row">
            <span>{t("webCoach:schedule.repeats")}</span>
            <select
              className="fld"
              aria-label={t("webCoach:schedule.repeats")}
              {...register("repeatWeeks", { valueAsNumber: true })}
            >
              {REPEAT_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n === 1
                    ? t("webCoach:schedule.noRepeat")
                    : start
                      ? t("webCoach:schedule.weeklyOn", {
                          day: weekdayName(start),
                          count: n,
                        })
                      : t("webCoach:schedule.weekly", { count: n })}
                </option>
              ))}
            </select>
          </label>
        ) : (
          scope && (
            <div className="cal-row">
              <span>{t("webCoach:schedule.change")}</span>
              <div
                className="seg"
                role="group"
                aria-label={t("webCoach:schedule.change")}
              >
                <button
                  type="button"
                  aria-pressed={scope === "this"}
                  onClick={() => onScope("this")}
                >
                  {t("webCoach:schedule.thisSession")}
                </button>
                <button
                  type="button"
                  aria-pressed={scope === "series"}
                  onClick={() => onScope("series")}
                >
                  {t("webCoach:schedule.andLater")}
                </button>
              </div>
            </div>
          )
        )}

        {!own && (
          <label className="cal-row">
            <span>{gets}</span>
            <select
              className="fld"
              aria-label={gets}
              {...register("reminderMinutes", { valueAsNumber: true })}
            >
              {reminderChoices(values.reminderMinutes).map((m) => (
                <option key={m} value={m}>
                  {m === 0
                    ? t("webCoach:schedule.inviteOnly")
                    : t("webCoach:schedule.inviteReminder", {
                        time: reminderLabel(m),
                      })}
                </option>
              ))}
            </select>
          </label>
        )}

        <Field
          label={t("webCoach:say.notes")}
          error={errors.notes?.message}
          wide
        >
          <textarea
            className="fld"
            rows={2}
            aria-invalid={!!errors.notes}
            {...register("notes")}
          />
        </Field>

        {error && <Notice tone="error">{error}</Notice>}
        <button className="btn v" type="submit" disabled={busy}>
          {busy
            ? t("webCoach:say.saving")
            : mode === "edit"
              ? t("webCoach:say.save")
              : t("webCoach:schedule.title")}
        </button>
      </form>
    </Dialog>
  );
}

/** The coach's workouts, plus the session's own when the list lacks it. */
function workoutChoices(
  workouts: WorkoutOption[],
  linked: WorkoutOption | null,
): WorkoutOption[] {
  return linked && !workouts.some((w) => w.id === linked.id)
    ? [linked, ...workouts]
    : workouts;
}

/** The usual reminders, plus the session's own when it isn't one of them. */
function reminderChoices(current: number): number[] {
  return REMINDER_OPTIONS.includes(current) || !Number.isFinite(current)
    ? REMINDER_OPTIONS
    : [...REMINDER_OPTIONS, current].sort((a, b) => a - b);
}

/** The usual lengths, plus the session's own when it isn't one of them. */
function lengthChoices(current: number): number[] {
  return LENGTH_OPTIONS.includes(current) || !Number.isFinite(current)
    ? LENGTH_OPTIONS
    : [...LENGTH_OPTIONS, current].sort((a, b) => a - b);
}

function Field({
  label,
  error,
  wide,
  children,
}: {
  label: string;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={wide ? "cal-field wide" : "cal-field"}>
      <span className="fl">{label}</span>
      {children}
      {error && (
        <span className="err" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="cal-row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
