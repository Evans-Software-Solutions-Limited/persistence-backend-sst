import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { useRewriteNumbers } from "@/lib/useRewriteNumbers";
import { isCoachApiError } from "../api/coachApi";
import { coachKeys, useCoachApi, useOnline } from "../hooks/coachQueries";
import type { TargetNumbers } from "../lib/mealPlans";
import {
  TARGET_FIELDS,
  TARGET_SERVER_FIELDS,
  targetFormResolver,
  targetFormValues,
  toTargetNumbers,
  type TargetFormValues,
} from "../lib/planTargetsForm";
import { Dialog, Notice } from "../ui/parts";
import "./nutrition.css";

const LABEL: Record<(typeof TARGET_FIELDS)[number], string> = {
  dailyKcal: "Calories (kcal)",
  proteinG: "Protein (g)",
  carbsG: "Carbs (g)",
  fatG: "Fat (g)",
};

export interface TargetsDialogProps {
  title: string;
  sub: string;
  values: TargetFormValues;
  errors: Partial<Record<keyof TargetFormValues, string>>;
  busy: boolean;
  offline: boolean;
  error: string | null;
  /** Plan mode with targets set: go back to the client's own target. */
  clearLabel: string | null;
  onChange: (field: keyof TargetFormValues, text: string) => void;
  onSave: () => void;
  onClear: () => void;
  onClose: () => void;
}

/** PER-205 (C3.2a): calories and the three macros. Pure. */
export function TargetsDialog(p: TargetsDialogProps) {
  const id = useId();
  return (
    <Dialog title={p.title} onClose={p.onClose}>
      <p className="sub">{p.sub}</p>
      {p.offline && (
        <Notice tone="error">
          You’re offline. Saving targets needs a connection.
        </Notice>
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <form
        noValidate
        className="targets-form"
        onSubmit={(e) => {
          e.preventDefault();
          p.onSave();
        }}
      >
        {TARGET_FIELDS.map((f) => (
          <div key={f}>
            <label className="fl" htmlFor={`${id}-${f}`}>
              {LABEL[f]}
            </label>
            <input
              id={`${id}-${f}`}
              className="fld mono"
              inputMode="numeric"
              value={p.values[f]}
              aria-invalid={p.errors[f] ? "true" : undefined}
              aria-describedby={p.errors[f] ? `${id}-${f}-err` : undefined}
              onChange={(e) => p.onChange(f, e.target.value)}
            />
            {p.errors[f] && (
              <span id={`${id}-${f}-err`} className="err" role="alert">
                {p.errors[f]}
              </span>
            )}
          </div>
        ))}
        <div className="targets-actions">
          {p.clearLabel && (
            <button
              type="button"
              className="lk"
              disabled={p.busy || p.offline}
              onClick={p.onClear}
            >
              {p.clearLabel}
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={p.busy || p.offline}
          >
            {p.busy ? "Saving…" : "Save targets"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * "Edit targets" (a plan's own, for this client) and "Days without a plan"
 * Edit (the client's own target, through the coach target route, keeping
 * their water). A react-hook-form; the server keeps the final say and its
 * 422 lands on the field it names.
 */
export function TargetsContainer({
  mode,
  clientId,
  clientFirst,
  planName,
  assignmentId,
  initial,
  waterCups,
  onDone,
  onClose,
}: {
  mode: "plan" | "own";
  clientId: string;
  clientFirst: string;
  planName?: string;
  assignmentId?: string;
  initial: TargetNumbers | null;
  /** Own mode: the client's current water, sent back unchanged. */
  waterCups?: number;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const api = useCoachApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<TargetFormValues>({
    resolver: targetFormResolver,
    mode: "onChange",
    defaultValues: targetFormValues(initial),
  });
  const values = form.watch();
  useRewriteNumbers((inNewLanguage) =>
    TARGET_FIELDS.forEach((f) =>
      form.setValue(f, inNewLanguage(form.getValues(f))),
    ),
  );
  const errors = Object.fromEntries(
    TARGET_FIELDS.map((f) => [f, messageAt(form.formState.errors, f)]),
  ) as TargetsDialogProps["errors"];

  async function save(targets: TargetNumbers | null) {
    setBusy(true);
    setError(null);
    try {
      if (mode === "plan") {
        await api.setPlanTargets(clientId, assignmentId!, targets);
      } else {
        await api.setClientTarget(clientId, {
          ...targets!,
          waterCups: waterCups ?? 8,
        });
      }
      await queryClient.invalidateQueries({
        queryKey: coachKeys.clientMealPlans(clientId),
      });
      if (mode === "own") {
        // The client's own target re-scores their calorie adherence
        // (Overview, the roster and this tab's calories line).
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: coachKeys.clientAdherence(clientId),
          }),
          queryClient.invalidateQueries({ queryKey: coachKeys.roster }),
        ]);
      }
      onDone(
        mode === "own"
          ? `${clientFirst}’s own target updated`
          : targets
            ? "Plan targets saved"
            : `${planName ?? "This plan"} uses ${clientFirst}’s own target`,
      );
    } catch (e) {
      if (applyServerErrors(e, form.setError, TARGET_SERVER_FIELDS)) return;
      setError(
        isCoachApiError(e) && e.offline
          ? "You’re offline. Try again when you’re back online."
          : isCoachApiError(e) && e.status === 404
            ? `This plan isn’t with ${clientFirst} any more.`
            : "We couldn’t save those targets. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <TargetsDialog
      title={
        mode === "plan"
          ? `Targets for ${planName ?? "this plan"}`
          : "Days without a plan"
      }
      sub={
        mode === "plan"
          ? `Days ${clientFirst} follows this plan are measured against these.`
          : `${clientFirst}’s own target. Days without a plan are measured against it.`
      }
      values={values}
      errors={errors}
      busy={busy}
      offline={!online}
      error={error}
      clearLabel={
        mode === "plan" && initial ? `Use ${clientFirst}’s own target` : null
      }
      onChange={(field, text) =>
        form.setValue(field, text, { shouldDirty: true, shouldValidate: true })
      }
      onSave={() => void form.handleSubmit((v) => save(toTargetNumbers(v)))()}
      onClear={() => void save(null)}
      onClose={onClose}
    />
  );
}
