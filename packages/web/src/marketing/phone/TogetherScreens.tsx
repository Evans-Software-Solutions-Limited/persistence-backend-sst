import { trainTogether } from "../config";
import { ICON, useScreenText } from "./data";
import { MORE } from "./icons";
import { Glyph, Screen } from "./parts";
import { WorkoutScreen } from "./WorkoutScreen";

const CODE = "4KQ-928";
/** Looks like a QR code and isn't one: three finders and a fixed pattern. */
const QR = (() => {
  const inFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
  let d = "";
  for (let y = 0; y < 21; y++)
    for (let x = 0; x < 21; x++)
      if (!inFinder(x, y) && (x * 7 + y * 13 + x * y * 5) % 9 < 4)
        d += `M${x} ${y}h1v1h-1z`;
  for (const [x, y] of [
    [0, 0],
    [14, 0],
    [0, 14],
  ] as const)
    d += `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;
  return d;
})();

function SheetTitle({ children }: { children: string }) {
  return (
    <span className="ds-sheet-title">
      {children}
      <span>
        <Glyph d={ICON.close} size={15} color="#c2c2ce" />
      </span>
    </span>
  );
}

export function InviteScreen() {
  const { t } = useScreenText();
  return (
    <WorkoutScreen
      workout="alexInvite"
      sheet={
        <>
          <SheetTitle>{t("marketing:screen.invitePeople")}</SheetTitle>
          <span className="ds-qr">
            <svg
              width="190"
              height="190"
              viewBox="0 0 21 21"
              fill="#0a0b12"
              fillRule="evenodd"
              shapeRendering="crispEdges"
              aria-hidden="true"
            >
              <path d={QR} />
            </svg>
          </span>
          <span className="ds-code">{CODE}</span>
          <span className="ds-note center">
            {t("marketing:screen.inviteNote")}
          </span>
          <span className="ds-btn soft">{t("marketing:screen.shareCode")}</span>
        </>
      }
    />
  );
}

export function StartScreen() {
  const { t } = useScreenText();
  const ways = [
    ...(trainTogether.nearby
      ? [
          {
            title: t("marketing:screen.wayNearby"),
            body: t("marketing:screen.wayNearbyBody"),
          },
        ]
      : []),
    {
      title: t("marketing:screen.wayOnline"),
      body: t("marketing:screen.wayOnlineBody"),
      on: true,
    },
    {
      title: t("marketing:screen.wayOnePhone"),
      body: t("marketing:screen.wayOnePhoneBody"),
    },
  ];
  return (
    <WorkoutScreen
      workout="alexStart"
      sheet={
        <>
          <span>
            <SheetTitle>{t("marketing:screen.trainTogether")}</SheetTitle>
            <span className="ds-note">
              {t("marketing:screen.startNote", {
                workout: t("marketing:screen.upperB"),
              })}
            </span>
          </span>
          <span className="ds-eyebrow">
            {t("marketing:screen.howYouConnect")}
          </span>
          <span className="ds-ways">
            {ways.map((way) => (
              <span
                key={way.title}
                className={"on" in way ? "ds-way on" : "ds-way"}
              >
                <i />
                <span>
                  <b>{way.title}</b>
                  <small>{way.body}</small>
                </span>
              </span>
            ))}
          </span>
          {/* As in the app: without Nearby there is no choice of who can join. */}
          {trainTogether.nearby ? (
            <>
              <span className="ds-eyebrow">
                {t("marketing:screen.whoCanJoin")}
              </span>
              <span className="ds-choice">
                <span>{t("marketing:screen.private")}</span>
                <span className="on">{t("marketing:screen.partners")}</span>
                <span className="off">{t("marketing:screen.openNearby")}</span>
              </span>
            </>
          ) : (
            <span className="ds-note">{t("marketing:screen.onlineLine")}</span>
          )}
          <span className="ds-btn">{t("marketing:screen.startSession")}</span>
        </>
      }
    />
  );
}

export function JoinScreen() {
  const { t } = useScreenText();
  const sessions = [
    {
      initials: "AK",
      name: "Alex Kerr",
      workout: t("marketing:screen.upperB"),
      people: 3,
      icon: MORE.shield,
      how: t("marketing:screen.verifiedNearby"),
      color: "#34d399",
      join: true,
    },
    {
      initials: "NC",
      name: "Nia Cole",
      workout: t("marketing:screen.pushA"),
      people: 1,
      icon: MORE.radio,
      how: t("marketing:screen.letsYouIn", { name: "Nia" }),
      color: "#8a8a98",
      join: false,
    },
    { initials: "LW", name: "Lee Ward", people: 4 },
    {
      initials: "SP",
      name: "Sam Patel",
      workout: t("marketing:screen.pushA"),
      people: 2,
      icon: MORE.globe,
      how: t("marketing:screen.onlineInternet"),
      color: "#8a8a98",
      join: true,
    },
  ];
  return (
    <Screen style={{ padding: "58px 20px 0", gap: 16 }}>
      <span className="ds-square">
        <Glyph d={ICON.back} color="#c2c2ce" />
      </span>
      <span>
        <span className="ds-eyebrow">
          {t("marketing:screen.trainTogether")}
        </span>
        <span className="ds-h1">{t("marketing:screen.joinTitle")}</span>
        <span className="ds-note light">{t("marketing:screen.joinBody")}</span>
      </span>
      <div className="ds-card" style={{ gap: 10 }}>
        <b>{t("marketing:screen.sessionCode")}</b>
        <span className="ds-input">{CODE}</span>
        <span className="ds-pair">
          <span className="ds-btn quiet small">
            {t("marketing:screen.continue")}
          </span>
          <span className="ds-btn line small">
            <Glyph d={MORE.qr} size={16} />
            {t("marketing:screen.scanQr")}
          </span>
        </span>
      </div>
      <span className="ds-split">
        <span className="ds-eyebrow">{t("marketing:screen.canJoin")}</span>
        <span className="ds-note">{t("marketing:screen.pullDown")}</span>
      </span>
      <div className="ds-card" style={{ padding: "4px 16px" }}>
        {sessions.map((s) => {
          const people = t("marketing:screen.ofFour", { number: s.people });
          return (
            <div
              key={s.name}
              className={`ds-person${s.workout ? "" : " faded"}`}
            >
              <span className="ds-avatar">{s.initials}</span>
              <span className="ds-grow">
                <b>{s.name}</b>
                <small>
                  {s.workout ?? t("marketing:screen.full")} · {people}
                </small>
                {s.icon && (
                  <small className="how" style={{ color: s.color }}>
                    <Glyph d={s.icon} size={16} />
                    {s.how}
                  </small>
                )}
              </span>
              {s.workout && (
                <span className={`ds-btn mini ${s.join ? "soft" : "quiet"}`}>
                  {s.join
                    ? t("marketing:screen.join")
                    : t("marketing:screen.askToJoin")}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </Screen>
  );
}
