/** Coach clients list — mirrors packages/mobile ClientsListPresenter (violet). */
import type { Translate } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { CoachTabs, Avatar, StatusBar } from "./coachData";

const roster = (t: Translate) => [
  {
    in: "TH",
    name: t("marketing:mock.name.tom"),
    pct: 38,
    band: t("marketing:mock.clients.crisis"),
    tone: "#F87171",
    flag: t("marketing:mock.clients.idle"),
  },
  {
    in: "MR",
    name: t("marketing:mock.name.marcus"),
    pct: 64,
    band: t("marketing:mock.clients.atRisk"),
    tone: "#FF9A5A",
    flag: t("marketing:mock.missed"),
  },
  {
    in: "JB",
    name: t("marketing:mock.name.jonas"),
    pct: 78,
    band: t("marketing:mock.clients.wobbling"),
    tone: "#F2C94C",
    flag: null,
  },
  {
    in: "AW",
    name: t("marketing:mock.name.aisha"),
    pct: 88,
    band: t("marketing:mock.clients.strong"),
    tone: "#5FD9A6",
    flag: null,
  },
  {
    in: "PS",
    name: t("marketing:mock.name.priya"),
    pct: 100,
    band: t("marketing:mock.clients.stellar"),
    tone: "#F2C94C",
    flag: t("marketing:mock.clients.newPr"),
  },
];

export function ClientsScreen() {
  const t = useT();
  return (
    <div className="app-ui">
      <StatusBar />

      <div className="app-topbar">
        <div className="app-title">
          <span className="app-eyebrow co-vi">
            {t("marketing:mock.clients.eyebrow")}
          </span>
          <span className="app-greet">{t("marketing:mock.clients.title")}</span>
        </div>
        <span className="co-add">＋</span>
      </div>

      <div className="co-chips">
        <span className="co-chip ember">
          {t("marketing:mock.clients.attention")}
        </span>
        <span className="co-chip gold">
          {t("marketing:mock.clients.onePr")}
        </span>
        <span className="co-chip violet">
          {t("marketing:mock.clients.ending")}
        </span>
      </div>

      <div className="co-roster">
        {roster(t).map((c) => (
          <div className="co-crow" key={c.in}>
            <Avatar
              initials={c.in}
              tone="linear-gradient(150deg,#CDBCFF,#7C5CE0)"
            />
            <div className="co-crow-main">
              <div className="co-crow-top">
                <b>{c.name}</b>
                {c.flag && <span className="co-flag">{c.flag}</span>}
              </div>
              <div className="co-bar">
                <i style={{ width: `${c.pct}%`, background: c.tone }} />
              </div>
              <span className="co-cap" style={{ color: c.tone }}>
                {c.pct}% · {c.band}
              </span>
            </div>
          </div>
        ))}
      </div>

      <CoachTabs active="clients" />
    </div>
  );
}
