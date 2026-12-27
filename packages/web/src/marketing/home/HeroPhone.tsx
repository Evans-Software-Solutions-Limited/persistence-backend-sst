import { useEffect, useState } from "react";
import { useT } from "@/lib/useT";
import { useMedia } from "../hooks";
import { useExtraScreens, type ScreenName } from "../phone/extras";
import { Phone } from "../phone/Phone";

const STEPS = [
  ["alex", "together"],
  ["home", "today"],
  ["workout", "train"],
  ["fuel", "fuel"],
  ["coach", "coach"],
] as const satisfies readonly (readonly [ScreenName, string])[];
const SCREENS = STEPS.map(([screen]) => screen);
const STEP_MS = 5000;
/** The other screens load once the page itself has had time to. */
const LOAD_AFTER_MS = 2500;

/**
 * The large phone, and the names of its five screens. It moves on by itself
 * every five seconds, but not while someone's pointer or keyboard is on it,
 * and never again once they pick a name or press Pause. On a phone, or with
 * Reduce Motion, it only changes when a name is picked.
 */
export function HeroPhone() {
  const t = useT();
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [settled, setSettled] = useState(false);
  const still = useMedia(
    "(max-width: 960px), (prefers-reduced-motion: reduce)",
  );
  const loaded = useExtraScreens(step > 0 || (settled && !still));

  useEffect(() => {
    const id = window.setTimeout(() => setSettled(true), LOAD_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);

  const moving = !still && !paused && !held && loaded !== null;
  useEffect(() => {
    if (!moving) return;
    const id = window.setTimeout(
      () => setStep((step + 1) % STEPS.length),
      STEP_MS,
    );
    return () => window.clearTimeout(id);
  }, [moving, step]);

  return (
    <div
      className="hm-hero-phone"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={(e) => e.target.matches(":focus-visible") && setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div className={`hm-glow${SCREENS[step] === "coach" ? " violet" : ""}`} />
      <Phone screen={SCREENS[step]!} screens={SCREENS} />
      <div
        className="hm-steps"
        role="group"
        aria-label={t("marketing:home.hero.screens")}
      >
        {STEPS.map(([screen, name], i) => (
          <button
            key={screen}
            type="button"
            className={screen === "coach" ? "violet" : undefined}
            aria-pressed={i === step}
            onClick={() => {
              setStep(i);
              setPaused(true);
            }}
          >
            <b>{t(`marketing:home.hero.step.${name}`)}</b>
            <span>{t(`marketing:home.hero.step.${name}Body`)}</span>
          </button>
        ))}
        {!still && (
          <button
            type="button"
            className="hm-pause"
            onClick={() => setPaused(!paused)}
          >
            <svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
              <path
                d={
                  paused ? "M2 0l10 6-10 6z" : "M1 0h3.5v12H1zM7.5 0H11v12H7.5z"
                }
              />
            </svg>
            {paused
              ? t("marketing:home.hero.play")
              : t("marketing:home.hero.pause")}
          </button>
        )}
      </div>
    </div>
  );
}
