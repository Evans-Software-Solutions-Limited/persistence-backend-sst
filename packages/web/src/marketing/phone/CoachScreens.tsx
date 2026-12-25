import type { ReactNode } from "react";
import { TabBar, Tabs, TopBar } from "./chrome";
import { COACHING, ICON, useScreenText } from "./data";
import { MORE } from "./icons";
import musclesUrl from "./muscles.svg";
import { Glyph, Screen } from "./parts";

const VIOLET = "#a78bfa";
const GREEN = "#34d399";
const AMBER = "#fbbf24";
const CYAN = "#22d3ee";
const shortDate = { day: "numeric", month: "short" } as const;

export function CoachScreen() {
  const { t, n, day } = useScreenText();
  const stats = [
    [7, null, t("marketing:screen.needYou")],
    [14, 20, t("marketing:screen.tab.clients")],
    [18, 22, t("marketing:screen.training")],
    [11, 14, t("marketing:screen.calories")],
  ] as const;
  const open = t("marketing:screen.open");
  const review = t("marketing:screen.review");
  const today = (time: string) => t("marketing:screen.sessionToday", { time });
  const queue = [
    {
      kind: today("12:30"),
      name: "Priya Shah",
      what: t("marketing:screen.queue.video"),
      when: t("marketing:screen.inHours", { number: 2 }),
      action: open,
      session: true,
    },
    {
      kind: today("17:30"),
      name: "Tom Reid",
      what: t("marketing:screen.queue.person"),
      when: "17:30",
      action: open,
      session: true,
    },
    {
      kind: t("marketing:screen.weeklyCheckIn"),
      name: "Sam Patel",
      initials: "SP",
      what: t("marketing:screen.queue.sam", {
        weight: n(82.4),
        change: n(0.4),
      }),
      when: t("marketing:screen.hoursShort", { number: 2 }),
      action: review,
    },
    {
      kind: t("marketing:screen.weeklyCheckIn"),
      name: "Priya Shah",
      initials: "PS",
      what: t("marketing:screen.queue.priya"),
      when: t("marketing:screen.hoursShort", { number: 5 }),
      action: review,
    },
    {
      kind: t("marketing:screen.dailyCheckIn"),
      name: "Tom Reid",
      initials: "TR",
      what: t("marketing:screen.queue.tom", { steps: n(11240) }),
      when: "08:12",
      action: review,
    },
  ];
  return (
    <Screen coach>
      <TopBar initials="EH" icons={[MORE.chat, MORE.bell]}>
        <Tabs
          labels={[
            t("marketing:screen.queueTab"),
            t("marketing:screen.calendar"),
          ]}
        />
      </TopBar>
      <div className="ds-body" style={{ gap: 8 }}>
        <span className="ds-eyebrow">
          {day(23, { weekday: "short", ...shortDate })}
        </span>
        <div className="ds-stats four">
          {stats.map(([value, of, label]) => (
            <span key={label}>
              <b>
                {value}
                {of && <small>/{of}</small>}
              </b>
              {label}
            </span>
          ))}
        </div>
        <span className="ds-filters">
          <span className="on">
            {t("marketing:screen.filterAll", { number: 7 })}
          </span>
          <span>{t("marketing:screen.filterSessions", { number: 2 })}</span>
          <span>{t("marketing:screen.filterCheckIns", { number: 3 })}</span>
          <span>{t("marketing:screen.filterFlags", { number: 2 })}</span>
        </span>
        {queue.map((item) => (
          <div key={item.kind + item.name} className="ds-task">
            <span className={item.session ? "icon" : undefined}>
              {item.initials ?? <Glyph d={MORE.calendar} size={18} />}
            </span>
            <span className="ds-grow">
              <span
                className="ds-eyebrow"
                style={{ color: item.session ? VIOLET : undefined }}
              >
                {item.kind}
              </span>
              <b>{item.name}</b>
              <small>{item.what}</small>
            </span>
            <span>
              <small>{item.when}</small>
              <em>{item.action}</em>
            </span>
          </div>
        ))}
      </div>
      <TabBar mode="coach" on={0} />
    </Screen>
  );
}

function Panel({
  title,
  link,
  children,
}: {
  title: string;
  link?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="dw-panel">
      <span className="dw-panel-head">
        <b>{title}</b>
        <em>{link}</em>
      </span>
      {children}
    </div>
  );
}

function Fact({
  name,
  value,
  color,
}: {
  name: string;
  value: string;
  color?: string;
}) {
  return (
    <span className="dw-fact">
      {name}
      <b style={{ color }}>{value}</b>
    </span>
  );
}

/**
 * A client's overview on the coach website, 1280 × 1000. Its muscle picture is
 * an image file, so its outlines stay out of the script.
 */
export function CoachWebsite() {
  const { t, n, day } = useScreenText();
  const menu = [
    [MORE.inbox, t("marketing:screen.tab.today"), 7],
    [MORE.people, t("marketing:screen.tab.clients"), 14],
    [MORE.book, t("marketing:screen.tab.library"), null],
    [MORE.chat, t("marketing:screen.messages"), 2],
    [MORE.person, t("marketing:screen.tab.you"), null],
  ] as const;
  const tabs = [
    t("marketing:screen.overview"),
    t("marketing:screen.training"),
    t("marketing:screen.nutrition"),
    t("marketing:screen.checkIns"),
    t("marketing:screen.photos"),
    t("marketing:screen.body"),
    t("marketing:screen.habits"),
    t("marketing:screen.messages"),
    t("marketing:screen.resources"),
    t("marketing:screen.notes"),
    t("marketing:screen.settings"),
  ];
  const summary = [
    [
      GREEN,
      t("marketing:screen.training"),
      t("marketing:screen.web.training", { squat: n(142.5) }),
    ],
    [
      AMBER,
      t("marketing:screen.nutrition"),
      t("marketing:screen.web.nutrition"),
    ],
    [AMBER, t("marketing:screen.mealPlan"), t("marketing:screen.web.mealPlan")],
    [
      GREEN,
      t("marketing:screen.body"),
      t("marketing:screen.web.body", {
        change: n(0.4),
        from: n(0.25),
        to: n(0.5),
      }),
    ],
    [
      GREEN,
      t("marketing:screen.habits"),
      t("marketing:screen.web.habits", { steps: n(8000) }),
    ],
    [
      VIOLET,
      t("marketing:screen.checkIn"),
      t("marketing:screen.web.checkIn", { sleep: n(6.5) }),
    ],
  ] as const;
  // Trained, trained with a record, or rest.
  const week = ["on", "gold", "", "on", "gold", "", ""];
  /** Eaten and target, out of 2,700 kcal. */
  const calories = [
    [2480, 2500],
    [2530, 2500],
    [1650, 2400],
    [2420, 2500],
    [2560, 2500],
    [2190, 2400],
    [2510, 2400],
  ] as const;
  const sets = (number: number) => t("marketing:screen.setCount", { number });
  const ofSeven = (number: number) => `${number} / 7`;
  return (
    <div className="dw">
      <div className="dw-side">
        <span className="dw-brand">
          {t("marketing:app.name")}
          <small>{t("marketing:screen.coach")}</small>
        </span>
        {menu.map(([icon, label, count], i) => (
          <span key={label} className={`dw-link${i === 1 ? " on" : ""}`}>
            <Glyph d={icon} size={18} />
            <span className="ds-grow">{label}</span>
            <small>{count}</small>
          </span>
        ))}
        <span className="dw-you">
          <i>{COACHING.coach.initials}</i>
          {COACHING.coach.name}
        </span>
      </div>
      <div className="dw-main">
        <div className="dw-client">
          <i>{COACHING.client.initials}</i>
          <span className="ds-grow">
            <b>{COACHING.client.name}</b>
            <small>{t("marketing:screen.web.about")}</small>
          </span>
          <span className="dw-btn">
            <Glyph d={MORE.chat} size={16} />
            {t("marketing:screen.message")}
          </span>
          <span className="dw-btn line">
            <Glyph d={MORE.calendar} size={16} />
            {t("marketing:screen.schedule")}
          </span>
          <span className="dw-btn line">
            <Glyph d={ICON.plus} size={16} />
            {t("marketing:screen.assign")}
          </span>
        </div>
        <div className="dw-tabs">
          {tabs.map((tab, i) => (
            <span key={tab} className={i === 0 ? "on" : undefined}>
              {tab}
            </span>
          ))}
        </div>
        <div className="dw-grid">
          <div>
            <Panel
              title={t("marketing:screen.web.summary", {
                from: 14,
                to: day(20, shortDate),
              })}
              link={
                <small>
                  {t("marketing:screen.web.updated", { number: 3 })}
                </small>
              }
            >
              <strong>{t("marketing:screen.web.headline")}</strong>
              <span className="dw-lines">
                {summary.map(([color, name, text]) => (
                  <span key={name}>
                    <i style={{ background: color }} />
                    <b>{name}</b>
                    <span>{text}</span>
                  </span>
                ))}
              </span>
              <span className="dw-ask">
                <span>
                  <em>{t("marketing:screen.web.worth")}</em>{" "}
                  {t("marketing:screen.web.question")}
                </span>
                <span className="dw-btn small">
                  <Glyph d={MORE.chat} size={16} />
                  {t("marketing:screen.web.ask")}
                </span>
              </span>
            </Panel>
            <Panel
              title={t("marketing:screen.web.lastDays")}
              link={t("marketing:screen.training")}
            >
              <span className="dw-totals">
                <b>
                  4<small>{t("marketing:screen.web.ofSessions")}</small>
                </b>
                <b>
                  {n(18.6)}
                  <small>{t("marketing:screen.unit.tonnes")}</small>
                </b>
              </span>
              <span className="dw-week">
                {week.map((kind, i) => (
                  <i key={i} className={kind || undefined}>
                    {day(14 + i, { weekday: "narrow" })}
                  </i>
                ))}
              </span>
              <span className="dw-muscles">
                <img
                  src={musclesUrl}
                  width={113}
                  height={110}
                  alt=""
                  loading="lazy"
                />
                <span className="ds-grow">
                  <Fact name={t("marketing:screen.quads")} value={sets(14)} />
                  <Fact name={t("marketing:screen.back")} value={sets(13)} />
                  <Fact name={t("marketing:screen.chest")} value={sets(12)} />
                </span>
              </span>
              <p>{t("marketing:screen.web.records", { squat: n(142.5) })}</p>
            </Panel>
          </div>
          <div>
            <Panel
              title={t("marketing:screen.web.programmes", { number: 2 })}
              link={t("marketing:screen.assign")}
            >
              <b className="dw-name">{t("marketing:screen.web.programme1")}</b>
              <p>{t("marketing:screen.web.programme1Body")}</p>
              <span className="dw-bar">
                <i />
              </span>
              <b className="dw-name">{t("marketing:screen.web.programme2")}</b>
              <p>{t("marketing:screen.web.programme2Body")}</p>
            </Panel>
            <Panel
              title={t("marketing:screen.body")}
              link={t("marketing:screen.body")}
            >
              <span className="dw-totals">
                <b>
                  {n(82.4)}
                  <small>{t("marketing:screen.unit.kg")}</small>
                </b>
                <span className="dw-tag green">
                  {t("marketing:screen.web.onPace", { change: n(0.4) })}
                </span>
              </span>
              <svg viewBox="0 0 300 72" aria-hidden="true">
                <path d="M0 10.2H300" stroke={VIOLET} strokeDasharray="3 3" />
                <path
                  d="M4 49.8 52.7 45.7 101.3 41.5 150 38.3 198.7 35.2 247.3 31 296 26.9"
                  fill="none"
                  stroke={CYAN}
                  strokeWidth="2"
                />
                <circle cx="296" cy="26.9" r="4" fill={CYAN} />
                <text x="4" y="68">
                  {day(-21, shortDate)}
                </text>
                <text x="296" y="68" textAnchor="end">
                  {day(20, shortDate)}
                </text>
              </svg>
              <Fact
                name={t("marketing:screen.web.bodyFat")}
                value={`${n(14.5)} %`}
              />
              <Fact
                name={t("marketing:screen.web.target")}
                value={t("marketing:screen.web.targetBy", {
                  weight: 84,
                  month: day(65, { month: "short" }),
                })}
              />
            </Panel>
            <Panel
              title={t("marketing:screen.nutrition")}
              link={t("marketing:screen.nutrition")}
            >
              <span className="dw-totals">
                <b>
                  6<small>{t("marketing:screen.web.daysOnTarget")}</small>
                </b>
              </span>
              <svg viewBox="0 0 300 70" aria-hidden="true">
                {calories.map(([eaten, target], i) => {
                  const x = 9.4 + i * 42.86;
                  return (
                    <g key={i}>
                      <rect
                        x={x}
                        y={56 - eaten / 56}
                        width="24"
                        height={eaten / 56}
                        rx="3"
                        fill={eaten < target * 0.9 ? AMBER : CYAN}
                      />
                      <path
                        d={`M${x - 3} ${56 - target / 56}h30`}
                        stroke={VIOLET}
                        strokeWidth="2"
                      />
                      <text x={x + 12} y="68" textAnchor="middle">
                        {day(14 + i, { weekday: "narrow" })}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <Fact
                name={t("marketing:screen.web.planMeals")}
                value="19 / 24"
                color="#fdba74"
              />
            </Panel>
          </div>
          <div>
            <Panel
              title={t("marketing:screen.web.latestCheckIn", {
                day: day(20, { weekday: "short" }),
              })}
              link={
                <span className="dw-tag">{t("marketing:screen.web.new")}</span>
              }
            >
              <Fact name={t("marketing:screen.web.energy")} value="4 / 5 ↑" />
              <Fact
                name={t("marketing:screen.sleep")}
                value={t("marketing:screen.web.sleepHours", {
                  number: n(6.5),
                })}
                color="#fdba74"
              />
              <Fact
                name={t("marketing:screen.web.stress")}
                value={t("marketing:screen.web.stressText")}
              />
              <Fact
                name={t("marketing:screen.weight")}
                value={`${n(82.4)} kg`}
              />
              <span className="dw-btn">
                {t("marketing:screen.web.reviewCheckIn")}
              </span>
            </Panel>
            <Panel
              title={t("marketing:screen.web.habitsDays")}
              link={t("marketing:screen.habits")}
            >
              <Fact
                name={t("marketing:screen.web.stepsGoal", { number: n(8000) })}
                value={ofSeven(6)}
                color={GREEN}
              />
              <Fact
                name={t("marketing:screen.web.waterGoal")}
                value={ofSeven(5)}
              />
              <Fact
                name={t("marketing:screen.web.sleepGoal")}
                value={ofSeven(3)}
                color="#fdba74"
              />
              <Fact
                name={t("marketing:screen.web.creatine")}
                value={ofSeven(7)}
                color={GREEN}
              />
            </Panel>
            <Panel
              title={t("marketing:screen.web.coachNotes")}
              link={t("marketing:screen.notes")}
            >
              <p className="light">{t("marketing:screen.web.note1")}</p>
              <p className="light">{t("marketing:screen.web.note2")}</p>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
