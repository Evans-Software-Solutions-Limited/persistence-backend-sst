import { useT } from "@/lib/useT";
import { WorkoutScreen } from "./WorkoutScreen";
import {
  isExtra,
  useExtraScreens,
  useNear,
  WORKOUT_OF,
  type Extras,
  type ScreenName,
} from "./extras";
import "./phone.css";

function ScreenOf({
  name,
  extras,
}: {
  name: ScreenName;
  extras: Extras | null;
}) {
  if (!isExtra(name)) return <WorkoutScreen workout={WORKOUT_OF[name]} />;
  const Extra = extras?.[name];
  return Extra ? <Extra /> : null;
}

/**
 * An iPhone showing one screen of the app, drawn in HTML at its real 402 × 874
 * and scaled by `--k`, which the page's CSS sets. So it stays sharp, follows
 * the language, and takes up its space before anything has loaded. To a screen
 * reader it is one picture with a description.
 */
export function Phone({
  screen,
  screens = [screen],
  className = "",
}: {
  screen: ScreenName;
  /** Every screen this phone can show; `screen` is faded in. */
  screens?: readonly ScreenName[];
  className?: string;
}) {
  const t = useT();
  const [ref, near] = useNear<HTMLDivElement>();
  const loaded = useExtraScreens(near && isExtra(screen));
  return (
    <div
      ref={ref}
      className={`dev ${className}`}
      role="img"
      aria-label={t(`marketing:screen.alt.${screen}`)}
      data-screen={screen}
    >
      <div className="dev-glass" aria-hidden="true">
        {screens
          .filter((name) => name === screen || loaded || !isExtra(name))
          .map((name) => (
            <div
              key={name}
              className={`dev-screen${name === screen ? " on" : ""}`}
            >
              <ScreenOf name={name} extras={loaded} />
            </div>
          ))}
        <div className="dev-status">
          <span>9:41</span>
          <i />
          <svg width="66" height="14" viewBox="0 0 66 14" fill="#f4f4f8">
            <path d="M0 9a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1zM5 7a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM10 4a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1zM15 1a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1z" />
            <rect
              x="38"
              y="1"
              width="23"
              height="11"
              rx="3.5"
              fill="none"
              stroke="#f4f4f8"
              strokeOpacity=".5"
            />
            <rect x="40" y="3" width="17" height="7" rx="2" />
          </svg>
        </div>
      </div>
    </div>
  );
}
