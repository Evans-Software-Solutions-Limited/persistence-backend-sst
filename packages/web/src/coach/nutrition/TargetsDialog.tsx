import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { useRewriteNumbers } from "@/lib/useRewriteNumbers";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { coachKeys, useCoachApi, useOnline } from "../hooks/coachQueries";
import type { TargetNumbers } from "../lib/mealPlans";
import {
  TARGET_FIELDS,
  targetFormResolver,
  targetFormValues,
  targetServerFields,
  toTargetNumbers,
  type TargetFormValues,
} from "../lib/planTargetsForm";
import { Dialog, Notice } from "../ui/parts";
import "./nutrition.css";

const LABEL = {
  dailyKcal: "webCoachTools:targets.dailyKcal",
  proteinG: "webCoachTools:targets.proteinG",
  carbsG: "webCoachTools:targets.carbsG",
  fatG: "webCoachTools:targets.fatG",
} as const satisfies Record<(typeof TARGET_FIELDS)[number], string>;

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
  const t = useT();
  const id = useId();
  return (
    <Dialog title={p.title} onClose={p.onClose}>
      <p className="sub">{p.sub}</p>
      {p.offline && (
        <Notice tone="error">{t("webCoachTools:targets.offline")}</Notice>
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
              {t(LABEL[f])}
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
            {t("common:cancel")}
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={p.busy || p.offline}
          >
            {p.busy
              ? t("webCoachTools:say.saving")
              : t("webCoachTools:targets.save")}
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
  const t = useT();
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
          ? t("webCoachTools:targets.ownUpdated", { name: clientFirst })
          : targets
            ? t("webCoachTools:targets.saved")
            : planName === undefined
              ? t("webCoachTools:targets.thisPlanUsesOwn", {
                  name: clientFirst,
                })
              : t("webCoachTools:targets.usesOwn", {
                  plan: planName,
                  name: clientFirst,
                }),
      );
    } catch (e) {
      if (applyServerErrors(e, form.setError, targetServerFields())) return;
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoachTools:sendPlan.retryOnline")
          : isCoachApiError(e) && e.status === 404
            ? t("webCoachTools:targets.notWith", { name: clientFirst })
            : t("webCoachTools:targets.saveFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <TargetsDialog
      title={
        mode !== "plan"
          ? t("webCoachTools:nutritionTab.daysWithout")
          : planName === undefined
            ? t("webCoachTools:nutritionTab.targetsForPlan")
            : t("webCoachTools:targets.titleFor", { plan: planName })
      }
      sub={
        mode === "plan"
          ? t("webCoachTools:targets.daysSub", { name: clientFirst })
          : t("webCoachTools:targets.ownSub", { name: clientFirst })
      }
      values={values}
      errors={errors}
      busy={busy}
      offline={!online}
      error={error}
      clearLabel={
        mode === "plan" && initial
          ? t("webCoachTools:targets.useOwn", { name: clientFirst })
          : null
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
