import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { applyServerErrors, messageAt } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { FormResponse, RosterClient } from "../api/types";
import { useClientWorkouts } from "../clients/workout/api";
import { ClientGate } from "../clients/workout/ClientGate";
import { fromNextOn } from "../clients/workout/model";
import {
  checkInPath,
  clientWorkoutLink,
} from "../clients/workout/openClientWorkout";
import { refusal } from "../clients/workout/refusal";
import { useStillHere } from "../clients/workout/useLeaveGuard";
import { SavedChangeToast } from "../clients/workout/SavedChangeToast";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import { firstName } from "../lib/people";
import { replyResolver, type ReplyValues } from "../lib/replyForm";
import { BackLink, LoadError, Loading, Notice } from "../ui/parts";
import { CheckinReview, type CheckinReviewProps } from "./CheckinReview";
import { useReviewResponse } from "./useReviewResponse";

const checkInsPath = (clientId: string) =>
  `/coach/clients/${encodeURIComponent(clientId)}/check-ins`;

/** `/coach/clients/:clientId/check-ins/:responseId` (PER-262, C13i). */
export function CheckinReviewContainer() {
  const { responseId = "" } = useParams();
  return (
    <ClientGate>
      {(client) => (
        <Check
          key={`${client.id}:${responseId}`}
          client={client}
          responseId={responseId}
        />
      )}
    </ClientGate>
  );
}

function Check({
  client,
  responseId,
}: {
  client: RosterClient;
  responseId: string;
}) {
  const t = useT();
  const api = useCoachApi();
  const online = useOnline();
  const name = firstName(client.name);
  const responses = useQuery({
    queryKey: coachKeys.responses(client.id),
    queryFn: () => api.responses(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const history = responses.data?.data ?? [];
  const response = history.find((r) => r.id === responseId);
  // Only the newest come back, so an older one loads the list without it.
  // A list from before it was sent is checked again first.
  if (!response)
    return (
      <>
        <BackLink
          to={checkInsPath(client.id)}
          label={t("webCoach:say.checkIns")}
        />
        {responses.isPending || (responses.isFetching && !responses.isError) ? (
          <Loading />
        ) : !responses.isError ? (
          <Notice tone="info">
            {t("webCoachTools:clientWorkout.checkInUnavailable")}
          </Notice>
        ) : (
          <LoadError
            message={
              online
                ? t("webCoach:checkins.loadFailed", { name })
                : t("webCoach:checkins.offlineLoad", { name })
            }
            onRetry={() => void responses.refetch()}
          />
        )}
      </>
    );
  const before = history
    .filter(
      (r) =>
        r.formId === response.formId && r.submittedAt < response.submittedAt,
    )
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
  return (
    <>
      <Review client={client} response={response} before={before ?? null} />
      <SavedChangeToast clientFirst={name} />
    </>
  );
}

/** A reply being written, kept while the coach is in a workout. */
const draftKey = (responseId: string) =>
  ["coach", "reply-draft", responseId] as const;

function Review({
  client,
  response,
  before,
}: {
  client: RosterClient;
  response: FormResponse;
  before: FormResponse | null;
}) {
  const t = useT();
  const navigate = useNavigate();
  const stillHere = useStillHere();
  const queryClient = useQueryClient();
  const name = firstName(client.name);
  const review = useReviewResponse(client.id);
  const workouts = useClientWorkouts(client.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ReplyValues>({
    resolver: replyResolver,
    defaultValues: {
      reply:
        queryClient.getQueryData<string>(draftKey(response.id)) ??
        response.replyText ??
        "",
    },
  });

  function write(text: string) {
    form.clearErrors("reply");
    form.setValue("reply", text, { shouldDirty: true });
    queryClient.setQueryDefaults(draftKey(response.id), { gcTime: Infinity });
    queryClient.setQueryData(draftKey(response.id), text);
  }

  async function send(reply: string) {
    setBusy(true);
    setError(null);
    try {
      await review(response.id, reply);
      queryClient.removeQueries({ queryKey: draftKey(response.id) });
      // Opened a workout while it sent: leave the coach there.
      if (stillHere()) void navigate(checkInsPath(client.id));
    } catch (e) {
      const onField = applyServerErrors(e, form.setError, {
        replyText: {
          field: "reply",
          message: t("webCoach:checkins.replyTooLong"),
        },
      });
      if (!onField)
        setError(
          isCoachApiError(e)
            ? e.offline
              ? t("webCoach:checkins.offlineReview")
              : e.message
            : t("webCoach:say.saveThatFailed"),
        );
    } finally {
      setBusy(false);
    }
  }

  const list: CheckinReviewProps["workouts"] = workouts.isPending
    ? { line: <Loading /> }
    : !workouts.data
      ? {
          line: (
            <LoadError
              message={
                refusal(workouts.error, name) ??
                (isCoachApiError(workouts.error) && workouts.error.offline
                  ? t("webCoach:overview.offline.training", { name })
                  : t("webCoach:overview.loadFailed.training", { name }))
              }
              onRetry={() => void workouts.refetch()}
            />
          ),
        }
      : workouts.data.workouts.length === 0
        ? {
            line: (
              <span className="hint">
                {t("webCoach:clientProgrammes.none")}
              </span>
            ),
          }
        : fromNextOn(workouts.data.workouts).map((w, i) => ({
            key: `${w.programme?.programmeAssignmentId ?? ""}:${w.workoutId}:${i}`,
            name: w.name,
            isNext: w.isNext,
            link: clientWorkoutLink({
              clientId: client.id,
              workoutId: w.workoutId,
              workoutName: w.name,
              ask: { from: "check-in", responseId: response.id },
              returnTo: checkInPath(client.id, response.id),
            }),
          }));

  return (
    <CheckinReview
      clientId={client.id}
      clientFirst={name}
      checkInsHref={checkInsPath(client.id)}
      response={response}
      before={before}
      workouts={list}
      reply={form.watch("reply")}
      replyError={messageAt(form.formState.errors, "reply") ?? null}
      error={error}
      busy={busy}
      onReply={write}
      onSend={() => void form.handleSubmit((v) => send(v.reply.trim()))()}
    />
  );
}
