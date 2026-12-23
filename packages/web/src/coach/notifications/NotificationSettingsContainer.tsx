import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { t as translate } from "@persistence/i18n";
import { useQueryClient } from "@tanstack/react-query";
import { applyValues, fieldMessages } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import { useOnline } from "../hooks/coachQueries";
import { conflictNotice } from "../lib/draft";
import { LoadError, Loading } from "../ui/parts";
import { useNotificationsApi } from "./api";
import { SETTINGS_ROWS, channelLabel, channelOptions, clock } from "./lib";
import { notificationKeys, useNotificationSettings } from "./queries";
import {
  DEFAULT_QUIET,
  notificationSettingsResolver,
  quietInput,
  quietServerError,
  settingsToValues,
  type NotificationSettingsValues,
} from "./settingsForm";
import type {
  Channel,
  NotificationSettings,
  NotificationSettingsInput,
} from "./types";
import { NotificationSettingsView } from "./NotificationSettingsView";
import "./notifications.css";

type TimeField = "quietFrom" | "quietUntil";

/** The inputs' ids in the view, to tell which one has focus. */
const TIME_INPUT_IDS: Record<TimeField, string> = {
  quietFrom: "quiet-from",
  quietUntil: "quiet-until",
};

const TIME_FIELDS: TimeField[] = ["quietFrom", "quietUntil"];

const QUIET_FIELDS: (keyof NotificationSettingsValues)[] = [
  "quietEnabled",
  "quietFrom",
  "quietUntil",
];

/**
 * What one queued save changes: one row's channels (a row can cover more
 * than one kind, PER-201), or the quiet-hours block.
 */
type SaveJob = { kind: "channel"; keys: string[] } | { kind: "quiet" };

/** The fields a job saves, as one key (one row's channels, or quiet hours). */
const fieldsOf = (job: SaveJob) =>
  job.kind === "channel" ? `channel:${job.keys.join(",")}` : "quiet";

/**
 * Container for C6b (PER-131): `GET/PUT /trainers/me/notification-settings`.
 * Every change is checked by the form's resolver, then saved with the
 * settings' revision. A 409 loads the server's copy and says so; a 400 about
 * quiet hours lands on the time field.
 *
 * How saves and the form fit together (Inspector Brad, #578):
 * - `desired` holds the latest value the coach chose for every field. Each
 *   change updates it and queues a save.
 * - Saves run one at a time. Each builds its body from `desired` when it is
 *   sent (not when it was queued), with the revision the last save returned,
 *   so a later edit to the same field is what gets stored and nothing goes
 *   out stale.
 * - While saves are pending, the form is left alone (it already shows what
 *   the coach chose). When the queue drains, or the server copy changes with
 *   nothing pending (a refetch), the form and `desired` reset to the server's
 *   copy, keeping only the time field the coach is typing in.
 * - Time fields save when the coach leaves them; controls are disabled only
 *   offline.
 */
export function NotificationSettingsContainer() {
  const t = useT();
  const api = useNotificationsApi();
  const queryClient = useQueryClient();
  const online = useOnline();
  const q = useNotificationSettings();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<NotificationSettingsValues>({
    resolver: notificationSettingsResolver,
  });

  /** The time field the coach is typing in, if any. */
  const focused = useRef<TimeField | null>(null);
  /** The latest value the coach chose for every field. */
  const desired = useRef<NotificationSettingsValues | null>(null);
  /** Saves queued or in flight. */
  const pending = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** A server refusal to show on a time field once the queue drains. */
  const fieldError = useRef<{ field: TimeField; message: string } | null>(null);

  const cached = () =>
    queryClient.getQueryData<NotificationSettings>(notificationKeys.settings);

  /**
   * The field the coach is still typing in: only while its input really has
   * focus. A field that unmounted while focused (quiet hours turned off here
   * or on another device) no longer counts.
   */
  function typingField(): TimeField | null {
    const f = focused.current;
    if (f && document.activeElement?.id !== TIME_INPUT_IDS[f]) {
      focused.current = null;
      return null;
    }
    return f;
  }

  /**
   * Show the server's copy and make it what's desired, keeping only the time
   * field being typed in. A refused time was never sent, so its error goes
   * too, unless the coach is still typing in it.
   */
  function resetTo(settings: NotificationSettings) {
    const next = settingsToValues(settings);
    desired.current = settingsToValues(settings);
    const typing = typingField();
    if (typing) next[typing] = form.getValues(typing);
    form.reset(next, { keepErrors: true });
    form.clearErrors(TIME_FIELDS.filter((f) => f !== typing));
    const refused = fieldError.current;
    fieldError.current = null;
    if (refused) {
      form.setError(refused.field, {
        type: "server",
        message: refused.message,
      });
    }
  }

  // A new server copy with nothing pending (first load, a refetch): show it.
  // While saves are pending, the drain below shows the final copy instead.
  const data = q.data;
  useEffect(() => {
    if (data && pending.current === 0) resetTo(data);
    // resetTo reads refs and the stable form; only the data matters here.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [data]);

  function wanted(): NotificationSettingsValues {
    if (!desired.current) desired.current = settingsToValues(cached()!);
    return desired.current;
  }

  /** The body for a job, from what the coach wants now. */
  function bodyFor(job: SaveJob): NotificationSettingsInput {
    const want = wanted();
    return job.kind === "channel"
      ? {
          channels: Object.fromEntries(
            job.keys.map((k) => [k, want.channels[k]!]),
          ),
        }
      : quietInput(want);
  }

  /**
   * Count a change as pending from the moment the coach makes it, before its
   * (async) check, so a save landing meanwhile doesn't reset the form under it.
   */
  function hold() {
    pending.current += 1;
    // A new change starts afresh. Jobs never clear these, so a failure's
    // message survives the jobs queued behind it (Inspector Brad, #578).
    setError(null);
    setNotice(null);
  }

  /** One pending change is done; when none are left, show the server copy. */
  function release() {
    pending.current -= 1;
    const latest = cached();
    if (pending.current === 0 && latest) resetTo(latest);
  }

  /** The newest job queued for each set of fields. */
  const newest = useRef(new Map<string, number>());
  const jobCount = useRef(0);

  /** Queue a held change's save. `sendNow` never throws: the chain holds. */
  function enqueue(job: SaveJob): Promise<void> {
    const id = ++jobCount.current;
    newest.current.set(fieldsOf(job), id);
    queue.current = queue.current.then(() => sendNow(job, id)).finally(release);
    return queue.current;
  }

  async function sendNow(job: SaveJob, id: number) {
    const before = cached();
    if (!before) return;
    try {
      const saved = await api.putSettings({
        ...bodyFor(job),
        expectedRevision: before.revision,
      });
      queryClient.setQueryData(notificationKeys.settings, saved);
    } catch (e) {
      if (isCoachApiError(e) && e.code === "revision_conflict") {
        const latest = e.body?.current as NotificationSettings | undefined;
        queryClient.setQueryData(notificationKeys.settings, latest ?? before);
        // Another device won: what's desired becomes the server's copy, so
        // saves still queued send nothing stale.
        desired.current = settingsToValues(latest ?? before);
        if (!latest) void q.refetch();
        setNotice(conflictNotice());
        return;
      }
      // This change didn't save: what's desired for its fields goes back to
      // the server's copy, unless a newer change to the same fields is still
      // queued (Inspector Brad, #578): that one sends the coach's latest
      // choice, even when this job had already sent it. Others still go.
      const want = wanted();
      const server = settingsToValues(before);
      if (newest.current.get(fieldsOf(job)) !== id) {
        // A newer job for these fields will send what the coach chose.
      } else if (job.kind === "channel") {
        want.channels = {
          ...want.channels,
          ...Object.fromEntries(job.keys.map((k) => [k, server.channels[k]!])),
        };
      } else {
        want.quietEnabled = server.quietEnabled;
        want.quietFrom = server.quietFrom;
        want.quietUntil = server.quietUntil;
      }
      const onField = quietServerError(e);
      if (onField) {
        fieldError.current = onField;
        return;
      }
      setError(
        isCoachApiError(e) && e.offline
          ? translate("webCoach:notificationSettings.saveOffline")
          : translate("webCoach:notificationSettings.saveFailed"),
      );
    }
  }

  /** A channel change: checks only the channels, so a bad time never blocks it. */
  async function changeChannel(kinds: string[], channel: Channel) {
    hold();
    const chosen = Object.fromEntries(kinds.map((k) => [k, channel]));
    const channels = { ...form.getValues("channels"), ...chosen };
    applyValues(form, { ...form.getValues(), channels });
    form.clearErrors("channels");
    if (!(await form.trigger("channels"))) return release();
    const want = wanted();
    want.channels = { ...want.channels, ...chosen };
    await enqueue({ kind: "channel", keys: kinds });
  }

  /** A quiet-hours change: checks the quiet fields, then saves them. */
  async function changeQuiet(next: Partial<NotificationSettingsValues>) {
    hold();
    const values = { ...form.getValues(), ...next };
    applyValues(form, values);
    form.clearErrors(QUIET_FIELDS);
    if (!(await form.trigger(QUIET_FIELDS))) {
      // Nothing to send. Keep the refused time and its error on screen.
      pending.current -= 1;
      return;
    }
    const want = wanted();
    want.quietEnabled = values.quietEnabled;
    want.quietFrom = values.quietFrom;
    want.quietUntil = values.quietUntil;
    await enqueue({ kind: "quiet" });
  }

  if (q.isPending) return <Loading />;
  if (!q.data) {
    return (
      <LoadError
        message={
          online
            ? t("webCoach:notificationSettings.loadFailed")
            : t("webCoach:notificationSettings.loadOffline")
        }
        onRetry={() => void q.refetch()}
      />
    );
  }

  const s = q.data;
  // Before the form has taken the loaded values, show them as loaded.
  const values = { ...settingsToValues(s), ...form.watch() };
  const channels = values.channels;
  // Only kinds this server knows: a row for a kind it would refuse is left
  // out rather than offered.
  const rows = SETTINGS_ROWS.map((r) => ({
    ...r,
    kinds: r.kinds.filter((k) => k in s.defaults),
  })).filter((r) => r.kinds.length > 0);
  return (
    <NotificationSettingsView
      rows={rows.map((r) => {
        const kind = r.kinds[0]!;
        const value: Channel = channels[kind] ?? s.defaults[kind]!;
        return {
          kind,
          label: t(r.labelKey),
          value,
          options: channelOptions(s.emailAvailable, value).map((c) => ({
            value: c,
            label: channelLabel(c),
          })),
        };
      })}
      quietEnabled={values.quietEnabled}
      quietFrom={values.quietFrom}
      quietUntil={values.quietUntil}
      errors={fieldMessages(form.formState.errors, ["quietFrom", "quietUntil"])}
      timeZone={s.timeZone}
      emailAvailable={s.emailAvailable}
      offlineAsOf={online ? null : clock(new Date(q.dataUpdatedAt))}
      notice={notice}
      error={error}
      onChannel={(kind, channel) =>
        void changeChannel(
          rows.find((r) => r.kinds[0] === kind)?.kinds ?? [kind],
          channel,
        )
      }
      onQuietEnabled={(on) => {
        const v = form.getValues();
        void changeQuiet(
          on
            ? {
                quietEnabled: true,
                quietFrom: v.quietFrom || DEFAULT_QUIET.from,
                quietUntil: v.quietUntil || DEFAULT_QUIET.until,
              }
            : { quietEnabled: false },
        );
      }}
      onQuietTimeFocus={(field) => {
        focused.current = field;
      }}
      onQuietTime={(field, value) => {
        applyValues(form, { ...form.getValues(), [field]: value });
        form.clearErrors(field);
      }}
      onQuietTimeDone={() => {
        focused.current = null;
        // Unchanged from what the coach last chose (queued or saved): nothing
        // to send.
        const v = form.getValues();
        const want = wanted();
        if (
          v.quietFrom === want.quietFrom &&
          v.quietUntil === want.quietUntil
        ) {
          return;
        }
        void changeQuiet({});
      }}
    />
  );
}
