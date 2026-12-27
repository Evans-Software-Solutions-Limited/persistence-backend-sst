import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/useT";
import { useMedia } from "../hooks";
import { CheckIcon } from "../icons";
import type { ScreenName } from "../phone/extras";
import { Phone } from "../phone/Phone";

const DISCIPLINES = [
  { key: "train", front: "workout", behind: "totals" },
  { key: "fuel", front: "fuel", behind: "mealprint" },
  { key: "progress", front: "history", behind: "record" },
] as const satisfies readonly {
  key: string;
  front: ScreenName;
  behind: ScreenName;
}[];
const POINTS = {
  train: ["timers", "prs", "templates"],
  fuel: ["database", "scanning", "snap"],
  progress: ["trends", "composition", "health"],
} as const;

function Points({ of }: { of: keyof typeof POINTS }) {
  const t = useT();
  return (
    <ul className="hm-list">
      {POINTS[of].map((point) => (
        <li key={point}>
          <CheckIcon />
          {t(`marketing:home.${of}.${point}` as "marketing:home.train.timers")}
        </li>
      ))}
    </ul>
  );
}

/** How far through the section someone has scrolled: 0, 1 or 2. */
function useScrollStep(active: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!active) return;
    const measure = () => {
      const box = ref.current?.getBoundingClientRect();
      if (!box) return;
      const share = -box.top / Math.max(1, box.height - window.innerHeight);
      setStep(Math.min(2, Math.max(0, Math.floor(share * 3))));
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [active]);
  return [ref, step] as const;
}

/**
 * Train, Fuel and Progress. On a large screen the section holds still and its
 * phones change as you scroll. Anywhere it wouldn't fit (a small window, or a
 * page zoomed in to read it), and with Reduce Motion, all three are laid out.
 */
export function Disciplines() {
  const t = useT();
  const holds = useMedia(
    "(min-width: 1100px) and (min-height: 760px) and (prefers-reduced-motion: no-preference)",
  );
  const [ref, step] = useScrollStep(holds);
  const heading = (
    <div>
      <span className="kicker c-accent">
        {t("marketing:home.system.kicker")}
      </span>
      <h2 className="disp">
        {t("marketing:home.system.line1")}{" "}
        <span className="it">{t("marketing:home.system.line2")}</span>
      </h2>
      <p className="hm-lead">{t("marketing:home.system.body")}</p>
    </div>
  );

  return (
    <section
      ref={ref}
      id="pillars"
      className={holds ? "hm-loop holds" : "hm-loop sec-pad"}
    >
      <div className="c">
        {holds ? (
          <div className="hm-loop-grid">
            <div>
              {heading}
              <div className="hm-loop-list">
                {DISCIPLINES.map(({ key }, i) => (
                  <div key={key} className={`${key}${i === step ? " on" : ""}`}>
                    <h3>{t(`marketing:home.${key}.title`)}</h3>
                    {/* Folded, not removed: a screen reader still reads it. */}
                    <div className="hm-fold">
                      <div>
                        <p>{t(`marketing:home.${key}.body`)}</p>
                        <Points of={key} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="hm-pair wide">
              <div className="hm-glow" />
              <Phone
                className="behind"
                screen={DISCIPLINES[step]!.behind}
                screens={DISCIPLINES.map(({ behind }) => behind)}
              />
              <Phone
                className="front"
                screen={DISCIPLINES[step]!.front}
                screens={DISCIPLINES.map(({ front }) => front)}
              />
            </div>
          </div>
        ) : (
          <>
            {heading}
            <div className="hm-cols">
              {DISCIPLINES.map(({ key, front }) => (
                <div key={key} className={key}>
                  <div className="hm-crop">
                    <Phone screen={front} />
                  </div>
                  <h3>{t(`marketing:home.${key}.title`)}</h3>
                  <p>{t(`marketing:home.${key}.body`)}</p>
                  <Points of={key} />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
