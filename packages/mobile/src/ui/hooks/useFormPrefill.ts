import { useState } from "react";
import type { AthleteFormRequest } from "@/domain/models/athleteForms";
import {
  prefillAnswers,
  type PrefillAnswer,
} from "@/domain/services/formPrefill.service";
import { useAdapters } from "./useAdapters";

/**
 * PER-154 (C4f "Filled for you"): the answers this phone can fill in for a
 * request, from the training log (Train) and the Body weigh-ins cache. Read
 * once when the form opens, from local storage only, so it works offline.
 * The caller passes the signed-in user, so the read is ready on the first
 * render (the form's defaults are taken then).
 */
export function useFormPrefill(
  request: AthleteFormRequest,
  userId: string,
): PrefillAnswer[] {
  const { storage } = useAdapters();
  const [answers] = useState<PrefillAnswer[]>(() =>
    prefillAnswers(request.version.questions, request.trigger, {
      trainingLogSince: storage.getTrainingLogSince(userId),
      trainingLog: (range) => storage.getTrainingLog(userId, range),
      bodyTrend: storage.getCachedBodyTrend(userId),
    }),
  );
  return answers;
}
