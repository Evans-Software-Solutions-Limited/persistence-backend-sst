import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { plainNumber } from "@/lib/locale";
import { useT } from "@/lib/useT";
import { useRewriteNumbers } from "@/lib/useRewriteNumbers";
import { isCoachApiError } from "../../api/coachApi";
import { Notice } from "../../ui/parts";
import { habitTarget } from "../sections/lib";
import { SectionLine, type SectionState } from "../sections/parts";
import { stateLine } from "../sections/stateLine";
import {
  habitResolver,
  habitServerFields,
  type HabitFormValues,
} from "./forms";
import { habitPlan, habitStats, habitsToAdd, type HabitChoice } from "./lib";
import type { HabitsMonth } from "./types";
import "./tabs.css";

/**
 * PER-218: the client's Habits tab on the web (C3.5c). Left, each habit's
 * last 4 weeks as two rows of 14 days and its count of 28, with "+ Add
 * habit". Right, This week (done, 4-week average, best streak) and the
 * habits' plans, under "Set by you" for the ones this coach set. Pure: the
 * container reads and saves.
 */
export function HabitsTabView({
  clientFirst,
  state,
  settingsHref,
  adding,
  onAdd,
  onCancelAdd,
  onSaveHabit,
}: {
  clientFirst: string;
  state: SectionState<HabitsMonth>;
  settingsHref: string;
  adding: boolean;
  onAdd: () => void;
  onCancelAdd: () => void;
  /** Throws when the API refuses; resolves when saved. */
  onSaveHabit: (values: HabitFormValues) => Promise<void>;
}) {
  const t = useT();
  const line = stateLine(state, {
    what: "habits",
    clientFirst,
    off: t("webCoach:overview.habitsOff", { name: clientFirst }),
    settingsHref,
  });
  const habits = state.kind === "ready" ? state.data.habits : [];
  const choices = habitsToAdd(habits);
  const stats = habitStats(habits);
  const mine = habits.filter((h) => h.setByYou);
  const theirs = habits.filter((h) => !h.setByYou);
  return (
    <div className="ctab-grid habits-grid">
      <section aria-labelledby="habits-head">
        <div className="ctab-head">
          <h2 id="habits-head" className="eb">
            {t("webCoach:habits.last4Weeks")}
          </h2>
          {state.kind === "ready" && choices.length > 0 && !adding && (
            <button type="button" className="lk ctab-lk" onClick={onAdd}>
              {t("webCoach:habits.addLink")}
            </button>
          )}
        </div>
        {adding && state.kind === "ready" && choices.length > 0 && (
          <AddHabitForm
            choices={choices}
            onCancel={onCancelAdd}
            onSave={onSaveHabit}
          />
        )}
        {line ??
          (habits.length === 0 ? (
            <SectionLine>
              {t("webCoach:overview.noHabits", { name: clientFirst })}
            </SectionLine>
          ) : (
            habits.map((h) => {
              const target = habitTarget(h);
              const name = target ? `${h.label} ${target}` : h.label;
              return (
                <div key={h.goalId} className="habit-row">
                  <span className="habit-name">{name}</span>
                  <span
                    className="habit-days"
                    role="img"
                    aria-label={t("webCoach:habits.doneOfLast", {
                      name,
                      done: h.daysDone,
                      count: h.days.length,
                    })}
                  >
                    {h.days.map((done, i) => (
                      <i key={i} data-done={done || undefined} />
                    ))}
                  </span>
                  <b className="mono habit-count">
                    {h.daysDone}/{h.days.length}
                  </b>
                </div>
              );
            })
          ))}
      </section>
      {state.kind === "ready" && habits.length > 0 && (
        <section aria-labelledby="habits-week-head">
          <div className="ctab-head">
            <h2 id="habits-week-head" className="eb">
              {t("webCoach:habits.thisWeek")}
            </h2>
          </div>
          <div className="strip habits-strip">
            <div>
              <b className="mono">
                {stats.thisWeek.done}
                <i>/{stats.thisWeek.of}</i>
              </b>
              <span>{t("webCoach:say.done")}</span>
            </div>
            <div>
              <b className="mono">
                {stats.avgPct}
                <i>%</i>
              </b>
              <span>{t("webCoach:habits.average")}</span>
            </div>
            <div>
              <b className="mono" style={{ color: "#fcd34d" }}>
                {stats.bestStreak}
                <i>{t("webCoach:habits.daysUnit")}</i>
              </b>
              <span>{t("webCoach:habits.bestStreak")}</span>
            </div>
          </div>
          <PlanList title={t("webCoach:habits.setByYou")} habits={mine} />
          <PlanList
            title={t("webCoach:habits.setBy", { name: clientFirst })}
            habits={theirs}
          />
        </section>
      )}
    </div>
  );
}

function PlanList({
  title,
  habits,
}: {
  title: string;
  habits: HabitsMonth["habits"];
}) {
  if (habits.length === 0) return null;
  return (
    <div className="habits-plans">
      <h3 className="eb">{title}</h3>
      {habits.map((h) => (
        <div key={h.goalId} className="habit-plan">
          <span>{h.label}</span>
          <b className="mono">{habitPlan(h)}</b>
        </div>
      ))}
    </div>
  );
}

function AddHabitForm({
  choices,
  onCancel,
  onSave,
}: {
  choices: HabitChoice[];
  onCancel: () => void;
  onSave: (values: HabitFormValues) => Promise<void>;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  // The view renders this form only while there is a habit left to add.
  const first = choices[0]!;
  const form = useForm<HabitFormValues>({
    resolver: habitResolver,
    defaultValues: {
      category: first.category,
      target: plainNumber(first.default),
    },
  });
  useRewriteNumbers((inNewLanguage) =>
    form.setValue("target", inNewLanguage(form.getValues("target"))),
  );
  const { errors, isSubmitting } = form.formState;
  const category = useWatch({ control: form.control, name: "category" });
  // A background refetch can take the picked habit off the list (it was
  // just set elsewhere). Fall back to the first one left, and move the
  // selection there.
  const picked = choices.find((c) => c.category === category);
  const choice = picked ?? first;
  useEffect(() => {
    if (picked) return;
    form.setValue("category", first.category);
    form.setValue("target", plainNumber(first.default));
  }, [picked, first, form]);

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSave(values);
    } catch (e) {
      if (applyServerErrors(e, form.setError, habitServerFields())) return;
      if (isCoachApiError(e) && e.status === 422) {
        form.setError("target", {
          type: "server",
          message: t("webCoach:habits.checkTarget"),
        });
        return;
      }
      setError(
        isCoachApiError(e) && e.code === "not_your_habit"
          ? t("webCoach:habits.notYours")
          : isCoachApiError(e) && e.offline
            ? t("webCoach:say.offlineRetry")
            : t("webCoach:habits.addFailed"),
      );
    }
  });

  return (
    <form
      noValidate
      className="habit-add"
      aria-label={t("webCoach:habits.add")}
      onSubmit={(e) => void submit(e)}
    >
      {error && <Notice tone="error">{error}</Notice>}
      <div className="habit-add-row">
        <div>
          <label className="fl" htmlFor="habit-category">
            {t("webCoach:habits.habit")}
          </label>
          <select
            id="habit-category"
            className="fld"
            {...form.register("category", {
              onChange: (e: { target: { value: string } }) => {
                const next = choices.find((c) => c.category === e.target.value);
                if (next) form.setValue("target", plainNumber(next.default));
              },
            })}
          >
            {choices.map((c) => (
              <option key={c.category} value={c.category}>
                {t(c.labelKey)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="fl" htmlFor="habit-target">
            {t("webCoach:habits.targetUnit", { unit: t(choice.unitKey) })}
          </label>
          <input
            id="habit-target"
            className="fld"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={!!errors.target}
            aria-describedby={errors.target ? "habit-target-err" : undefined}
            {...form.register("target")}
          />
          {errors.target?.message && (
            <span className="err" id="habit-target-err">
              {errors.target.message}
            </span>
          )}
        </div>
      </div>
      <div className="habit-add-actions">
        <button type="button" className="btn xs ghost" onClick={onCancel}>
          {t("common:cancel")}
        </button>
        <button type="submit" className="btn xs v" disabled={isSubmitting}>
          {isSubmitting
            ? t("webCoach:habits.adding")
            : t("webCoach:habits.add")}
        </button>
      </div>
    </form>
  );
}
