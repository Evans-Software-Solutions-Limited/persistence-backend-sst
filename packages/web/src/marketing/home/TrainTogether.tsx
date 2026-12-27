import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { trainTogether } from "../config";
import { useMedia } from "../hooks";
import { PEOPLE } from "../phone/data";
import type { ScreenName } from "../phone/extras";
import { Phone } from "../phone/Phone";

const WHO = [
  [PEOPLE.alex, "alexPlace"],
  [PEOPLE.jo, "joPlace"],
  [PEOPLE.sam, "samPlace"],
  [PEOPLE.jade, "jadePlace"],
] as const;

/** Alex starts a session, Jo joins, and then everyone is in. */
const STEPS: readonly (readonly ScreenName[])[] = [
  ["invite"],
  ["alexTwo", "joTwo"],
  ["alex", "jo", "sam", "jade"],
];
const LAST = STEPS.length - 1;
const STEP_MS = 1800;

/** Plays once when it is first seen, then rests on everyone in the session. */
function useSessionSteps() {
  const ref = useRef<HTMLDivElement>(null);
  const still = useMedia(
    "(max-width: 960px), (prefers-reduced-motion: reduce)",
  );
  const canPlay = !still && "IntersectionObserver" in window;
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!canPlay || seen || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [canPlay, seen]);

  useEffect(() => {
    if (!seen || step === LAST) return;
    const id = window.setTimeout(() => setStep(step + 1), STEP_MS);
    return () => window.clearTimeout(id);
  }, [seen, step]);

  return [ref, canPlay ? step : LAST] as const;
}

export function TrainTogether() {
  const t = useT();
  const [ref, step] = useSessionSteps();
  const phones = STEPS[step]!;
  const ways = [
    "online",
    ...(trainTogether.nearby ? (["nearby"] as const) : []),
    "onePhone",
  ] as const;

  return (
    <section className="sec-pad hm-together" id="together">
      <div className="c">
        <div className="sec-head center" data-reveal>
          <h2 className="disp hm-h">
            {t("marketing:home.together.title")}{" "}
            <span className="it">{t("marketing:home.together.accent")}</span>
          </h2>
          <p>{t("marketing:home.together.body")}</p>
        </div>

        <div className="hm-session" ref={ref} data-step={step}>
          <span className={`hm-status${phones.length > 1 ? " live" : ""}`}>
            <i />
            {phones.length > 1
              ? t("marketing:screen.inSync", { number: phones.length })
              : t("marketing:screen.waiting", { number: 1 })}
          </span>
          <div className="hm-four">
            {WHO.map(([person], i) =>
              phones[i] ? (
                <Phone key={person.name} screen={phones[i]} />
              ) : (
                <div key={person.name} className="dev hm-empty" />
              ),
            )}
          </div>
          <ul className="hm-who">
            {WHO.map(([person, place], i) => (
              <li key={person.name} className={phones[i] ? undefined : "off"}>
                <i style={{ borderColor: person.color }} aria-hidden="true">
                  {person.initials}
                </i>
                <span>
                  <b>{person.name}</b>
                  <small>
                    {phones[i]
                      ? t(`marketing:home.together.${place}`)
                      : t("marketing:home.together.notJoined")}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <dl
          className={`hm-rows hm-cols${ways.length === 2 ? " two" : ""}`}
          data-reveal
        >
          {ways.map((way) => (
            <div key={way}>
              <dt>{t(`marketing:home.together.${way}.title`)}</dt>
              <dd>{t(`marketing:home.together.${way}.body`)}</dd>
            </div>
          ))}
        </dl>
        <div className="hm-note" data-reveal>
          <p>{t("marketing:home.together.note")}</p>
          <Link to="/pricing" className="btn btn-line">
            {t("marketing:home.hero.plans")} <span className="arw">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
