/** Coach client detail — mirrors packages/mobile ClientDetailPresenter (violet).
 *  Order: header → current programme → quick actions → AI weekly summary. */
import type { Translate } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { Avatar, StatusBar } from "./coachData";

const actions = (t: Translate) => [
  { k: t("marketing:mock.client.assign"), tone: "#4FE3F0" },
  { k: t("marketing:mock.client.macros"), tone: "#F2C94C" },
  { k: t("marketing:mock.client.goals"), tone: "#B7A0FF" },
  { k: t("marketing:mock.client.brief"), tone: "#FF9A5A" },
];

export function ClientDetailScreen() {
  const t = useT();
  return (
    <div className="app-ui">
      <StatusBar />

      <div className="co-back">
        <span>{t("marketing:mock.client.back")}</span>
        <span className="co-back-ic">✉ ⋯</span>
      </div>

      <div className="co-detail-head">
        <Avatar initials="MR" tone="linear-gradient(150deg,#CDBCFF,#7C5CE0)" />
        <div>
          <b>{t("marketing:mock.name.marcus")}</b>
          <span>{t("marketing:mock.client.details")}</span>
          <div className="co-pills">
            <span className="co-pill ember">{t("marketing:mock.missed")}</span>
            <span className="co-pill violet">
              {t("marketing:mock.client.wk")}
            </span>
          </div>
        </div>
      </div>

      <div className="co-prog">
        <span className="e">
          <i className="co-dot" /> {t("marketing:mock.client.current")}
        </span>
        <b>{t("marketing:mock.client.programme")}</b>
        <span className="co-prog-wk">{t("marketing:mock.client.week")}</span>
      </div>

      <div className="cd-qa">
        {actions(t).map((a) => (
          <span className="cd-qa-btn" key={a.k}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke={a.tone}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="12" cy="12" r="0.5" fill={a.tone} />
            </svg>
            {a.k}
          </span>
        ))}
      </div>

      {/* AI weekly summary — the flagship */}
      <div className="cd-ai">
        <div className="cd-ai-head">
          <span className="cd-ai-title">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="#B7A0FF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" />
              <path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z" />
            </svg>
            {t("marketing:mock.client.summary")}
          </span>
          <span className="cd-ai-time">
            {t("marketing:mock.client.updated")}
          </span>
        </div>
        <p className="cd-ai-text">{t("marketing:mock.client.text")}</p>
        <span className="cd-ai-btn">
          {t("marketing:mock.client.regenerate")}
        </span>
      </div>
    </div>
  );
}
