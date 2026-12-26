import {
  agreedOnly,
  consentWith,
  isLeftAsWritten,
  takesTyping,
  typedAnswer,
} from "@/domain/services/translationConsent.service";
import { useTranslationConsents } from "@/ui/hooks/useTranslationConsents";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { replyResolver, type ReplyValues } from "@/ui/forms/coachFormForms";
import { useLocalSearchParams, useRouter } from "expo-router";

import {
  compareRows,
  previousResponse,
  shortDate,
} from "@/domain/services/coachForms.service";
import {
  comingWorkouts,
  type ComingWorkout,
} from "@/domain/services/coachClientProgrammes.service";
import type { ClientWorkoutRow } from "@/domain/models/clientWorkout";
import { firstName } from "@/domain/services/coachQuickEdit.service";
import { useClientWorkoutEdit } from "@/state/client-workout-edit";
import { useCoachText } from "@/ui/components/translation/CoachText";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOpenClientWorkout } from "@/ui/hooks/useOpenClientWorkout";
import { useRefreshOnFocus } from "@/ui/hooks/useRefreshOnFocus";
import {
  useCoachFormResponses,
  useCoachFormsActions,
} from "@/ui/hooks/useCoachForms";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { FormResponsePresenter } from "@/ui/presenters/coachForms/FormResponsePresenter";
import { useT } from "@/ui/hooks/useT";

/**
 * Review one check-in: compare it with any earlier response to the same form
 * (the one before it by default), Mark reviewed, reply. Both writes queue
 * (idempotent on the server), so they work offline. The client's next
 * workouts open from here with these answers in view (PER-262, C14h).
 */
export function FormResponseContainer() {
  const t = useT();
  const router = useRouter();
  const {
    id: clientId,
    responseId,
    name,
  } = useLocalSearchParams<{
    id: string;
    responseId: string;
    name?: string;
  }>();
  const { api } = useAdapters();
  const who = firstName(name) ?? t("coach:words.thisClient");
  const responses = useCoachFormResponses(clientId ?? "");
  const actions = useCoachFormsActions({
    onLocalWrite: () => responses.reload(),
  });
  const online = useOnlineStatus();
  // PER-246: typed answers are translated only while the client agrees.
  const canType = !!responses.data?.some((r) =>
    r.version.questions.some(takesTyping),
  );
  const consents = useTranslationConsents({ enabled: canType });
  const consent = consentWith(consents.data, "coach", clientId);
  const list = useMemo(
    () => (responses.data ?? []).map((r) => agreedOnly(r, consent)),
    [responses.data, consent],
  );
  const response = list.find((r) => r.id === responseId) ?? null;
  const earlier = useMemo(
    () =>
      response
        ? list.filter(
            (r) =>
              r.formId === response.formId &&
              r.id !== response.id &&
              r.submittedAt < response.submittedAt,
          )
        : [],
    [list, response],
  );
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const compare =
    picked === undefined
      ? response
        ? previousResponse(list, response)
        : null
      : (earlier.find((r) => r.id === picked) ?? null);
  // The reply is a react-hook-form (PER-147); sending goes through it.
  const replyForm = useForm<ReplyValues>({
    resolver: replyResolver,
    defaultValues: { reply: "" },
  });
  const reply = replyForm.watch("reply");

  const review = async (text?: string) => {
    if (!clientId || !response) return;
    await actions.review(clientId, response.id, text);
    if (text !== undefined) replyForm.reset({ reply: "" });
    responses.reload();
  };

  // What the client does next (C14h). The answers read fine without it, so a
  // failure or no signal leaves the section out.
  const [workouts, setWorkouts] = useState<ClientWorkoutRow[]>([]);
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    if (!clientId) return;
    let alive = true;
    void api.getClientWorkouts(clientId).then((r) => {
      if (alive && r.ok) setWorkouts(r.value.workouts);
    });
    return () => {
      alive = false;
    };
  }, [api, clientId, visit, online]);

  const { openWorkout } = useOpenClientWorkout();
  const editKey = useRef<string | null>(null);
  useRefreshOnFocus(
    useCallback(() => {
      // The edit is over, saved or not: forget the answers it was given.
      if (editKey.current)
        useClientWorkoutEdit.getState().takeResult(editKey.current);
      editKey.current = null;
      setVisit((n) => n + 1);
    }, []),
  );

  const rows = (response ? compareRows(response, compare) : []).map((row) => ({
    ...row,
    notTranslated: isLeftAsWritten(
      [response, compare].map((r) => typedAnswer(r, row.id)),
      consent,
    ),
  }));
  const shownText = useCoachText();
  const onOpenWorkout = (w: ComingWorkout) => {
    if (!clientId) return;
    editKey.current = openWorkout({
      clientId,
      clientName: name ?? null,
      workoutId: w.workoutId,
      workoutName: w.name,
      origin: "checkIns",
      ask: {
        kind: "checkIn",
        // As they read here: the translation, unless the coach chose the
        // client's own words.
        answers: rows.map((r) => ({
          id: r.id,
          prompt: r.prompt,
          answer: shownText({
            original: r.latest,
            translation: r.latestTranslation,
          }).texts[0]!,
        })),
      },
    });
  };

  return (
    <FormResponsePresenter
      found={response !== null}
      clientName={name ?? null}
      changeLabel={t("coach:clientWorkout.checkIn.change", { name: who })}
      replyLabel={t("coach:clientWorkout.checkIn.replyTo", { name: who })}
      versionLabel={t("coach:clientWorkout.version", { name: who })}
      workouts={comingWorkouts(workouts)}
      onOpenWorkout={onOpenWorkout}
      title={response?.title ?? ""}
      dateLabel={response ? shortDate(response.submittedAt) : ""}
      late={response?.late === true}
      reviewedLabel={
        response?.reviewedAt
          ? t("coach:checkIns.reviewedOn", {
              day: shortDate(response.reviewedAt),
            })
          : null
      }
      rows={rows}
      compareOptions={earlier.map((r) => ({
        id: r.id,
        label: shortDate(r.submittedAt),
      }))}
      compareId={compare?.id ?? null}
      onCompare={setPicked}
      compareLabel={compare ? shortDate(compare.submittedAt) : null}
      reply={reply}
      onReply={(v) => replyForm.setValue("reply", v, { shouldDirty: true })}
      existingReply={response?.replyText ?? null}
      canMarkReviewed={response !== null && response.reviewedAt === null}
      onMarkReviewed={() => void review()}
      onSendReply={() => void replyForm.handleSubmit((v) => review(v.reply))()}
      offline={!online}
      onBack={() => router.back()}
    />
  );
}
