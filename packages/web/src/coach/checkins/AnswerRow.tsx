import { useT } from "@/lib/useT";
import type { compareRows } from "../lib/forms";
import { useTranslatedText } from "../ui/useTranslatedText";

/** One question. While an answer is translated, one line stands for the row. */
export function AnswerRow({
  row: { q, now, before, trend, ...of },
  clientId,
}: {
  clientId: string;
  row: ReturnType<typeof compareRows>[number];
}) {
  const t = useT();
  const { texts, line } = useTranslatedText(
    [
      { original: now, translation: of.nowTranslation, typed: of.nowTyped },
      {
        original: before,
        translation: of.beforeTranslation,
        typed: of.beforeTyped,
      },
    ],
    clientId,
  );
  return (
    <div className="cmp">
      <span>{q.prompt}</span>
      <span>
        {texts[0] || <span style={{ color: "var(--faint)" }}>—</span>}
        {trend && (
          <span className={`pl ${trend === "up" ? "ok" : "warn"}`}>
            <span aria-hidden="true">{trend === "up" ? "↑" : "↓"}</span>
            <span className="sr-only">
              {trend === "up"
                ? t("webCoach:checkins.upFromBefore")
                : t("webCoach:checkins.downFromBefore")}
            </span>
          </span>
        )}
      </span>
      <span>{texts[1]}</span>
      {line}
    </div>
  );
}
