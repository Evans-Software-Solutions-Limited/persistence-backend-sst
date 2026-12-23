import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { Notice, OfflineBanner, Toggle } from "../ui/parts";
import { Dropdown } from "./Dropdown";
import type { Channel } from "./types";

/**
 * C6b · Notification settings (web): one dropdown per client event, quiet
 * hours, and a pointer to per-client mute in each client's Settings tab.
 * The canvas puts this page under You ("You · settings"): PER-217 moved it
 * to /coach/you/notifications, with You active in the rail and no back link.
 */

export interface ChannelRow {
  /** The row's key: its first server kind. */
  kind: string;
  label: string;
  value: Channel;
  options: { value: Channel; label: string }[];
}

export interface NotificationSettingsViewProps {
  rows: ChannelRow[];
  quietEnabled: boolean;
  quietFrom: string;
  quietUntil: string;
  errors: { quietFrom?: string; quietUntil?: string };
  timeZone: string;
  emailAvailable: boolean;
  offlineAsOf: string | null;
  notice: string | null;
  error: string | null;
  onChannel: (kind: string, channel: Channel) => void;
  onQuietEnabled: (on: boolean) => void;
  /** Typing in a time field: updates the form, saves nothing. */
  onQuietTime: (field: "quietFrom" | "quietUntil", value: string) => void;
  /** Entering a time field (the coach is typing in it). */
  onQuietTimeFocus: (field: "quietFrom" | "quietUntil") => void;
  /** Leaving a time field: checks and saves it (Inspector Brad, #578). */
  onQuietTimeDone: () => void;
}

function TimeField({
  id,
  label,
  value,
  error,
  disabled,
  onChange,
  onFocus,
  onBlur,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  disabled: boolean;
  onChange: (v: string) => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  return (
    <div className="nt-tfield">
      <label className="nt-tlabel" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="time"
        className="fld nt-time-input"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
      />
      {error && (
        <span id={`${id}-err`} className="err">
          {error}
        </span>
      )}
    </div>
  );
}

export function NotificationSettingsView(p: NotificationSettingsViewProps) {
  const t = useT();
  const offline = p.offlineAsOf !== null;
  // Not disabled while a save runs: saves queue in order (Inspector Brad, #578).
  const off = offline;
  return (
    <div className="nt-setpage">
      <header className="nt-sethead">
        <p className="eb">{t("webCoach:notificationSettings.eyebrow")}</p>
        <h1 className="h1">{t("webCoach:notificationSettings.title")}</h1>
        <span className="nt-setsub">
          {t("webCoach:notificationSettings.intro")}
        </span>
      </header>
      {offline && (
        <OfflineBanner
          subject={t("webCoach:notificationSettings.subject")}
          asOf={p.offlineAsOf}
        />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}

      <div className="nt-settings">
        <section
          aria-label={t("webCoach:notificationSettings.events")}
          className="nt-events"
        >
          {p.rows.map((r) => (
            <div className="nt-setrow" key={r.kind}>
              <span id={`ch-${r.kind}-label`} className="nt-setlabel">
                {r.label}
              </span>
              <Dropdown
                id={`ch-${r.kind}`}
                labelledBy={`ch-${r.kind}-label`}
                className="nt-dd-channel"
                value={r.value}
                muted={r.value === "off"}
                options={r.options}
                disabled={off}
                onChange={(v) => p.onChannel(r.kind, v)}
              />
            </div>
          ))}
        </section>

        <div className="nt-setside">
          <section aria-labelledby="quiet-h">
            <h2 id="quiet-h" className="eb nt-sideh">
              {t("webCoach:notificationSettings.quietHours")}
            </h2>
            <p className="nt-sidep">
              {t("webCoach:notificationSettings.quietWait")}
              {p.emailAvailable
                ? ` ${t("webCoach:notificationSettings.emailsArrive")}`
                : ""}
            </p>
            <div className="nt-quietrow">
              <span className="nt-setlabel" id="quiet-use">
                {t("webCoach:notificationSettings.useQuiet")}
              </span>
              <Toggle
                checked={p.quietEnabled}
                label={t("webCoach:notificationSettings.useQuiet")}
                disabled={off}
                onChange={p.onQuietEnabled}
              />
            </div>
            {p.quietEnabled && (
              <div className="nt-times">
                <TimeField
                  id="quiet-from"
                  label={t("webCoach:notificationSettings.from")}
                  value={p.quietFrom}
                  error={p.errors.quietFrom}
                  disabled={offline}
                  onChange={(v) => p.onQuietTime("quietFrom", v)}
                  onFocus={() => p.onQuietTimeFocus("quietFrom")}
                  onBlur={p.onQuietTimeDone}
                />
                <TimeField
                  id="quiet-until"
                  label={t("webCoach:notificationSettings.until")}
                  value={p.quietUntil}
                  error={p.errors.quietUntil}
                  disabled={offline}
                  onChange={(v) => p.onQuietTime("quietUntil", v)}
                  onFocus={() => p.onQuietTimeFocus("quietUntil")}
                  onBlur={p.onQuietTimeDone}
                />
              </div>
            )}
            <span className="hint">
              {t("webCoach:notificationSettings.timeZone", {
                zone: p.timeZone,
              })}
            </span>
          </section>

          <section aria-labelledby="per-client-h" className="nt-perclient">
            <h2 id="per-client-h" className="eb nt-sideh">
              {t("webCoach:notificationSettings.perClient")}
            </h2>
            <p className="nt-sidep">
              {t("webCoach:notificationSettings.perClientBefore")}{" "}
              <Link to="/coach/clients" className="nt-inline">
                {t("webCoach:notificationSettings.settingsTab")}
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
