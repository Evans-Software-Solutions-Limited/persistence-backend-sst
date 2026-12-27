import { Link } from "react-router";
import { COACH_PLANS_PATH } from "@/lib/coachPlans";
import { useT } from "@/lib/useT";
import { CheckIcon } from "../icons";
import { Phone } from "../phone/Phone";

export function TwoWays() {
  const t = useT();
  return (
    <section className="sec-pad" id="ways-in">
      <div className="c">
        <div className="sec-head">
          <h2 className="disp" data-reveal>
            {t("marketing:home.two.line1")}{" "}
            <span className="it">{t("marketing:home.two.line2")}</span>
          </h2>
        </div>
        <div className="hm-two">
          {(["you", "coach"] as const).map((who) => (
            <div key={who} className={`hm-way ${who}`} data-reveal>
              <span
                className={`kicker ${who === "you" ? "c-accent" : "c-violet"}`}
              >
                {t(`marketing:home.two.${who}.kicker`)}
              </span>
              <h3 className="disp">
                {t(`marketing:home.two.${who}.line1`)}{" "}
                <span className="it">
                  {t(`marketing:home.two.${who}.line2`)}
                </span>
              </h3>
              <p>{t(`marketing:home.two.${who}.body`)}</p>
              <div className="hm-way-foot">
                <div>
                  <ul className="hm-list">
                    {(["point1", "point2", "point3"] as const).map((point) => (
                      <li key={point}>
                        <CheckIcon />
                        {t(`marketing:home.two.${who}.${point}`)}
                      </li>
                    ))}
                  </ul>
                  {who === "you" ? (
                    <a href="#download" className="btn btn-line">
                      {t("marketing:store.getApp")}{" "}
                      <span className="arw">→</span>
                    </a>
                  ) : (
                    <Link to={COACH_PLANS_PATH} className="btn btn-line">
                      {t("marketing:home.coach.plans")}{" "}
                      <span className="arw">→</span>
                    </Link>
                  )}
                </div>
                <Phone screen={who === "you" ? "home" : "coach"} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
