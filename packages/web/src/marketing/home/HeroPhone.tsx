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
 * every five seconds, and waits while someone's pointer or keyboard is on it.
 * On a touch screen, or with Reduce Motion, it only changes when a name is picked.
 */
export function HeroPhone() {
  const t = useT();
  const [step, setStep] = useState(0);
  // Two holds, so letting go of one never ends the other.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  // A finger never leaves the way a mouse does, so one touch holds for good.
  const [touched, setTouched] = useState(false);
  const [settled, setSettled] = useState(false);
  const still = useMedia(
    "(max-width: 960px), (hover: none), (prefers-reduced-motion: reduce)",
  );
  const loaded = useExtraScreens(step > 0 || (settled && !still));

  useEffect(() => {
    const id = window.setTimeout(() => setSettled(true), LOAD_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);

  const moving = !still && !hovered && !focused && !touched && loaded !== null;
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
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerDown={(e) => e.pointerType !== "mouse" && setTouched(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
      onBlur={() => setFocused(false)}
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
            onClick={() => setStep(i)}
          >
            <b>{t(`marketing:home.hero.step.${name}`)}</b>
            <span>{t(`marketing:home.hero.step.${name}Body`)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
