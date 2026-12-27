import { FuelScreen } from "./AthleteScreens";
import { ICON, useScreenText } from "./data";
import { MORE } from "./icons";
import { Glyph } from "./parts";

const CARBS = "#22d3ee";
const FAT = "#fb923c";
const PROTEIN = "#34d399";
/** Units, the same in every language. */
const KCAL = "kcal";
const GRAM = "g";

/** The food page after a scan, as built (LM6c), in dark. */
export function ScannedScreen() {
  const { t, n } = useScreenText();
  const grams = (value: number) =>
    t("marketing:screen.grams", {
      number: n(value, { minimumFractionDigits: 1 }),
    });
  const facts = [
    [
      t("marketing:screen.energy"),
      t("marketing:screen.kcal", { number: n(334) }),
    ],
    [t("marketing:screen.fat"), grams(5)],
    [t("marketing:screen.carbohydrate"), grams(2)],
    [t("marketing:screen.protein"), grams(69)],
  ];
  const macros = [
    [t("marketing:screen.carbs"), CARBS, 2],
    [t("marketing:screen.fat"), FAT, 5],
    [t("marketing:screen.protein"), PROTEIN, 69],
  ] as const;
  return (
    <div className="ds-food">
      <div className="ds-food-under">
        <FuelScreen />
      </div>
      <div className="ds-sheet ds-food-sheet">
        <span className="ds-grip" />
        <div className="ds-food-head">
          <div>
            <b>{t("marketing:screen.scannedFood")}</b>
            <small>
              <Glyph d={MORE.scan} size={13} color={CARBS} />{" "}
              {t("marketing:screen.scanned")}
            </small>
          </div>
          <span className="ds-square round">
            <Glyph d={ICON.close} size={18} />
          </span>
        </div>
        <div className="ds-food-line">
          <span>{t("marketing:screen.servingSize")}</span>
          <em>
            {t("marketing:screen.servingPack", { grams: n(240) })}{" "}
            <Glyph d={ICON.down} size={14} />
          </em>
        </div>
        <div className="ds-food-line">
          <span>{t("marketing:screen.amount")}</span>
          <em className="on">
            {n(1)}{" "}
            <small>
              {t("marketing:screen.amountGrams", { grams: n(240) })}
            </small>
          </em>
        </div>
        <div className="ds-food-line">
          <span>{t("marketing:screen.mealLabel")}</span>
          <em>
            {t("marketing:screen.dinner")} <Glyph d={ICON.down} size={14} />
          </em>
        </div>
        <div className="ds-food-macros">
          <span className="ds-ring">
            <svg width="92" height="92">
              {(
                [
                  ["#232735", 0, 100],
                  [CARBS, 0, 2],
                  [FAT, 2, 14],
                  [PROTEIN, 16, 84],
                ] as const
              ).map(([color, start, share]) => (
                <circle
                  key={color}
                  cx="46"
                  cy="46"
                  r="39"
                  fill="none"
                  stroke={color}
                  strokeWidth="8"
                  pathLength={100}
                  strokeDasharray={`${share} 100`}
                  strokeDashoffset={-start}
                  transform="rotate(-90 46 46)"
                />
              ))}
            </svg>
            <span>
              <b>{n(334)}</b>
              <i>{KCAL}</i>
            </span>
          </span>
          {macros.map(([name, color, value]) => (
            <span className="ds-food-macro" key={color}>
              <i style={{ color }}>{name}</i>
              <b>
                {n(value, { minimumFractionDigits: 1 })}
                <small>{GRAM}</small>
              </b>
            </span>
          ))}
        </div>
        <div className="ds-food-facts">
          <span className="ds-eyebrow">
            {t("marketing:screen.factsFor", { grams: n(240) })}
          </span>
          {facts.map(([name, value]) => (
            <p key={name}>
              <span>{name}</span>
              <b>{value}</b>
            </p>
          ))}
        </div>
        <span className="ds-btn">
          <Glyph d={ICON.check} size={16} />{" "}
          {t("marketing:screen.logDinner", { number: n(334) })}
        </span>
      </div>
    </div>
  );
}

/** Photo logging's results, as built (SnapAISheet + AiDraftConfirm), in dark. */
export function SnapScreen() {
  const { t, n } = useScreenText();
  const foods = [
    [t("marketing:screen.grilledChicken"), 150, 248],
    [t("marketing:screen.whiteRice"), 180, 234],
    [t("marketing:screen.broccoli"), 90, 31],
  ] as const;
  return (
    <div className="ds-food">
      <div className="ds-food-under">
        <FuelScreen />
      </div>
      <div className="ds-sheet ds-food-sheet">
        <div className="ds-food-photo">
          <span>{t("marketing:screen.photoSlot")}</span>
        </div>
        <div className="ds-food-found">
          <i>{t("marketing:screen.snapEyebrow")}</i>
          <b>{t("marketing:screen.foundFoods", { number: foods.length })}</b>
        </div>
        <div className="ds-food-list">
          {foods.map(([name, grams, kcal]) => (
            <p key={name}>
              <u>
                <Glyph d={ICON.check} size={14} color="#042f39" width={3} />
              </u>
              <span>
                {name}
                <small>{t("marketing:screen.kcal", { number: n(kcal) })}</small>
              </span>
              <em>{t("marketing:screen.grams", { number: n(grams) })}</em>
            </p>
          ))}
          <p className="add">
            <Glyph d={ICON.plus} size={16} color={CARBS} />{" "}
            {t("marketing:screen.addMissing")}
          </p>
        </div>
        <span className="ds-food-note">{t("marketing:screen.estimated")}</span>
        <span className="ds-btn">
          {t("marketing:screen.logDinner", { number: n(513) })}
        </span>
      </div>
    </div>
  );
}
