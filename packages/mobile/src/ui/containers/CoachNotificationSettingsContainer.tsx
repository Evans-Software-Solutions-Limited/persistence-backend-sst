import { translator } from "@persistence/i18n";
import { useEffect, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useForm } from "react-hook-form";
import type {
  CoachChannel,
  CoachNotificationSettings,
  CoachNotificationSettingsInput,
} from "@/domain/models/coachNotifications";
import {
  CHANNEL_LABELS,
  settingsRows,
  channelOptions,
  quietSummary,
} from "@/domain/services/coachNotifications.service";
import { applyValues, fieldMessages } from "@/shared/form";
import {
  DEFAULT_QUIET,
  coachNotificationSettingsResolver,
  quietInput,
  quietServerError,
  settingsToValues,
  type CoachNotificationSettingsValues,
} from "@/ui/forms/coachNotificationSettingsForms";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import {
  useCoachNotificationSettings,
  useSaveCoachNotificationSettings,
} from "@/ui/hooks/useCoachNotifications";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { CoachNotificationSettingsPresenter } from "@/ui/presenters/coachNotifications/CoachNotificationSettingsPresenter";
import { useT } from "@/ui/hooks/useT";

type TimeField = "quietFrom" | "quietUntil";
const TIME_FIELDS: TimeField[] = ["quietFrom", "quietUntil"];
const QUIET_FIELDS: (keyof CoachNotificationSettingsValues)[] = [
  "quietEnabled",
  "quietFrom",
  "quietUntil",
];

/** What one queued save changes: one channel, or the quiet-hours block. */
type SaveJob = { kind: "channel"; key: string } | { kind: "quiet" };
const fieldsOf = (job: SaveJob) =>
  job.kind === "channel" ? `channel:${job.key}` : "quiet";

/** The English, as the tests read it. */
export const CONFLICT_NOTICE = translator("en")("coach:settings.conflict");
export const OFFLINE_SAVE_ERROR = translator("en")(
  "coach:settings.saveOffline",
);
export const SAVE_ERROR = translator("en")("coach:settings.saveFailed");

/**
 * <CoachNotificationSettingsContainer> — C6e on iPhone (PER-131 part 2):
 * `GET/PUT /trainers/me/notification-settings`, opened from Notifications
 * (as on the web, #578). Reads are cache-first; saves need a connection
 * (design C D6 queues only marks), so controls are off while offline.
 *
 * The save design is the web's, after six rounds of review on #578:
 * - `desired` holds the latest value the coach chose for every field; each
 *   change updates it and queues a save.
 * - Saves run one at a time. Each builds its body from `desired` when it's
 *   sent, with the revision the last save returned, so nothing goes out
 *   stale.
 * - While saves are pending the form is left alone. When the queue drains,
 *   or the server copy changes with nothing pending, the form and `desired`
 *   reset to the server's copy, keeping only the time field being typed in.
 * - A 409 takes the server's copy and says so; a 400 about quiet hours
 *   lands on the time field; a failed save reverts only its own fields,
 *   unless a newer change to them is still queued.
 */
export function CoachNotificationSettingsContainer() {
  const t = useT();
  const router = useRouter();
  // C6e: opened from Coach You (PER-216), the back link reads "You".
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const q = useCoachNotificationSettings();
  const save = useSaveCoachNotificationSettings();
  const online = useOnlineStatus();
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<"saveOffline" | "saveFailed" | null>(null);
  const [openKind, setOpenKind] = useState<string | null>(null);
  const [quietOpen, setQuietOpen] = useState(false);

  const form = useForm<CoachNotificationSettingsValues>({
    resolver: coachNotificationSettingsResolver,
  });

  /** The time field the coach is typing in, if any. */
  const focused = useRef<TimeField | null>(null);
  /** The latest value the coach chose for every field. */
  const desired = useRef<CoachNotificationSettingsValues | null>(null);
  /** Changes held, queued or in flight. */
  const pending = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** A server refusal to show on a time field once the queue drains. */
  const fieldError = useRef<{ field: TimeField; message: string } | null>(null);
  /** The newest job queued for each set of fields. */
  const newest = useRef(new Map<string, number>());
  const jobCount = useRef(0);

  /** The server's latest copy, straight from the cache. */
  const cached = (): CoachNotificationSettings | null =>
    userId ? storage.getCachedCoachNotificationSettings(userId) : null;

  function resetTo(settings: CoachNotificationSettings) {
    const next = settingsToValues(settings);
    desired.current = settingsToValues(settings);
    // Quiet hours off on the server copy unmounts the time fields, and a
    // field that unmounts never blurs: it follows the server again.
    if (!settings.quietHours.enabled) focused.current = null;
    const typing = focused.current;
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

  // A new server copy with nothing pending (first load, a refetch, another
  // device): show it. While saves are pending, the drain shows the last one.
  const data = q.data;
  useEffect(() => {
    if (data && pending.current === 0) resetTo(data);
    // resetTo reads refs and the stable form; only the data matters here.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [data]);

  function wanted(): CoachNotificationSettingsValues {
    if (!desired.current) desired.current = settingsToValues(cached()!);
    return desired.current;
  }

  function bodyFor(job: SaveJob): CoachNotificationSettingsInput {
    const want = wanted();
    return job.kind === "channel"
      ? { channels: { [job.key]: want.channels[job.key]! } }
      : quietInput(want);
  }

  /** Count a change as pending from the moment the coach makes it. */
  function hold() {
    pending.current += 1;
    setError(null);
    setConflict(false);
  }

  function release() {
    pending.current -= 1;
    const latest = cached();
    if (pending.current === 0 && latest) resetTo(latest);
  }

  function enqueue(job: SaveJob): Promise<void> {
    const id = ++jobCount.current;
    newest.current.set(fieldsOf(job), id);
    queue.current = queue.current.then(() => sendNow(job, id)).finally(release);
    return queue.current;
  }

  async function sendNow(job: SaveJob, id: number) {
    const before = cached();
    if (!before) return;
    const result = await save({
      ...bodyFor(job),
      expectedRevision: before.revision,
    });
    if (result.ok) return;
    const e = result.error;
    if (e.status === 409) {
      // The hook already cached the server's copy when it came back.
      const latest = e.current ?? before;
      desired.current = settingsToValues(latest);
      if (!e.current) void q.refresh({ silent: true });
      setConflict(true);
      return;
    }
    // This change didn't save: its fields go back to the server's copy,
    // unless a newer change to the same fields is still queued.
    const want = wanted();
    const server = settingsToValues(before);
    if (newest.current.get(fieldsOf(job)) !== id) {
      // A newer job for these fields sends what the coach chose.
    } else if (job.kind === "channel") {
      want.channels = {
        ...want.channels,
        [job.key]: server.channels[job.key]!,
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
      e.code === "network" || e.code === "timeout"
        ? "saveOffline"
        : "saveFailed",
    );
  }

  async function changeChannel(kind: string, channel: CoachChannel) {
    hold();
    const channels = { ...form.getValues("channels"), [kind]: channel };
    applyValues(form, { ...form.getValues(), channels });
    form.clearErrors("channels");
    if (!(await form.trigger("channels"))) return release();
    const want = wanted();
    want.channels = { ...want.channels, [kind]: channel };
    await enqueue({ kind: "channel", key: kind });
  }

  async function changeQuiet(next: Partial<CoachNotificationSettingsValues>) {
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

  const s = q.data;
  const loadFailed = !s && q.error !== null;
  // Before the form has taken the loaded values, show them as loaded.
  const values = s
    ? { ...settingsToValues(s), ...form.watch() }
    : (form.watch() as Partial<CoachNotificationSettingsValues>);
  const channels = values.channels ?? {};

  return (
    <CoachNotificationSettingsPresenter
      rows={
        s
          ? settingsRows(s.defaults).map((r) => {
              const value: CoachChannel =
                channels[r.kind] ?? s.defaults[r.kind] ?? "push";
              return {
                kind: r.kind,
                label: r.label,
                value,
                valueLabel: CHANNEL_LABELS[value],
                options: channelOptions(s.emailAvailable, value).map((c) => ({
                  value: c,
                  label: CHANNEL_LABELS[c],
                })),
              };
            })
          : []
      }
      openKind={openKind}
      quietSummary={quietSummary({
        enabled: values.quietEnabled ?? false,
        from: values.quietFrom || null,
        until: values.quietUntil || null,
      })}
      quietOpen={quietOpen}
      quietEnabled={values.quietEnabled ?? false}
      quietFrom={values.quietFrom ?? ""}
      quietUntil={values.quietUntil ?? ""}
      errors={fieldMessages(form.formState.errors, ["quietFrom", "quietUntil"])}
      timeZone={s?.timeZone ?? ""}
      emailAvailable={s?.emailAvailable ?? false}
      disabled={!online}
      notice={
        !online && s
          ? t("coach:settings.saveOffline")
          : conflict
            ? t("coach:settings.conflict")
            : null
      }
      error={error ? t(`coach:settings.${error}`) : null}
      isLoading={!s && q.error === null}
      loadError={
        loadFailed
          ? online
            ? t("coach:settings.loadFailed")
            : t("coach:settings.loadOffline")
          : null
      }
      onBack={() => router.back()}
      backLabel={from === "you" ? t("coach:you.you") : t("notifications")}
      onRetry={() => {
        void q.refresh();
      }}
      onToggleRow={(kind) => setOpenKind((k) => (k === kind ? null : kind))}
      onChannel={(kind, channel) => {
        setOpenKind(null);
        void changeChannel(kind, channel);
      }}
      onToggleQuiet={() => setQuietOpen((o) => !o)}
      onQuietEnabled={(on) => {
        // The switch sits on the C6e row; turning it on shows the times.
        if (on) setQuietOpen(true);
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
      onQuietTimeDone={(field) => {
        if (focused.current === field) focused.current = null;
        // Unchanged from what the coach last chose: nothing to send.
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
