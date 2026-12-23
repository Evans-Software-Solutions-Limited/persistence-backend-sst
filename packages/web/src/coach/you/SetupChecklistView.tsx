import { Link } from "react-router";
import { useT } from "@/lib/useT";
import { LoadError } from "../ui/parts";
import { IconChevronRow, IconCircle, IconCircleCheck } from "./icons";
import { setupStepCopy } from "./lib";
import type { SetupStepKey } from "./types";
import "./you.css";

/**
 * C9a "Setup checklist" (PER-217): the coach's six setup steps, each done or
 * still to do, with a link to where it's done. Every step comes from data
 * the coach already has; nothing here is stored.
 */
export interface SetupChecklistViewProps {
  state:
    | { state: "loading" }
    | { state: "error"; onRetry: () => void }
    | {
        state: "ok";
        steps: { key: SetupStepKey; done: boolean }[];
        done: number;
      };
}

export function SetupChecklistView({ state: s }: SetupChecklistViewProps) {
  const t = useT();
  return (
    <div className="yo-page yo-setup">
      <header>
        <p className="eb">{t("webCoachTools:you.eyebrow")}</p>
        <h1 className="h1">{t("webCoachTools:you.setupTitle")}</h1>
        <span className="yo-line">
          {s.state === "ok"
            ? s.done === s.steps.length
              ? t("webCoachTools:you.allDone", { count: s.steps.length })
              : t("webCoachTools:you.stepsDone", {
                  done: s.done,
                  count: s.steps.length,
                })
            : t("webCoachTools:you.stepsIntro")}
        </span>
      </header>
      {s.state === "loading" && (
        <p className="yo-muted" role="status">
          {t("webCoachTools:you.loadingChecklist")}
        </p>
      )}
      {s.state === "error" && (
        <LoadError
          message={t("webCoachTools:you.checklistFailed")}
          onRetry={s.onRetry}
        />
      )}
      {s.state === "ok" && (
        <ol className="yo-rows" aria-label={t("webCoachTools:you.setupSteps")}>
          {s.steps.map((step) => {
            const copy = setupStepCopy(step.key);
            return (
              <li key={step.key}>
                <Link
                  to={copy.to}
                  className={`yo-row${step.done ? " done" : ""}`}
                >
                  <span className="yo-row-ic yo-step-ic">
                    {step.done ? <IconCircleCheck /> : <IconCircle />}
                  </span>
                  <span className="yo-row-tx">
                    <span className="yo-row-n">
                      {copy.title}
                      <span className="sr-only">
                        {" "}
                        {step.done
                          ? t("webCoachTools:you.stepDone")
                          : t("webCoachTools:you.stepToDo")}
                      </span>
                    </span>
                    <span className="yo-row-s">{copy.hint}</span>
                  </span>
                  <span className="yo-row-s">
                    {step.done ? t("webCoachTools:say.done") : copy.action}
                  </span>
                  <span className="yo-row-chev">
                    <IconChevronRow />
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
