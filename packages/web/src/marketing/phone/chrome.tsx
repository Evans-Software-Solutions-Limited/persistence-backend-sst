import type { ReactNode } from "react";
import { useScreenText } from "./data";
import { MORE } from "./icons";
import { Glyph } from "./parts";

/** The top bar: your menu, a title or tabs, and what is on the right. */
export function TopBar({
  initials,
  children,
  icons,
}: {
  initials: string;
  children: ReactNode;
  icons: readonly string[];
}) {
  return (
    <div className="ds-top">
      <span className="ds-me">{initials}</span>
      <div className="ds-grow">{children}</div>
      {icons.map((d) => (
        <span className="ds-top-icon" key={d}>
          <Glyph d={d} />
        </span>
      ))}
    </div>
  );
}

export function Tabs({ labels }: { labels: readonly string[] }) {
  return (
    <div className="ds-tabs">
      {labels.map((label, i) => (
        <span key={label} className={i === 0 ? "on" : undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}

/** The bar at the bottom, with the notch for the round button. */
export function TabBar({
  mode,
  on,
}: {
  mode: "athlete" | "coach";
  on: 0 | 1 | 2 | 3;
}) {
  const { t } = useScreenText();
  const tabs =
    mode === "athlete"
      ? [
          [MORE.home, t("marketing:screen.tab.home")],
          [MORE.train, t("marketing:screen.tab.train")],
          [MORE.fuel, t("marketing:screen.tab.fuel")],
          [MORE.chart, t("marketing:screen.tab.you")],
        ]
      : [
          [MORE.home, t("marketing:screen.tab.today")],
          [MORE.people, t("marketing:screen.tab.clients")],
          [MORE.list, t("marketing:screen.tab.library")],
          [MORE.chart, t("marketing:screen.tab.you")],
        ];
  return (
    <div className="ds-nav">
      <svg width="378" height="66" viewBox="0 0 378 66" aria-hidden="true">
        <path
          d="M22 0 H131 C151 0 153 38 189 38 C225 38 227 0 247 0 H356 A22 22 0 0 1 378 22 V44 A22 22 0 0 1 356 66 H22 A22 22 0 0 1 0 44 V22 A22 22 0 0 1 22 0 Z"
          fill="#12141d"
          stroke="rgba(255,255,255,.10)"
        />
      </svg>
      {tabs.map(([icon, label], i) => (
        <span
          key={label}
          className={`ds-tab${i === on ? " on" : ""}`}
          style={{ gridColumn: i < 2 ? i + 1 : i + 2 }}
        >
          <Glyph d={icon!} size={22} />
          {label}
        </span>
      ))}
      <span className="ds-fab">
        <Glyph d={MORE.logo} size={30} width={3.4} />
      </span>
      <span className="ds-mode">
        {mode === "athlete"
          ? t("marketing:screen.athlete")
          : t("marketing:screen.coach")}
      </span>
    </div>
  );
}
