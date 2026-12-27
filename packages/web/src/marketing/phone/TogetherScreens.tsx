import { ICON, useScreenText } from "./data";
import { Glyph } from "./parts";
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
