import type { ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { Avatar, LoadError, Notice } from "../ui/parts";
import {
  IconApple,
  IconBellRow,
  IconCard,
  IconChevronRow,
  IconDumbbell,
  IconExternal,
  IconFlag,
  IconLogOut,
  IconPlay,
  IconTicket,
} from "./icons";
import type { OwnSession, PracticeCell, WeekCell } from "./lib";
import "./you.css";

/**
 * C9a · You (web): the coach's profile line, "Your practice" numbers for the
 * month, their own training, and settings. Adherence shows per area (Brad,
 * 3 Dec), so the canvas's "Avg adherence" cell and its "+3% vs September"
 * headline are Training and Calories cells instead.
 *
 * The coach's own training runs in the app (there's no workout player or
 * athlete mode on the web), so Start, Open athlete mode and Plan my
 * training / meals say so rather than lead nowhere. No Branding row: that's
 * not in scope (Brad, 4 Dec).
 */
export interface YouViewProps {
  name: string;
  initials: string;
  /** "Coach Pro · coaching since March 2025" (may be empty). */
  line: string;
  practice:
    | { state: "loading" }
    | { state: "error"; onRetry: () => void }
    | { state: "ok"; month: string; cells: PracticeCell[] };
  session: OwnSession | null;
  /** "Strength block · week 3 of 8", and who set it ("you" or a name). */
  programme: { text: string; setBy: string | null } | null;
  week: WeekCell[] | null;
  notificationsLine: string;
  subscriptionLine: string;
  /** "Done · 6 of 6" or "4 of 6 done". */
  setupLine: string;
  /** COACH_PLANS_PATH: the coach plans page. */
  plansHref: string;
  /**
   * RevenueCat's management page for the coach's plan, opened in a new tab,
   * and who bills it ("Managed in the App Store"). Null keeps the plans link.
   */
  manage: { href: string; label: string } | null;
  /**
   * A plan bought by card on this website: when it renews or ends, and Cancel
   * plan (null once cancelled).
   */
  webPlan: { line: string; onCancel: (() => void) | null } | null;
  appHint: boolean;
  onAppOnly: () => void;
  onEditProfile: () => void;
  /** The layout's sign-out (PER-199 moves it here from the rail footer). */
  onSignOut?: () => void;
}

function SettingRow({
  icon,
  title,
  sub,
  to,
}: {
  icon: ReactNode;
  title: string;
  sub: string;
  to: string;
}) {
  return (
    <li>
      <Link to={to} className="yo-row">
        <span className="yo-row-ic">{icon}</span>
        <span className="yo-row-tx">
          <span className="yo-row-n">{title}</span>
          <span className="yo-row-s">{sub}</span>
        </span>
        <span className="yo-row-chev">
          <IconChevronRow />
        </span>
      </Link>
    </li>
  );
}

function ProgrammeLine({
  text,
  setBy,
}: {
  text: string;
  setBy: string | null;
}) {
  const t = useT();
  return (
    <span className="yo-muted">
      {text}
      {setBy && (
        <>
          {" · "}
          <span className="yo-setby">
            {t("webCoachTools:you.setBy", { name: setBy })}
          </span>
        </>
      )}
    </span>
  );
}

export function YouView(p: YouViewProps) {
  const t = useT();
  return (
    <div className="yo-page">
      <header className="yo-head">
        <Avatar initials={p.initials} size={56} />
        <div className="yo-who">
          <h1 className="yo-name">{p.name}</h1>
          {p.line && <span className="yo-line">{p.line}</span>}
        </div>
        <button
          type="button"
          className="btn ghost yo-edit"
          onClick={p.onEditProfile}
        >
          {t("webCoachTools:you.editProfile")}
        </button>
      </header>

      <section aria-labelledby="yo-practice-h">
        <div className="yo-sechead">
          <h2 id="yo-practice-h" className="eb">
            {t("webCoachTools:you.yourPractice")}
            {p.practice.state === "ok" && ` · ${p.practice.month}`}
          </h2>
        </div>
        {p.practice.state === "loading" && (
          <p className="yo-muted" role="status">
            {t("webCoachTools:you.loadingPractice")}
          </p>
        )}
        {p.practice.state === "error" && (
          <LoadError
            message={t("webCoachTools:you.practiceFailed")}
            onRetry={p.practice.onRetry}
          />
        )}
        {p.practice.state === "ok" && (
          <dl
            className={`yo-cells${p.practice.cells.length > 6 ? " dense" : ""}`}
            style={{
              gridTemplateColumns: `repeat(${p.practice.cells.length}, minmax(0, 1fr))`,
            }}
          >
            {p.practice.cells.map((c) => (
              <div key={c.key} className="yo-cell">
                <dt className="eb yo-cell-eb">{c.label}</dt>
                <dd className={`yo-cell-v mono${c.gold ? " yo-gold" : ""}`}>
                  {c.value}
                </dd>
                <dd className="yo-cell-s">{c.sub}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <div className="yo-grid">
        <section aria-labelledby="yo-training-h">
          <div className="yo-sechead">
            <h2 id="yo-training-h" className="eb">
              {t("webCoachTools:you.yourTraining")}
            </h2>
            <button type="button" className="yo-athlete" onClick={p.onAppOnly}>
              {t("webCoachTools:you.athleteMode")}
            </button>
          </div>
          <div className="yo-next">
            {p.session ? (
              <>
                <span className="yo-next-tx">
                  <span className="yo-muted">{p.session.when}</span>
                  <b className="yo-next-name">{p.session.name}</b>
                  {p.programme ? (
                    <ProgrammeLine {...p.programme} />
                  ) : (
                    <span className="yo-muted">{p.session.sub}</span>
                  )}
                </span>
                <button
                  type="button"
                  className="btn v sm yo-start"
                  onClick={p.onAppOnly}
                >
                  <IconPlay />
                  {t("webCoachTools:you.start")}
                </button>
              </>
            ) : (
              <span className="yo-next-tx">
                <span className="yo-muted">{t("webCoachTools:say.today")}</span>
                <b className="yo-next-name">
                  {t("webCoachTools:you.noTraining")}
                </b>
                {p.programme && <ProgrammeLine {...p.programme} />}
              </span>
            )}
          </div>
          {p.week && (
            <div
              className="strip"
              style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}
              aria-label={t("webCoachTools:you.trainingThisWeek")}
            >
              {p.week.map((c) => (
                <div key={c.key}>
                  <b className={c.gold ? "yo-gold" : undefined}>
                    {c.value}
                    {c.unit && <i>{c.unit}</i>}
                  </b>
                  <span>{c.label}</span>
                </div>
              ))}
            </div>
          )}
          <div className="yo-plan">
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onAppOnly}
            >
              <IconDumbbell />
              {t("webCoachTools:you.planTraining")}
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={p.onAppOnly}
            >
              <IconApple />
              {t("webCoachTools:you.planMeals")}
            </button>
          </div>
          {p.appHint && (
            <Notice tone="info">{t("webCoachTools:you.appOnly")}</Notice>
          )}
        </section>

        <section aria-labelledby="yo-settings-h">
          <div className="yo-sechead">
            <h2 id="yo-settings-h" className="eb">
              {t("webCoachTools:you.settings")}
            </h2>
          </div>
          <ul className="yo-rows">
            <SettingRow
              icon={<IconBellRow />}
              title={t("webCoachTools:you.notifications")}
              sub={p.notificationsLine}
              to="/coach/you/notifications"
            />
            <SettingRow
              icon={<IconTicket />}
              title={t("webCoachTools:you.inviteCodes")}
              sub={t("webCoachTools:you.codesAndLinks")}
              to="/coach/clients/new"
            />
            {p.manage ? (
              <li>
                <a
                  href={p.manage.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="yo-row"
                >
                  <span className="yo-row-ic">
                    <IconCard />
                  </span>
                  <span className="yo-row-tx">
                    <span className="yo-row-n">
                      {t("webCoachTools:you.subscription")}
                    </span>
                    <span className="yo-row-s">{p.subscriptionLine}</span>
                    <span className="yo-row-s">{p.manage.label}</span>
                  </span>
                  <span className="yo-manage">
                    {t("webCoachTools:you.manageSubscription")}
                    <IconExternal />
                    <span className="sr-only">
                      {" "}
                      {t("webCoachTools:you.newTab")}
                    </span>
                  </span>
                </a>
              </li>
            ) : p.webPlan ? (
              <li>
                <div className="yo-row" style={{ cursor: "default" }}>
                  <span className="yo-row-ic">
                    <IconCard />
                  </span>
                  <span className="yo-row-tx">
                    <span className="yo-row-n">
                      {t("webCoachTools:you.subscription")}
                    </span>
                    <span className="yo-row-s">{p.subscriptionLine}</span>
                    <span className="yo-row-s">{p.webPlan.line}</span>
                  </span>
                  {p.webPlan.onCancel && (
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={p.webPlan.onCancel}
                    >
                      {t("webCoachTools:you.cancelPlan.open")}
                    </button>
                  )}
                </div>
              </li>
            ) : (
              <SettingRow
                icon={<IconCard />}
                title={t("webCoachTools:you.subscription")}
                sub={p.subscriptionLine}
                to={p.plansHref}
              />
            )}
            <SettingRow
              icon={<IconFlag />}
              title={t("webCoachTools:you.setupTitle")}
              sub={p.setupLine}
              to="/coach/you/setup"
            />
            {p.onSignOut && (
              <li>
                <button type="button" className="yo-row" onClick={p.onSignOut}>
                  <span className="yo-row-ic">
                    <IconLogOut />
                  </span>
                  <span className="yo-row-tx">
                    <span className="yo-row-n">
                      {t("webCoachTools:you.signOut")}
                    </span>
                  </span>
                </button>
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
