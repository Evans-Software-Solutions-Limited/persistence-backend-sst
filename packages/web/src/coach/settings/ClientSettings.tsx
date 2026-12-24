import type { ReactNode } from "react";
import { CLIENT_SETTINGS_LIMITS } from "@persistence/form-limits";
import { useT } from "@/lib/useT";
import type { AlertMode, ClientSettings, FeatureKey } from "../api/types";
import type { CoachingDetail } from "../lib/settings";
import { Dialog, Notice, OfflineBanner, Toggle } from "../ui/parts";

/**
 * C3.9 · Client settings (web). Features for the client, alerts, coaching
 * details and ending coaching, per the board (C3.9a, PER-208); plus what the
 * coach tracks for adherence (tracked areas and a sessions-per-week target,
 * design B), added at Brad's request. The board's "Sam shares with you"
 * (PER-225) renders into `sharesSlot`.
 */

/** The ten C3.9a switches, in the board's order. Food logging is `nutrition`. */
const FEATURE_ROWS = [
  {
    key: "messages",
    titleKey: "webCoachTools:say.messages",
    subKey: "webCoachTools:coachSettings.feature.messages",
  },
  {
    key: "checkIns",
    titleKey: "webCoachTools:say.checkIns",
    subKey: "webCoachTools:coachSettings.feature.checkIns",
  },
  {
    key: "photos",
    titleKey: "webCoachTools:say.progressPhotos",
    subKey: "webCoachTools:coachSettings.feature.photos",
  },
  {
    key: "habits",
    titleKey: "webCoachTools:say.habits",
    subKey: "webCoachTools:coachSettings.feature.habits",
  },
  {
    key: "trainingPlan",
    titleKey: "webCoachTools:coachSettings.feature.trainingPlanTitle",
    subKey: "webCoachTools:coachSettings.feature.trainingPlan",
  },
  {
    key: "workoutLogging",
    titleKey: "webCoachTools:coachSettings.feature.workoutLoggingTitle",
    subKey: "webCoachTools:coachSettings.feature.workoutLogging",
  },
  {
    key: "mealPlans",
    titleKey: "webCoachTools:say.mealPlans",
    subKey: "webCoachTools:coachSettings.feature.mealPlans",
  },
  {
    key: "nutrition",
    titleKey: "webCoachTools:coachSettings.feature.nutritionTitle",
    subKey: "webCoachTools:coachSettings.feature.nutrition",
  },
  {
    key: "resources",
    titleKey: "webCoachTools:say.resources",
    subKey: "webCoachTools:coachSettings.feature.resources",
  },
  {
    key: "aiSummary",
    titleKey: "webCoachTools:coachSettings.feature.aiSummaryTitle",
    subKey: "webCoachTools:coachSettings.feature.aiSummary",
  },
] as const satisfies readonly {
  key: FeatureKey;
  titleKey: string;
  subKey: string;
}[];

const ALERTS = [
  { mode: "default", labelKey: "webCoachTools:coachSettings.alert.default" },
  { mode: "mute", labelKey: "webCoachTools:coachSettings.alert.mute" },
  {
    mode: "everything",
    labelKey: "webCoachTools:coachSettings.alert.everything",
  },
] as const satisfies readonly { mode: AlertMode; labelKey: string }[];

const SESSIONS_MIN = CLIENT_SETTINGS_LIMITS.sessionsPerWeekMin;
const SESSIONS_MAX = CLIENT_SETTINGS_LIMITS.sessionsPerWeekMax;

export interface ClientSettingsViewProps {
  clientFirst: string;
  settings: ClientSettings;
  busy: boolean;
  offlineAsOf: string | null;
  notice: string | null;
  error: string | null;
  confirmEnd: boolean;
  ending: boolean;
  /** C3.9a "Coaching": Client since, Type, Seat (only the known ones). */
  details: CoachingDetail[];
  /**
   * C3.9a "Sam shares with you" (PER-225, `SharesWithYou`); nothing is
   * drawn while the Client Detail read is loading or failed.
   */
  sharesSlot?: ReactNode;
  onTrackTraining: (on: boolean) => void;
  onTrackCalories: (on: boolean) => void;
  onSessions: (n: number) => void;
  onFeature: (key: FeatureKey, on: boolean) => void;
  onAlert: (mode: AlertMode) => void;
  onAskEnd: () => void;
  onConfirmEnd: () => void;
  onKeep: () => void;
}

function Eyebrow({ children }: { children: string }) {
  return (
    <h2 className="eb" style={{ marginBottom: 8 }}>
      {children}
    </h2>
  );
}

function SwitchRow({
  title,
  sub,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  sub?: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "10px 0",
        borderBottom: "1px solid var(--line-3)",
      }}
    >
      <span style={{ flex: 1 }}>
        <b style={{ display: "block", fontSize: 14, fontWeight: 600 }}>
          {title}
        </b>
        {sub && (
          <span style={{ fontSize: 12, color: "var(--muted)" }}>{sub}</span>
        )}
      </span>
      <Toggle
        checked={checked}
        label={title}
        onChange={onChange}
        disabled={disabled}
      />
    </div>
  );
}

export function ClientSettingsView(p: ClientSettingsViewProps) {
  const t = useT();
  const name = p.clientFirst;
  const offline = p.offlineAsOf !== null;
  const off = offline || p.busy;
  const s = p.settings;
  const sessions = s.sessionsPerWeek ?? 3;
  return (
    <>
      {offline && (
        <OfflineBanner subject={p.clientFirst} asOf={p.offlineAsOf} />
      )}
      {p.notice && <Notice tone="info">{p.notice}</Notice>}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <div className="grid-3">
        <section
          aria-label={t("webCoachTools:coachSettings.featuresFor", { name })}
        >
          <Eyebrow>
            {t("webCoachTools:coachSettings.featuresFor", { name })}
          </Eyebrow>
          {FEATURE_ROWS.map((f) => (
            <SwitchRow
              key={f.key}
              title={t(f.titleKey)}
              sub={t(f.subKey)}
              checked={s.features[f.key] !== false}
              disabled={off}
              onChange={(v) => p.onFeature(f.key, v)}
            />
          ))}
          <span
            style={{
              fontSize: 11.5,
              lineHeight: "16px",
              color: "var(--muted)",
            }}
          >
            {t("webCoachTools:coachSettings.offHides", { name })}
          </span>
        </section>

        <div>
          {p.sharesSlot}
          <section
            aria-label={t("webCoachTools:coachSettings.trackedFor", { name })}
          >
            <Eyebrow>
              {t("webCoachTools:coachSettings.trackedFor", { name })}
            </Eyebrow>
            <SwitchRow
              title={t("webCoachTools:say.training")}
              sub={t("webCoachTools:coachSettings.trainingSub")}
              checked={s.trackTraining}
              disabled={off}
              onChange={p.onTrackTraining}
            />
            {s.trackTraining && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--line-3)",
                }}
              >
                <span
                  style={{ flex: 1, fontSize: 14, fontWeight: 500 }}
                  id="sessions-label"
                >
                  {t("webCoachTools:coachSettings.sessionsAWeek")}
                </span>
                <button
                  type="button"
                  className="day"
                  aria-label={t("webCoachTools:coachSettings.fewer")}
                  disabled={off || sessions <= SESSIONS_MIN}
                  onClick={() => p.onSessions(sessions - 1)}
                >
                  −
                </button>
                <output
                  className="mono"
                  aria-labelledby="sessions-label"
                  style={{
                    minWidth: 24,
                    textAlign: "center",
                    fontSize: 18,
                    fontWeight: 700,
                  }}
                >
                  {sessions}
                </output>
                <button
                  type="button"
                  className="day"
                  aria-label={t("webCoachTools:coachSettings.more")}
                  disabled={off || sessions >= SESSIONS_MAX}
                  onClick={() => p.onSessions(sessions + 1)}
                >
                  +
                </button>
              </div>
            )}
            <SwitchRow
              title={t("webCoachTools:coachSettings.calories")}
              sub={t("webCoachTools:coachSettings.caloriesSub")}
              checked={s.trackCalories}
              disabled={off}
              onChange={p.onTrackCalories}
            />
            <span
              style={{
                fontSize: 11.5,
                lineHeight: "16px",
                color: "var(--muted)",
              }}
            >
              {t("webCoachTools:coachSettings.adherenceHint")}
            </span>
          </section>

          <section
            aria-label={t("webCoachTools:coachSettings.alertsFor", { name })}
            style={{ marginTop: 16 }}
          >
            <Eyebrow>
              {t("webCoachTools:coachSettings.alertsFor", { name })}
            </Eyebrow>
            <div
              role="radiogroup"
              aria-label={t("webCoachTools:coachSettings.alertsFor", { name })}
            >
              {ALERTS.map((a) => (
                <div
                  key={a.mode}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    padding: "9px 0",
                  }}
                >
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>
                    {t(a.labelKey)}
                  </span>
                  <button
                    type="button"
                    className="tg"
                    role="radio"
                    aria-checked={s.alertMode === a.mode}
                    aria-label={t(a.labelKey)}
                    disabled={off}
                    onClick={() => s.alertMode !== a.mode && p.onAlert(a.mode)}
                  >
                    <span />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div>
          {p.details.length > 0 && (
            <section
              aria-label={t("webCoachTools:coachSettings.coaching")}
              style={{ marginBottom: 16 }}
            >
              <Eyebrow>{t("webCoachTools:coachSettings.coaching")}</Eyebrow>
              <dl style={{ margin: 0 }}>
                {p.details.map((d, i) => (
                  <div
                    // Fixed rows with no state; their text changes with
                    // the language, so it can't be the key.
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "8px 0",
                      borderBottom: "1px solid var(--line-3)",
                      fontSize: 13,
                    }}
                  >
                    <dt style={{ color: "var(--muted)" }}>{d.label}</dt>
                    <dd
                      className="mono"
                      style={{
                        margin: 0,
                        fontWeight: 600,
                        color: "var(--ink)",
                        textAlign: "right",
                      }}
                    >
                      {d.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <section aria-label={t("webCoachTools:coachSettings.endCoaching")}>
            <Eyebrow>{t("webCoachTools:coachSettings.endCoaching")}</Eyebrow>
            <p
              style={{
                margin: 0,
                fontSize: 12.5,
                lineHeight: "18px",
                color: "var(--ink-2)",
              }}
            >
              {t("webCoachTools:coachSettings.keepsHistory", { name })}
            </p>
            {/* C3.9a: an outline red button, full width (ghost, recoloured). */}
            <button
              type="button"
              className="btn sm ghost"
              onClick={p.onAskEnd}
              disabled={offline}
              style={{
                marginTop: 10,
                height: 44,
                width: "100%",
                background: "transparent",
                border: "1px solid rgba(248, 113, 113, 0.5)",
                color: "var(--red)",
              }}
            >
              {t("webCoachTools:coachSettings.endWith", { name })}
            </button>
          </section>
        </div>
      </div>
      {p.confirmEnd && (
        <Dialog
          title={t("webCoachTools:coachSettings.endWithQuestion", { name })}
          onClose={p.onKeep}
        >
          <p className="sub" style={{ margin: 0 }}>
            {t("webCoachTools:coachSettings.keepsHistory", { name })}
          </p>
          <div className="footer-bar">
            <button type="button" className="btn sm ghost" onClick={p.onKeep}>
              {t("webCoachTools:coachSettings.keepCoaching")}
            </button>
            <button
              type="button"
              className="btn sm dang"
              onClick={p.onConfirmEnd}
              disabled={p.ending}
            >
              {p.ending
                ? t("webCoachTools:coachSettings.ending")
                : t("webCoachTools:coachSettings.endCoaching")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
