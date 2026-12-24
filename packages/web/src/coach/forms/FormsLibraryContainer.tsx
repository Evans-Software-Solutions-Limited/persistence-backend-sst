import { useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isCoachApiError, newIdempotencyKey } from "../api/coachApi";
import type { FormSchedule, RosterClient } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
  useRoster,
} from "../hooks/coachQueries";
import {
  defaultRule,
  editedElsewhere,
  groupLibrary,
  ruleBody,
  ruleOf,
} from "../lib/forms";
import { applyServerErrors, firstMessage } from "@/lib/form";
import { clockTime } from "../lib/people";
import { useT } from "@/lib/useT";
import {
  sendServerFields,
  sendResolver,
  type SendFormValues,
} from "../lib/ruleForm";
import { LoadError, Loading } from "../ui/parts";
import { FormPreview, FormsLibrary, SendDialog } from "./FormsLibrary";

/** The words a 422 `invalid_schedule` message names its field by. */
const SEND_FIELD_WORDS = [
  "clientIds",
  "weekday",
  "timeLocal",
  "dueAfterHours",
  "reminders",
  "afterHours",
] as const;

/** What the send dialog is doing: a new rule, or changing an existing one. */
type Sending =
  | { kind: "new"; formId: string }
  | { kind: "change"; formId: string; schedule: FormSchedule };

function errorText(e: unknown, offline: string, fallback: string): string {
  if (isCoachApiError(e) && e.offline) return offline;
  if (isCoachApiError(e)) return e.message;
  return fallback;
}

/**
 * Library → Forms (C10a) with the send dialog (C10c). Routes:
 * `/coach/library/forms`, `…/:formId`, `…/:formId/send?when=weekly`.
 */
export function FormsLibraryContainer() {
  const t = useT();
  const api = useCoachApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const { formId: routeFormId, action } = useParams();
  const [search] = useSearchParams();
  const roster = useRoster();

  const forms = useQuery({
    queryKey: coachKeys.forms,
    queryFn: () => api.forms(),
    networkMode: COACH_NETWORK_MODE,
  });
  const schedules = useQuery({
    queryKey: coachKeys.schedules,
    queryFn: () => api.formSchedules(),
    networkMode: COACH_NETWORK_MODE,
  });
  const stats = useQuery({
    queryKey: coachKeys.formStats,
    queryFn: () => api.formStats(),
    networkMode: COACH_NETWORK_MODE,
  });
  const [showTemplates, setShowTemplates] = useState(false);
  const templates = useQuery({
    queryKey: coachKeys.templates,
    queryFn: () => api.templates(),
    enabled: showTemplates,
    networkMode: COACH_NETWORK_MODE,
  });

  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The send dialog is a react-hook-form (PER-147). `start` is what it opens
  // with; a new `opening` number resets the form even when the values match
  // the last time it was open.
  const [start, setStart] = useState<
    (SendFormValues & { opening: number }) | null
  >(null);
  const openings = useRef(0);
  const sendForm = useForm<SendFormValues>({
    resolver: sendResolver,
    values: start ?? undefined,
  });
  const sendValues = sendForm.watch() as Partial<SendFormValues> & {
    opening?: number;
  };
  // Until the form has taken this opening's values, the dialog waits.
  const draftRule =
    start && sendValues.opening === start.opening
      ? (sendValues.rule ?? null)
      : null;
  const all = sendValues.all ?? false;
  const picked = sendValues.clientIds ?? [];
  const setPicked = (next: string[]) =>
    sendForm.setValue("clientIds", next, { shouldDirty: true });
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);

  const groups = useMemo(
    () => groupLibrary(forms.data ?? [], schedules.data),
    [forms.data, schedules.data],
  );
  const rows = useMemo(
    () => [
      ...groups.on_join,
      ...groups.repeating,
      ...groups.once,
      ...groups.on_end,
      ...groups.none,
    ],
    [groups],
  );
  const statsById = useMemo(
    () => new Map((stats.data?.forms ?? []).map((f) => [f.formId, f])),
    [stats.data],
  );
  const active: RosterClient[] = useMemo(
    () => (roster.data?.data ?? []).filter((c) => c.status === "active"),
    [roster.data],
  );

  const selected =
    rows.find((r) => r.form.id === routeFormId) ??
    (routeFormId ? null : (groups.repeating[0] ?? rows[0] ?? null));

  // Open the dialog when the route asks for it (once per route visit).
  const sending: Sending | null = (() => {
    if (!routeFormId || (action !== "send" && action !== "change")) return null;
    const row = rows.find((r) => r.form.id === routeFormId);
    if (!row) return null;
    if (action === "change" && row.schedules[0]) {
      return {
        kind: "change",
        formId: routeFormId,
        schedule: row.schedules[0],
      };
    }
    return { kind: "new", formId: routeFormId };
  })();
  const sendKey = sending
    ? `${sending.kind}:${sending.formId}:${search.get("when") ?? ""}`
    : null;
  if (sending && sendKey !== opened) {
    setOpened(sendKey);
    setSendError(null);
    openings.current += 1;
    if (sending.kind === "change") {
      const s = sending.schedule;
      setStart({
        opening: openings.current,
        rule: ruleOf(s),
        all: s.audience === "all_clients",
        // Paused clients stay on the rule: a target missing from `clientIds`
        // is excluded and loses its open requests (Inspector Brad, #555).
        clientIds: (s.clients ?? [])
          .filter((c) => c.status !== "excluded")
          .map((c) => c.clientId),
      });
    } else {
      // "+ Add form" on a client's Check-ins tab sends to that client.
      const forClient = search.get("client");
      setStart({
        opening: openings.current,
        rule: defaultRule(search.get("when") ?? "weekly"),
        all: false,
        clientIds: forClient ? [forClient] : [],
      });
    }
  }
  if (!sending && opened !== null) setOpened(null);

  if (forms.isPending || schedules.isPending) return <Loading />;
  if (!forms.data || !schedules.data) {
    return (
      <LoadError
        message={
          online
            ? t("webCoachTools:forms.loadFailed")
            : t("webCoachTools:forms.loadOffline")
        }
        onRetry={() => {
          void forms.refetch();
          void schedules.refetch();
        }}
      />
    );
  }

  const go = (path: string) => navigate(`/coach/library/forms${path}`);
  const backTo = search.get("client");
  const close = () =>
    backTo
      ? navigate(`/coach/clients/${backTo}/check-ins`)
      : go(routeFormId ? `/${routeFormId}` : "");

  async function submit(valid: SendFormValues) {
    if (!sending) return;
    const draftRule = valid.rule;
    setBusy(true);
    setSendError(null);
    setNotice(null);
    const audience: "all_clients" | "selected" =
      valid.all || draftRule.trigger === "on_join" ? "all_clients" : "selected";
    const body = {
      audience,
      ...(audience === "selected" ? { clientIds: valid.clientIds } : {}),
      ...ruleBody(draftRule),
    };
    try {
      if (sending.kind === "new") {
        await api.createSchedule(
          { formId: sending.formId, trigger: draftRule.trigger, ...body },
          newIdempotencyKey(),
        );
      } else {
        await api.patchSchedule(
          sending.schedule.id,
          body,
          sending.schedule.revision,
        );
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: coachKeys.schedules }),
        queryClient.invalidateQueries({ queryKey: coachKeys.formStats }),
        ...(backTo
          ? [
              queryClient.invalidateQueries({
                queryKey: coachKeys.clientForms(backTo),
              }),
            ]
          : []),
      ]);
      void close();
    } catch (e) {
      if (isCoachApiError(e) && e.code === "revision_conflict") {
        const current = e.body?.current as FormSchedule | undefined;
        if (current) {
          queryClient.setQueryData<FormSchedule[]>(coachKeys.schedules, (old) =>
            (old ?? []).map((s) => (s.id === current.id ? current : s)),
          );
        }
        void queryClient.invalidateQueries({ queryKey: coachKeys.schedules });
        setNotice(editedElsewhere());
        void close();
      } else if (
        !applyServerErrors(e, sendForm.setError, sendServerFields(), {
          fieldsInMessage: SEND_FIELD_WORDS,
        })
      ) {
        setSendError(
          errorText(
            e,
            t("webCoachTools:forms.sendOffline"),
            t("webCoachTools:forms.sendFailed"),
          ),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const sendingForm = sending
    ? forms.data.find((f) => f.id === sending.formId)
    : undefined;
  const previewForm = preview
    ? forms.data.find((f) => f.id === preview)
    : undefined;

  return (
    <>
      <FormsLibrary
        groups={groups}
        stats={statsById}
        totals={stats.data?.totals ?? null}
        selected={selected}
        templates={templates.data ?? (templates.isError ? [] : null)}
        showTemplates={showTemplates}
        showAllOutstanding={showAll}
        offlineAsOf={online ? null : clockTime(forms.dataUpdatedAt)}
        notice={notice}
        error={error}
        onSelect={(id) => {
          setShowAll(false);
          void go(`/${id}`);
        }}
        onNew={(when) =>
          navigate(`/coach/library/forms/new${when ? `?when=${when}` : ""}`)
        }
        onEdit={(id) => go(`/${id}/edit`)}
        onSend={(id) => go(`/${id}/send`)}
        onChange={(id) => go(`/${id}/change`)}
        onPreview={setPreview}
        onToggleTemplates={() => setShowTemplates((v) => !v)}
        onUseTemplate={async (key) => {
          setError(null);
          try {
            const created = await api.createFromTemplate(
              key,
              newIdempotencyKey(),
            );
            await queryClient.invalidateQueries({ queryKey: coachKeys.forms });
            void go(`/${created.id}/edit`);
          } catch (e) {
            setError(
              errorText(
                e,
                t("webCoachTools:forms.templateOffline"),
                t("webCoachTools:forms.templateFailed"),
              ),
            );
          }
        }}
        onToggleOutstanding={() => setShowAll((v) => !v)}
      />
      {sending && sendingForm && draftRule && (
        <SendDialog
          form={sendingForm}
          editing={sending.kind === "change"}
          rule={draftRule}
          all={all}
          selected={active.filter((c) => picked.includes(c.id))}
          candidates={active.filter((c) => !picked.includes(c.id))}
          busy={busy}
          error={sendError ?? firstMessage(sendForm.formState.errors) ?? null}
          onRule={(rule) =>
            sendForm.setValue("rule", rule, { shouldDirty: true })
          }
          onAll={(v) => sendForm.setValue("all", v, { shouldDirty: true })}
          onAdd={(id) => setPicked([...picked, id])}
          onRemove={(id) => setPicked(picked.filter((x) => x !== id))}
          onCancel={close}
          onSubmit={() => void sendForm.handleSubmit(submit)()}
        />
      )}
      {previewForm && (
        <FormPreview form={previewForm} onClose={() => setPreview(null)} />
      )}
    </>
  );
}
