import { Link } from "react-router";
import { LoadError } from "../ui/parts";
import { IconChevronRow, IconCircle, IconCircleCheck } from "./icons";
import { SETUP_STEP_COPY } from "./lib";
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
  return (
    <div className="yo-page yo-setup">
      <header>
        <p className="eb">You · settings</p>
        <h1 className="h1">Setup checklist</h1>
        <span className="yo-line">
          {s.state === "ok"
            ? s.done === s.steps.length
              ? `All ${s.steps.length} steps done. Your practice is ready.`
              : `${s.done} of ${s.steps.length} steps done.`
            : "The steps that get your practice ready."}
        </span>
      </header>
      {s.state === "loading" && (
        <p className="yo-muted" role="status">
          Loading your checklist…
        </p>
      )}
      {s.state === "error" && (
        <LoadError
          message="We couldn't load your checklist."
          onRetry={s.onRetry}
        />
      )}
      {s.state === "ok" && (
        <ol className="yo-rows" aria-label="Setup steps">
          {s.steps.map((step) => {
            const copy = SETUP_STEP_COPY[step.key];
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
                        {step.done ? " (done)" : " (to do)"}
                      </span>
                    </span>
                    <span className="yo-row-s">{copy.hint}</span>
                  </span>
                  <span className="yo-row-s">
                    {step.done ? "Done" : copy.action}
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
