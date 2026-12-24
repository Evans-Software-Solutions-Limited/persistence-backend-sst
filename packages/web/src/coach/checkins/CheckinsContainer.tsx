import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isCoachApiError } from "../api/coachApi";
import type {
  ClientFormEntry,
  ClientSetupInput,
  FormResponse,
  RosterClient,
} from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import { applyServerErrors, applyValues, firstMessage } from "@/lib/form";
import { useT } from "@/lib/useT";
import { clientOverride, clientRule, defaultRule } from "../lib/forms";
import { clockTime, firstName } from "../lib/people";
import { replyResolver, type ReplyValues } from "../lib/replyForm";
import { ruleServerFields, clientRuleResolver } from "../lib/ruleForm";
import type { EffectiveRule } from "../lib/schedule";
import { notificationKeys } from "../notifications/queries";
import { LoadError, Loading } from "../ui/parts";
import { AddFormDialog, CheckinsTab } from "./CheckinsTab";
import { ClientFormPanel } from "./ClientFormPanel";

/** The words a 422 `invalid_schedule` message names its field by. */
const RULE_FIELD_WORDS = [
  "weekday",
  "timeLocal",
  "dueAfterHours",
  "reminders",
  "afterHours",
] as const;

function failure(e: unknown, offline: string, fallback: string): string {
  if (isCoachApiError(e) && e.offline) return offline;
  if (isCoachApiError(e)) return e.message;
  return fallback;
}

/** The first weekly rule's form, else the first form (C3.3 default). */
function defaultForm(entries: ClientFormEntry[]): string | null {
  return (
    entries.find((e) => e.rules.some((r) => r.trigger === "weekly"))?.form.id ??
    entries[0]?.form.id ??
    null
  );
}

/**
 * Client → Check-ins (C3.3a) and the one-client set-up panel (C10j). Reads
 * the client's forms and response history; review and reply are idempotent
 * writes; set-up has no revision (last write wins).
 */
export function CheckinsContainer({ client }: { client: RosterClient }) {
  const t = useT();
  const api = useCoachApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const clientFirst = firstName(client.name);

  const entriesQ = useQuery({
    queryKey: coachKeys.clientForms(client.id),
    queryFn: () => api.clientForms(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const responsesQ = useQuery({
    queryKey: coachKeys.responses(client.id),
    queryFn: () => api.responses(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const libraryQ = useQuery({
    queryKey: coachKeys.forms,
    queryFn: () => api.forms(),
    networkMode: COACH_NETWORK_MODE,
  });

  const [formId, setFormId] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [panelFor, setPanelFor] = useState<string | null>(null);
  // The one-client rule (C10j) and the reply are react-hook-forms (PER-147).
  const ruleForm = useForm<EffectiveRule>({ resolver: clientRuleResolver });
  const draft = ruleForm.watch();
  const replyForm = useForm<ReplyValues>({
    resolver: replyResolver,
    defaultValues: { reply: "" },
  });
  const reply = replyForm.watch("reply");
  const [confirmStop, setConfirmStop] = useState(false);
  const [adding, setAdding] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const entries = useMemo(() => entriesQ.data ?? [], [entriesQ.data]);
  const history = useMemo(() => responsesQ.data?.data ?? [], [responsesQ.data]);
  const selectedFormId = formId ?? defaultForm(entries);
  const forForm = history.filter((r) => r.formId === selectedFormId);
  const shown = history.find((r) => r.id === shownId) ?? forForm[0] ?? null;
  const sameForm = shown
    ? history.filter((r) => r.formId === shown.formId)
    : [];
  const earlier = shown
    ? sameForm.filter((r) => r.submittedAt < shown.submittedAt)
    : [];
  const compareWith =
    earlier.find((r) => r.id === compareId) ?? earlier[0] ?? null;

  if (entriesQ.isPending || responsesQ.isPending) return <Loading />;
  if (!entriesQ.data || !responsesQ.data) {
    return (
      <LoadError
        message={
          online
            ? t("webCoach:checkins.loadFailed", { name: clientFirst })
            : t("webCoach:checkins.offlineLoad", { name: clientFirst })
        }
        onRetry={() => {
          void entriesQ.refetch();
          void responsesQ.refetch();
        }}
      />
    );
  }

  const panelEntry = entries.find((e) => e.form.id === panelFor) ?? null;

  function putResponse(updated: FormResponse) {
    queryClient.setQueryData<{
      data: FormResponse[];
      nextCursor: string | null;
    }>(
      coachKeys.responses(client.id),
      (old) =>
        old && {
          ...old,
          data: old.data.map((r) => (r.id === updated.id ? updated : r)),
        },
    );
  }

  async function review(replyText?: string) {
    if (!shown) return;
    setBusy(true);
    setError(null);
    try {
      putResponse(await api.reviewResponse(client.id, shown.id, replyText));
      // The review also clears its Today item (and marks its event read).
      void queryClient.invalidateQueries({ queryKey: notificationKeys.today });
      void queryClient.invalidateQueries({ queryKey: notificationKeys.feed });
      setReplyOpen(false);
      replyForm.reset({ reply: "" });
    } catch (e) {
      if (
        replyText !== undefined &&
        applyServerErrors(e, replyForm.setError, {
          replyText: {
            field: "reply",
            message: t("webCoach:checkins.replyTooLong"),
          },
        })
      ) {
        return;
      }
      setError(
        failure(
          e,
          t("webCoach:checkins.offlineReview"),
          t("webCoach:say.saveThatFailed"),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  /** One or more set-up writes, in order; the last answer is kept. */
  async function setup(
    inputs: ClientSetupInput | ClientSetupInput[],
    done: string,
    fromRuleForm = false,
  ) {
    if (!panelEntry) return;
    setBusy(true);
    setPanelError(null);
    let wrote = 0;
    try {
      let updated: ClientFormEntry | null = null;
      for (const input of Array.isArray(inputs) ? inputs : [inputs]) {
        updated = await api.clientFormSetup(
          client.id,
          panelEntry.form.id,
          input,
        );
        wrote += 1;
      }
      queryClient.setQueryData<ClientFormEntry[]>(
        coachKeys.clientForms(client.id),
        (old) =>
          updated
            ? (old ?? []).map((e) =>
                e.form.id === updated.form.id ? updated : e,
              )
            : (old ?? []).filter((e) => e.form.id !== panelEntry.form.id),
      );
      void queryClient.invalidateQueries({ queryKey: coachKeys.formStats });
      setPanelFor(null);
      setConfirmStop(false);
      setNotice(done);
    } catch (e) {
      setConfirmStop(false);
      // Some rules were already written: reload so the panel shows what the
      // server has (Inspector Brad, #555 sweep 4).
      if (wrote > 0) {
        void queryClient.invalidateQueries({
          queryKey: coachKeys.clientForms(client.id),
        });
      }
      if (
        fromRuleForm &&
        applyServerErrors(e, ruleForm.setError, ruleServerFields(), {
          fieldsInMessage: RULE_FIELD_WORDS,
        })
      ) {
        return;
      }
      setPanelError(
        failure(
          e,
          t("webCoach:checkins.offlineChanges"),
          t("webCoach:say.saveThatFailed"),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const sentIds = new Set(entries.map((e) => e.form.id));
  const addable = (libraryQ.data ?? []).filter(
    (f) => !f.archivedAt && !sentIds.has(f.id),
  );
  const reachingRules = (e: ClientFormEntry) =>
    e.rules.length > 0 ? e.rules : e.rule ? [e.rule] : [];

  return (
    <>
      <CheckinsTab
        clientId={client.id}
        clientFirst={clientFirst}
        entries={entries}
        history={history}
        selectedFormId={selectedFormId}
        shown={shown}
        compareWith={compareWith}
        earlier={earlier}
        replyOpen={replyOpen}
        reply={reply}
        busy={busy}
        offlineAsOf={online ? null : clockTime(entriesQ.dataUpdatedAt)}
        notice={notice}
        error={error ?? firstMessage(replyForm.formState.errors) ?? null}
        onOpenForm={(id) => {
          setFormId(id);
          setShownId(null);
          setCompareId(null);
          const entry = entries.find((e) => e.form.id === id);
          setPanelFor(id);
          ruleForm.reset(
            entry?.rule ? clientRule(entry.rule) : defaultRule("once"),
          );
          setConfirmStop(false);
          setPanelError(null);
          setNotice(null);
        }}
        onShow={(id) => {
          const r = history.find((x) => x.id === id);
          if (r) setFormId(r.formId);
          setShownId(id);
          setCompareId(null);
          setReplyOpen(false);
        }}
        onCompare={setCompareId}
        onAddForm={() => setAdding(true)}
        onReplyOpen={(open) => {
          setReplyOpen(open);
          replyForm.reset({ reply: open ? (shown?.replyText ?? "") : "" });
        }}
        onReply={(v) => replyForm.setValue("reply", v, { shouldDirty: true })}
        onSendReply={() =>
          void replyForm.handleSubmit((v) => review(v.reply.trim()))()
        }
        onMarkReviewed={() => void review()}
      />
      {panelEntry && (
        <ClientFormPanel
          clientFirst={clientFirst}
          entry={panelEntry}
          rule={draft}
          confirmStop={confirmStop}
          busy={busy}
          error={panelError ?? firstMessage(ruleForm.formState.errors) ?? null}
          onRule={(next) => applyValues(ruleForm, next)}
          onClose={() => setPanelFor(null)}
          onSave={() =>
            void ruleForm.handleSubmit((rule) =>
              setup(
                {
                  // Save writes only the edited rule, so it keeps that rule's
                  // own pause (Inspector Brad, #555 sweep 4).
                  status:
                    panelEntry.rule!.clientStatus === "paused"
                      ? "paused"
                      : "active",
                  // One rule at a time: without scheduleId the server applies
                  // the override to every live rule of the form (Inspector
                  // Brad, #555).
                  scheduleId: panelEntry.rule!.scheduleId,
                  override: clientOverride(panelEntry.rule!, rule),
                },
                t("webCoach:checkins.setUpDone", {
                  title: panelEntry.form.title,
                  name: clientFirst,
                }),
                true,
              ),
            )()
          }
          onPause={() =>
            void setup(
              // Each rule that reaches this client, keeping its own
              // override: the form shows Paused and can be resumed, and no
              // rule they aren't on gains a target (Inspector Brad, #555).
              reachingRules(panelEntry).map((r) => ({
                status: "paused" as const,
                scheduleId: r.scheduleId,
              })),
              t("webCoach:checkins.pausedDone", {
                title: panelEntry.form.title,
                name: clientFirst,
              }),
            )
          }
          onResume={() =>
            void setup(
              // Each rule that reaches this client, keeping its own
              // override: the form shows Paused and can be resumed, and no
              // rule they aren't on gains a target (Inspector Brad, #555).
              reachingRules(panelEntry).map((r) => ({
                status: "active" as const,
                scheduleId: r.scheduleId,
              })),
              t("webCoach:checkins.resumedDone", {
                title: panelEntry.form.title,
                name: clientFirst,
              }),
            )
          }
          onAskStop={() => setConfirmStop(true)}
          onKeep={() => setConfirmStop(false)}
          onStop={() =>
            void setup(
              { status: "excluded" },
              t("webCoach:checkins.stoppedDone", {
                title: panelEntry.form.title,
                name: clientFirst,
              }),
            )
          }
        />
      )}
      {adding && (
        <AddFormDialog
          clientFirst={clientFirst}
          forms={addable}
          onClose={() => setAdding(false)}
          onPick={(id) =>
            navigate(`/coach/library/forms/${id}/send?client=${client.id}`)
          }
        />
      )}
    </>
  );
}
