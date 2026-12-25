import type { ReactNode } from "react";
import { TabBar, Tabs, TopBar } from "./chrome";
import { ICON, PEOPLE, useScreenText } from "./data";
import { MORE } from "./icons";
import { Glyph, Screen } from "./parts";

const CYAN = "#22d3ee";
const EMBER = "#fb923c";
const GOLD = "#f5c518";
const GREEN = "#34d399";

/** A ring around the middle of a 0 0 `box` `box` drawing, `share` of it filled. */
function Ring({
  box,
  r,
  color,
  share,
}: {
  box: number;
  r: number;
  color: string;
  share: number;
}) {
  const ring = { cx: box / 2, cy: box / 2, r, fill: "none", strokeWidth: 7 };
  return (
    <>
      <circle {...ring} stroke="#1a1d29" />
      <circle
        {...ring}
        stroke={color}
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={`${share} 100`}
        transform={`rotate(-90 ${box / 2} ${box / 2})`}
      />
    </>
  );
}

function Heading({ title, link }: { title: string; link: string }) {
  return (
    <div className="ds-heading">
      <b>{title}</b>
      <span>{link}</span>
    </div>
  );
}

export function HomeScreen() {
  const { t, n, day } = useScreenText();
  const weekday = (d: number) => day(d, { weekday: "short" });
  const dayMonth = { day: "numeric", month: "short" } as const;
  const rings = [
    {
      name: t("marketing:screen.move"),
      color: CYAN,
      value: 6210,
      of: t("marketing:screen.ofSteps", { number: n(8000) }),
      share: 78,
    },
    {
      name: t("marketing:screen.train"),
      color: EMBER,
      value: 32,
      of: t("marketing:screen.ofMinutes", { number: 45 }),
      share: 60,
    },
    {
      name: t("marketing:screen.fuel"),
      color: GOLD,
      value: 1640,
      of: t("marketing:screen.ofKcal", { number: n(2400) }),
      share: 68,
    },
  ];
  const workouts = [
    {
      name: t("marketing:screen.lowerA"),
      used: `${t("marketing:screen.used", { number: 12 })} · ${t("marketing:screen.last", { day: weekday(19) })}`,
      minutes: 55,
      most: true,
    },
    {
      name: t("marketing:screen.upperB"),
      used: `${t("marketing:screen.used", { number: 9 })} · ${t("marketing:screen.last", { day: weekday(22) })}`,
      minutes: 50,
      most: true,
    },
  ];
  // Monday, Tuesday, and today so far.
  const habits = [
    [t("marketing:screen.water"), CYAN, "110"],
    [t("marketing:screen.gym"), EMBER, "010"],
    [t("marketing:screen.steps"), "#a78bfa", "110"],
    [t("marketing:screen.sleep"), GREEN, "111"],
    [t("marketing:screen.calories"), GOLD, "100"],
  ] as const;
  const records = [
    {
      name: t("marketing:screen.benchPress"),
      value: n(97.5),
      reps: 5,
      more: 2.5,
      date: day(22, dayMonth),
    },
    {
      name: t("marketing:screen.backSquat"),
      value: n(125),
      reps: 5,
      more: 5,
      date: day(19, dayMonth),
    },
    {
      name: t("marketing:screen.pullUp"),
      value: "+15",
      reps: 6,
      more: 2.5,
      date: day(8, dayMonth),
    },
  ];
  return (
    <Screen>
      <TopBar initials="AK" icons={[MORE.bell]}>
        <b className="ds-hello">
          {t("marketing:screen.morning")} <em>{PEOPLE.alex.name}</em>
        </b>
      </TopBar>
      <div className="ds-body" style={{ gap: 10 }}>
        <span className="ds-eyebrow">
          {t("marketing:screen.dateToday", {
            date: day(23, { weekday: "short", ...dayMonth }),
          })}
        </span>
        <div className="ds-rings">
          <span className="ds-ring">
            <svg width="112" height="112" aria-hidden="true">
              {rings.map((ring, i) => (
                <Ring
                  key={ring.name}
                  box={112}
                  r={51 - i * 10}
                  color={ring.color}
                  share={ring.share}
                />
              ))}
            </svg>
            <span>
              <b>
                64<small>%</small>
              </b>
              <i>{t("marketing:screen.ofGoals")}</i>
            </span>
          </span>
          <span className="ds-ring-list">
            {rings.map((ring) => (
              <span key={ring.name}>
                <i style={{ background: ring.color }} />
                <small>{ring.name}</small>
                <b>{n(ring.value)}</b>
                <span>{ring.of}</span>
                <em>{ring.share}%</em>
              </span>
            ))}
          </span>
        </div>
        <Heading
          title={t("marketing:screen.workouts")}
          link={t("marketing:screen.viewAll")}
        />
        <div className="ds-row">
          {workouts.map((workout, i) => (
            <div
              key={workout.name}
              className={`ds-workout${i === 0 ? " on" : ""}`}
            >
              <span>
                <b>{workout.name}</b>
                <i>
                  <Glyph d={ICON.play} size={14} fill="currentColor" />
                </i>
              </span>
              <p>{workout.used}</p>
              <span className="ds-chips">
                <small>
                  <Glyph d={ICON.timer} size={11} />
                  {t("marketing:screen.minutesShort", {
                    number: workout.minutes,
                  })}
                </small>
                <small>{t("marketing:screen.mostUsed")}</small>
              </span>
            </div>
          ))}
        </div>
        <Heading
          title={t("marketing:screen.thisWeek")}
          link={t("marketing:screen.manage")}
        />
        <div className="ds-habits">
          <span />
          {[21, 22, 23, 24, 25, 26, 27].map((d) => (
            <i key={d} className={d === 23 ? "on" : undefined}>
              {day(d, { weekday: "narrow" })}
            </i>
          ))}
          {habits.map(([name, color, done]) => [
            <span key={name}>{name}</span>,
            ...[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <u
                key={`${name}${d}`}
                className={
                  d > 2
                    ? "later"
                    : done[d] === "1"
                      ? "done"
                      : d === 2
                        ? "today"
                        : undefined
                }
                style={{ color }}
              >
                {done[d] === "1" && (
                  <Glyph d={ICON.check} size={12} color="#0a0b12" width={3} />
                )}
              </u>
            )),
          ])}
        </div>
        <Heading
          title={t("marketing:screen.recentPrs")}
          link={t("marketing:screen.all")}
        />
        <div className="ds-row">
          {records.map((record) => (
            <div key={record.name} className="ds-record">
              <Glyph d={MORE.medal} size={70} color="rgba(245,197,24,.18)" />
              <small>{t("marketing:screen.newPr")}</small>
              <b>{record.name}</b>
              <span>
                <strong>{record.value}</strong>
                {t("marketing:screen.kgTimes", { reps: record.reps })}
                <em>+{n(record.more)}</em>
              </span>
              <p>{record.date}</p>
            </div>
          ))}
        </div>
      </div>
      <TabBar mode="athlete" on={0} />
    </Screen>
  );
}

const MACROS = { protein: GREEN, carbs: CYAN, fat: EMBER };

export function FuelScreen() {
  const { t, n, day } = useScreenText();
  const macros = [
    [t("marketing:screen.protein"), MACROS.protein, 112, 180],
    [t("marketing:screen.carbs"), MACROS.carbs, 168, 260],
    [t("marketing:screen.fat"), MACROS.fat, 51, 80],
  ] as const;
  const kcal = (number: number) =>
    t("marketing:screen.kcal", { number: n(number) });
  const grams = (number: number) =>
    t("marketing:screen.grams", { number: n(number) });
  const meals = [
    {
      name: t("marketing:screen.breakfast"),
      kcal: 520,
      macros: { carbs: 57, fat: 14, protein: 41 },
      foods: [
        [t("marketing:screen.food.yoghurt"), 250, 243],
        [t("marketing:screen.food.granola"), 45, 205],
        [t("marketing:screen.food.blueberries"), 125, 72],
      ],
    },
    {
      name: t("marketing:screen.lunch"),
      kcal: 680,
      macros: { carbs: 72, fat: 18, protein: 56 },
      foods: [[t("marketing:screen.food.chicken"), 180, 297]],
    },
  ] as const;
  // Each macro's share of the calories, around the ring.
  const arcs = [
    [CYAN, 0, 28],
    [EMBER, 28, 19],
    [GREEN, 47, 19],
  ] as const;
  return (
    <Screen>
      <TopBar initials="AK" icons={[MORE.chart, MORE.calendar, MORE.bell]}>
        <Tabs
          labels={[
            t("marketing:screen.log"),
            t("marketing:screen.plan"),
            t("marketing:screen.meals"),
          ]}
        />
      </TopBar>
      <div className="ds-body" style={{ gap: 0 }}>
        <span className="ds-when">
          {day(23, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
          {t("marketing:screen.trainingDay")}
        </span>
        <div className="ds-week">
          {[21, 22, 23, 24, 25, 26, 27].map((d) => (
            <span
              key={d}
              className={d === 23 ? "on" : d > 23 ? "later" : undefined}
            >
              {day(d, { weekday: "short" })}
              <i>{d}</i>
            </span>
          ))}
        </div>
        <div className="ds-sum">
          <span className="ds-ring">
            <svg width="96" height="96" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r="40"
                fill="none"
                stroke="#232735"
                strokeWidth="9"
              />
              {arcs.map(([color, start, share]) => (
                <circle
                  key={color}
                  cx="48"
                  cy="48"
                  r="40"
                  fill="none"
                  stroke={color}
                  strokeWidth="9"
                  pathLength={100}
                  strokeDasharray={`${share - 0.6} 100`}
                  strokeDashoffset={-start}
                  transform="rotate(-90 48 48)"
                />
              ))}
            </svg>
            <span>
              <b>760</b>
              <i>{t("marketing:screen.left")}</i>
            </span>
          </span>
          <span className="ds-macros">
            {macros.map(([name, color, eaten, target]) => (
              <span key={name}>
                <em style={{ color }}>{name}</em>
                <b>
                  {eaten}
                  <small> / {grams(target)}</small>
                </b>
                <u>
                  <i
                    style={{
                      width: `${(eaten / target) * 100}%`,
                      background: color,
                    }}
                  />
                </u>
              </span>
            ))}
          </span>
        </div>
        <div className="ds-stats">
          <span>
            <b>{n(1640)}</b>
            {t("marketing:screen.eaten")}
          </span>
          <span>
            <b style={{ color: "#c2c2ce" }}>{n(2400)}</b>
            {t("marketing:screen.trainingDay")}
          </span>
          <span>
            <b style={{ color: CYAN }}>760</b>
            {t("marketing:screen.left")}
          </span>
        </div>
        <div className="ds-quick">
          {(
            [
              [MORE.scan, t("marketing:screen.scan")],
              [MORE.camera, t("marketing:screen.snap")],
              [MORE.search, t("marketing:screen.search")],
              [ICON.plus, t("marketing:screen.quickLog")],
              [MORE.spark, t("marketing:screen.suggest")],
            ] as const
          ).map(([icon, label]) => (
            <span key={label}>
              <Glyph d={icon} />
              {label}
            </span>
          ))}
        </div>
        {meals.map((meal) => (
          <div key={meal.name} className="ds-meal">
            <span>
              <b>{meal.name}</b>
              <small>{kcal(meal.kcal)}</small>
              <i>
                <Glyph d={ICON.plus} size={16} color={CYAN} />
              </i>
              <i>
                <Glyph d={MORE.more} size={16} color="#c2c2ce" width={3} />
              </i>
            </span>
            <em>{t("marketing:screen.mealMacros", meal.macros)}</em>
            {meal.foods.map(([food, weight, calories]) => (
              <p key={food}>
                <span>
                  {food}
                  <small>{grams(weight)}</small>
                </span>
                <b>{calories}</b>
              </p>
            ))}
          </div>
        ))}
      </div>
      <TabBar mode="athlete" on={2} />
    </Screen>
  );
}

/** A page of the summary shown when a workout ends. */
function Summary({ page, children }: { page: number; children: ReactNode }) {
  const { t } = useScreenText();
  return (
    <Screen style={{ padding: "54px 20px 30px" }}>
      <span className="ds-split">
        <span className="ds-square round">
          <Glyph d={ICON.close} />
        </span>
        <span className="ds-square round">
          <Glyph d={MORE.share} />
        </span>
      </span>
      <div className="ds-summary">
        <span className="ds-brand">
          <Glyph d={MORE.logo} size={16} color={CYAN} width={2.4} />
          {t("marketing:app.name")}
        </span>
        {children}
      </div>
      <span className="ds-dots">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i === page ? "on" : undefined} />
        ))}
      </span>
      <span className="ds-pair">
        <span className="ds-btn plain">
          {t("marketing:screen.workoutDetails")}
        </span>
        <span className="ds-btn">{t("marketing:screen.continue")}</span>
      </span>
    </Screen>
  );
}

export function TotalsScreen() {
  const { t, n, day } = useScreenText();
  return (
    <Summary page={0}>
      <span className="ds-h2" style={{ marginTop: 26 }}>
        {t("marketing:screen.workoutComplete")}
      </span>
      <span className="ds-caps">
        {t("marketing:screen.upperB")} ·{" "}
        {day(22, { day: "numeric", month: "short" })}
      </span>
      <span className="ds-big">
        {n(9560)} <small>{t("marketing:screen.unit.kg")}</small>
      </span>
      <span className="ds-trio">
        <span>
          <b>20</b>
          {t("marketing:screen.sets")}
        </span>
        <span>
          <b>197</b>
          {t("marketing:screen.repsWord")}
        </span>
        <span>
          <b>{t("marketing:screen.minutes", { number: 54 })}</b>
          {t("marketing:screen.duration")}
        </span>
      </span>
      <span className="ds-effort">{t("marketing:screen.effort")}</span>
      <span className="ds-note center" style={{ marginTop: 18 }}>
        {t("marketing:screen.monthTotal", { number: 9 })}
      </span>
    </Summary>
  );
}

export function RecordScreen() {
  const { t, n } = useScreenText();
  return (
    <Summary page={4}>
      <span className="ds-caps" style={{ marginTop: 40, color: GOLD }}>
        {t("marketing:screen.newRecord")}
      </span>
      <span className="ds-h2">{t("marketing:screen.benchPress")}</span>
      <span className="ds-big gold">
        {n(97.5)} <small>{t("marketing:screen.unit.kg")}</small>
      </span>
      <span className="ds-note center">
        {t("marketing:screen.recordNote", { weight: n(95) })}
      </span>
    </Summary>
  );
}

/** The heaviest bench press on each day of the last three months, in kg. */
const LIFTS = [
  [61, 87.5],
  [84.9, 87.5],
  [112.2, 90],
  [139.6, 90],
  [163.5, 92.5],
  [187.4, 92.5],
  [211.3, 95],
  [252.3, 100],
  [276.3, 92.5],
  [300.2, 95],
  [324.1, 95],
  [334.4, 92.5],
  [348, 97.5],
] as const;
const chartY = (kg: number) => 168 - (kg - 70) * 4.515;
const LIFT_LINE = LIFTS.reduce((d, [x, kg], i) => {
  const y = chartY(kg);
  const before = LIFTS[i - 1];
  if (!before) return `M${x} ${y}`;
  const middle = (before[0] + x) / 2;
  return `${d}C${middle} ${chartY(before[1])} ${middle} ${y} ${x} ${y}`;
}, "");

export function HistoryScreen() {
  const { t, n, day } = useScreenText();
  const one = { maximumFractionDigits: 1 };
  /** The app's estimate for one rep (Epley). */
  const best = (kg: number, reps: number) => kg * (1 + reps / 30);
  const sessions = [
    {
      name: t("marketing:screen.upperB"),
      day: 22,
      sets: [
        [92.5, 8],
        [95, 6],
        [95, 6],
        [97.5, 5],
      ],
    },
    {
      name: t("marketing:screen.upperA"),
      day: 18,
      sets: [
        [90, 8],
        [92.5, 6],
        [92.5, 6],
      ],
    },
  ] as const;
  const switcher = (labels: string[], on: number) => (
    <span className="ds-switch">
      {labels.map((label, i) => (
        <span key={label} className={i === on ? "on" : undefined}>
          {label}
        </span>
      ))}
    </span>
  );
  return (
    <Screen style={{ paddingTop: 54 }}>
      <div className="ds-bar">
        <Glyph d={ICON.back} />
        <span className="ds-bar-title big">
          {t("marketing:screen.history")}
        </span>
      </div>
      <div className="ds-body">
        <b className="ds-lift">{t("marketing:screen.benchPress")}</b>
        <span>
          {switcher(
            [1, 3, 12].map((number) =>
              t("marketing:screen.monthsShort", { number }),
            ),
            1,
          )}
          {switcher(
            [
              t("marketing:screen.weight"),
              t("marketing:screen.repsWord"),
              t("marketing:screen.estMax"),
              t("marketing:screen.volume"),
            ],
            0,
          )}
        </span>
        <span className="ds-latest">
          <small>{t("marketing:screen.latest")}</small>
          <b>
            {n(97.5)}
            <i>{t("marketing:screen.unit.kg")}</i>
          </b>
          {t("marketing:screen.gain", { weight: n(10) })}
        </span>
        <svg
          className="ds-chart"
          width="370"
          height="188"
          viewBox="0 0 370 188"
          aria-hidden="true"
        >
          {[70, 80, 90, 100].map((kg) => (
            <g key={kg}>
              <path
                d={`M49 ${chartY(kg)}H360`}
                stroke="rgba(255,255,255,.07)"
              />
              <text x="41" y={chartY(kg) + 3.5} textAnchor="end">
                {t("marketing:screen.unit.weight", { weight: kg })}
              </text>
            </g>
          ))}
          {/* Mid-October, mid-November and mid-December, counted from December. */}
          {[
            [68, -45],
            [174, -15],
            [276, 15],
          ].map(([x, d]) => (
            <text key={x} x={x} y="184" textAnchor="middle">
              {day(d!, { month: "short" })}
            </text>
          ))}
          <path d={`${LIFT_LINE}V168H61Z`} fill="rgba(34,211,238,.14)" />
          <path
            d={LIFT_LINE}
            fill="none"
            stroke={CYAN}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="348" cy={chartY(97.5)} r="4.5" fill={CYAN} />
        </svg>
        <span className="ds-facts">
          {[
            [t("marketing:screen.heaviest"), `${n(100)} kg`],
            [t("marketing:screen.bestMax"), `${n(best(92.5, 8), one)} kg`],
            [t("marketing:screen.bestSet"), `${n(92.5)} kg × 8`],
            [t("marketing:screen.workouts"), "38"],
          ].map(([name, value]) => (
            <span key={name}>
              {name}
              <b>{value}</b>
            </span>
          ))}
        </span>
        {sessions.map((session) => (
          <div key={session.day} className="ds-past">
            <span>
              <b>{session.name}</b>
              {day(session.day, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
            <div className="head">
              <span>{t("marketing:screen.setWord")}</span>
              <span>{t("marketing:screen.weight")}</span>
              <span>{t("marketing:screen.repsWord")}</span>
              <span>{t("marketing:screen.estMax")}</span>
              <span>{t("marketing:screen.volume")}</span>
            </div>
            {session.sets.map(([kg, reps], i) => (
              <div key={i}>
                <span>{i + 1}</span>
                <span>{n(kg)}</span>
                <span>{reps}</span>
                <span>{n(best(kg, reps), one)}</span>
                <span>{n(kg * reps, { maximumFractionDigits: 0 })}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Screen>
  );
}

export function MealprintScreen() {
  const { t, n, day } = useScreenText();
  const kcal = 2364;
  const meals = [
    ["breakfast", 548, false],
    ["pre", 410, true],
    ["post", 612, false],
    ["four", 580, true],
    ["snacks", 214, false],
  ] as const;
  return (
    <Screen style={{ paddingTop: 54 }}>
      <div className="ds-bar plain">
        <span className="ds-square round">
          <Glyph d={ICON.back} />
        </span>
        <span className="ds-bar-title caps">
          {t("marketing:screen.mealprintDay")}
        </span>
      </div>
      <div className="ds-body" style={{ gap: 0, paddingTop: 0 }}>
        <span className="ds-note" style={{ fontSize: 13 }}>
          {day(23, { weekday: "short", day: "numeric", month: "short" })} ·{" "}
          {t("marketing:screen.trainingDay")}
        </span>
        <span className="ds-day-total">
          {n(kcal)}
          <small>
            {t("marketing:screen.ofKcalWords", { number: n(2400) })}
          </small>
        </span>
        <span className="ds-progress">
          <i style={{ width: `${(kcal / 2400) * 100}%` }} />
        </span>
        <div className="ds-stats" style={{ borderTop: 0, marginTop: 4 }}>
          <span>
            <b style={{ color: MACROS.protein }}>178/180</b>
            {t("marketing:screen.protein")}
          </span>
          <span>
            <b style={{ color: MACROS.carbs }}>256/260</b>
            {t("marketing:screen.carbs")}
          </span>
          <span>
            <b style={{ color: MACROS.fat }}>70/80</b>
            {t("marketing:screen.fat")}
          </span>
        </div>
        {meals.map(([meal, calories, swapped]) => (
          <div key={meal} className="ds-planned">
            <span className="ds-grow">
              <span className="ds-eyebrow">
                {meal === "breakfast"
                  ? t("marketing:screen.breakfast")
                  : t(`marketing:screen.meal.${meal}`)}
                {swapped && <em>{t("marketing:screen.swapped")}</em>}
              </span>
              <b>{t(`marketing:screen.meal.${meal}Name`)}</b>
              <small>{t(`marketing:screen.meal.${meal}Foods`)}</small>
            </span>
            <strong>{calories}</strong>
            <span className="ds-square round small">
              <Glyph d={ICON.swap} size={16} color="#c2c2ce" />
            </span>
          </div>
        ))}
      </div>
      <div className="ds-foot fade">
        <span className="ds-pair">
          <span className="ds-btn plain">
            <Glyph d={ICON.check} size={16} />
            {t("marketing:screen.logAll")}
          </span>
          <span className="ds-btn">{t("marketing:screen.savePlan")}</span>
        </span>
        <span className="ds-textlink">
          <Glyph d={ICON.plus} size={16} />
          {t("marketing:screen.shoppingList")}
        </span>
      </div>
    </Screen>
  );
}

export function LoadoutScreen() {
  const { t } = useScreenText();
  const target = (sets: number, reps: string) =>
    t("marketing:screen.target", { sets, reps });
  const exercises = [
    [t("marketing:screen.dbBench"), target(4, "5–8"), true],
    [t("marketing:screen.dbRow"), target(4, "10"), true],
    [t("marketing:screen.dbShoulder"), target(3, "8"), false],
    [t("marketing:screen.latPulldown"), target(3, "12"), false],
    [t("marketing:screen.pushdown"), target(3, "12"), false],
  ] as const;
  return (
    <Screen>
      <div className="ds-bar">
        <Glyph d={ICON.back} size={22} />
        <span className="ds-bar-title big">
          {t("marketing:screen.reviewAdaptation")}
        </span>
      </div>
      <div className="ds-body" style={{ gap: 16, paddingTop: 16 }}>
        <div className="ds-place">
          <i>
            <Glyph d={MORE.spark} size={18} width={2} />
          </i>
          <span>
            <b>
              {t("marketing:screen.upperB")} ·{" "}
              <em>{t("marketing:home.loadout.hotel")}</em>
            </b>
            <small>
              {t("marketing:screen.loadoutCounts", { swapped: 2, kept: 4 })}
            </small>
          </span>
        </div>
        <span className="ds-split ds-plan-head">
          <b>{t("marketing:screen.adaptedPlan", { number: 6 })}</b>
          <span>{t("marketing:screen.tapSwap")}</span>
        </span>
        {exercises.map(([name, sets, swapped], i) => (
          <div
            key={name}
            className="ds-pick"
            style={{ color: swapped ? CYAN : GREEN }}
          >
            <span>
              <i>{i + 1}</i>
              <span className="ds-grow">
                <b>{name}</b>
                <small>{sets}</small>
              </span>
              <em>
                {swapped
                  ? t("marketing:screen.swapped")
                  : t("marketing:screen.kept")}
              </em>
              <u>
                <Glyph d={ICON.swap} size={15} color={CYAN} width={2} />
              </u>
            </span>
            <p>
              <Glyph
                d={swapped ? MORE.spark : ICON.check}
                size={12}
                width={2}
              />
              <span>
                {swapped
                  ? t("marketing:screen.swappedWhy")
                  : t("marketing:screen.keptWhy")}
              </span>
            </p>
          </div>
        ))}
      </div>
      <div className="ds-foot">
        <span className="ds-pair">
          <span className="ds-btn line">
            {t("marketing:screen.saveVariation")}
          </span>
          <span className="ds-btn">
            <Glyph d={ICON.play} size={13} fill="currentColor" />
            {t("marketing:screen.saveStart")}
          </span>
        </span>
      </div>
    </Screen>
  );
}
