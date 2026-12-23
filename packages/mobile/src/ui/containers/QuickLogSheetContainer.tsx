import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import * as Haptics from "expo-haptics";
import { useFuelSheets } from "@/state/fuel-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useLogEntry } from "@/ui/hooks/useLogEntry";
import { useMealChoice } from "@/ui/hooks/useMealChoice";
import { useNutritionAiGate } from "@/ui/hooks/useNutritionAiGate";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import {
  SNAP_CAMERA_UNAVAILABLE,
  useSnapPhotoCapture,
} from "@/ui/hooks/useSnapPhotoCapture";
import { loggedAtNoonUtc } from "@/shared/utils";
import {
  quickLogDraft,
  quickLogFromLabel,
  type QuickLogValues,
} from "@/domain/services/userMeals.service";
import {
  QuickLogSheetPresenter,
  type QuickLogField,
  type QuickLogLabelLine,
} from "@/ui/presenters/fuel/QuickLogSheetPresenter";
import {
  EMPTY_QUICK_LOG as EMPTY,
  quickLogAccepts,
  quickLogResolver,
} from "@/ui/forms/fuelForms";

/** The line under the title (canvas N2e / N2d) and its error copy. */
export const QUICK_LOG_LABEL_HINT = "Or tap the camera to read a label";
export const QUICK_LOG_LABEL_READING = "Reading the label…";
export const QUICK_LOG_LABEL_READ = "Read from your photo · check the numbers";
export const QUICK_LOG_LABEL_FAILED =
  "Couldn't read this label. Type the numbers in.";
export const QUICK_LOG_LABEL_NONE =
  "Couldn't find a label in this photo. Type the numbers in.";
export const QUICK_LOG_LABEL_LIMIT =
  "Daily AI limit reached. It resets tomorrow; type the numbers in.";
export const QUICK_LOG_CAMERA_DENIED =
  "Camera access is off. Allow it in Settings, or type the numbers in.";
export const QUICK_LOG_PHOTO_UNREADABLE =
  "Couldn't read this photo. Try another one.";

type LabelState =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "read" }
  | { kind: "error"; message: string };

function labelLine(state: LabelState): QuickLogLabelLine {
  switch (state.kind) {
    case "idle":
      return { text: QUICK_LOG_LABEL_HINT, tone: "muted" };
    case "reading":
      return { text: QUICK_LOG_LABEL_READING, tone: "accent" };
    case "read":
      return { text: QUICK_LOG_LABEL_READ, tone: "accent" };
    case "error":
      return { text: state.message, tone: "warning" };
  }
}

/**
 * <QuickLogSheetContainer> — root-mounted N2e Quick log (PER-132, PER-176): a
 * one-off entry with typed calories (and optional name and macros), logged
 * offline-first into the chosen one of Your meals (`useMealChoice`, the
 * picker PER-174 shares with Snap and Search). The calories typed are what is
 * logged.
 *
 * The camera (N2d) reads a nutrition label with the photo estimate Snap
 * already uses (`estimateFromPhoto`, which reads a visible label's values for
 * the whole pack), and fills the form to check. Same rules as Snap: online
 * only, gated on AI access (the upgrade page otherwise), the one-tap Take
 * photo / Choose from library choice (`useSnapPhotoCapture`). A response for
 * an earlier open is dropped. An entry filled from a label is logged as an AI
 * estimate with the photo's confidence.
 */
export function QuickLogSheetContainer() {
  const { api } = useAdapters();
  const sheet = useFuelSheets((s) => s.sheet);
  const date = useFuelSheets((s) => s.date);
  const close = useFuelSheets((s) => s.close);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const visible = sheet === "quickLog";
  const choice = useMealChoice(visible);
  const meal = choice.meal;
  const logEntry = useLogEntry();
  const aiGate = useNutritionAiGate(visible);
  const online = useOnlineStatus();
  const { capture } = useSnapPhotoCapture();

  // react-hook-form holds what's typed (PER-147); Log is on while the schema
  // accepts it, and logging goes through the resolver.
  const form = useForm<QuickLogValues>({
    resolver: quickLogResolver,
    defaultValues: EMPTY,
  });
  useRewriteNumbers((again) => {
    for (const field of ["kcal", "protein", "carbs", "fat"] as const)
      form.setValue(field, again(form.getValues(field)));
  });
  const values = form.watch();
  const [label, setLabel] = useState<LabelState>({ kind: "idle" });
  const [amountLabel, setAmountLabel] = useState<string | null>(null);
  // The confidence of the label read that last filled the form; null when
  // the numbers were typed. Kept apart from `label` so a later attempt that
  // fails or is still reading doesn't log AI numbers as typed (Inspector
  // Brad, #662). Cleared only on open.
  const [aiConfidence, setAiConfidence] = useState<number | null>(null);
  // The current open / photo; a later open or photo makes older ones stale.
  const requestIdRef = useRef(0);
  // The request id of the photo in progress, or null. One photo at a time: a
  // second tap while the choice, camera or read is open is ignored (it must
  // not make the first one stale). Keyed to the request so an open clears
  // it, and a stale attempt settling later can't clear a newer one's.
  const cameraBusyRef = useRef<number | null>(null);

  useEffect(() => {
    requestIdRef.current += 1;
    cameraBusyRef.current = null;
    if (!visible) return;
    form.reset(EMPTY);
    setLabel({ kind: "idle" });
    setAmountLabel(null);
    setAiConfidence(null);
    // Only on open: later list changes must not reset a half-typed form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const draft = useMemo(() => quickLogDraft(values), [values]);

  const onClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);
  const startSave = useCloseAfterSave(visible, close);

  const readLabel = useCallback(
    async (requestId: number) => {
      const shot = await capture();
      if (requestId !== requestIdRef.current || !shot) return;
      if (shot.kind !== "photo") {
        setLabel({
          kind: "error",
          message:
            shot.kind === "cameraDenied"
              ? QUICK_LOG_CAMERA_DENIED
              : shot.kind === "cameraUnavailable"
                ? SNAP_CAMERA_UNAVAILABLE
                : QUICK_LOG_PHOTO_UNREADABLE,
        });
        return;
      }
      setLabel({ kind: "reading" });
      const result = await api.estimateFromPhoto({
        imageBase64: shot.photo.base64,
        mediaType: shot.photo.mediaType,
        mealType: meal.logSlot,
      });
      if (requestId !== requestIdRef.current) return;
      if (!result.ok) {
        setLabel({
          kind: "error",
          message:
            result.error.status === 429
              ? QUICK_LOG_LABEL_LIMIT
              : QUICK_LOG_LABEL_FAILED,
        });
        return;
      }
      const filled = quickLogFromLabel(result.value);
      if (!filled) {
        setLabel({ kind: "error", message: QUICK_LOG_LABEL_NONE });
        return;
      }
      form.reset(filled.values);
      setAmountLabel(filled.amountLabel);
      setAiConfidence(filled.confidence);
      setLabel({ kind: "read" });
    },
    [capture, api, meal.logSlot, form],
  );

  const onCamera = useCallback(async () => {
    // AI calls are online-only and never queue.
    if (!online || cameraBusyRef.current !== null) return;
    if (!aiGate.allowed) {
      aiGate.gateProps.onUpgrade();
      return;
    }
    const requestId = ++requestIdRef.current;
    cameraBusyRef.current = requestId;
    try {
      await readLabel(requestId);
    } finally {
      if (cameraBusyRef.current === requestId) cameraBusyRef.current = null;
    }
  }, [online, aiGate, readLabel]);

  const onLog = useCallback(async () => {
    if (draft.kcal === null) return;
    const save = startSave();
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await logEntry.mutate({
      ...choice.target,
      servings: 1,
      kcal: draft.kcal,
      proteinG: draft.proteinG,
      carbsG: draft.carbsG,
      fatG: draft.fatG,
      ...(draft.name ? { customName: draft.name } : {}),
      ...(aiConfidence !== null ? { aiEstimated: true, aiConfidence } : {}),
      loggedAt: loggedAtNoonUtc(date),
    });
    notifyMutated();
    save.close();
  }, [
    draft,
    choice.target,
    aiConfidence,
    logEntry,
    date,
    notifyMutated,
    startSave,
  ]);

  return (
    <QuickLogSheetPresenter
      visible={visible}
      onClose={onClose}
      values={values}
      onChange={(field: QuickLogField, value: string) =>
        form.setValue(field, value, { shouldDirty: true })
      }
      meals={choice.meals}
      selectedMealKey={meal.id}
      onSelectMeal={choice.setMealKey}
      warning={
        draft.mismatch && draft.kcal !== null && draft.macroKcal !== null
          ? `Your macros add up to ${draft.macroKcal} kcal. We'll log the ${Math.round(draft.kcal)} you typed.`
          : null
      }
      kcalLabel={
        draft.kcal !== null && draft.kcal > 0
          ? Math.round(draft.kcal).toLocaleString("en-GB")
          : ""
      }
      mealLabel={meal.name}
      ring={{
        kcal: draft.kcal ?? 0,
        proteinG: draft.proteinG,
        carbsG: draft.carbsG,
        fatG: draft.fatG,
      }}
      canLog={quickLogAccepts(values)}
      onLog={() => void form.handleSubmit(onLog)()}
      labelLine={labelLine(label)}
      amountLabel={amountLabel}
      onCamera={() => void onCamera()}
      cameraDisabled={!online || label.kind === "reading"}
      reading={label.kind === "reading"}
    />
  );
}
