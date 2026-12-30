import { useId } from "react";
import "./emailChoiceBox.css";

/**
 * The marketing-email checkbox (PER-266, canvas "Email updates" 4–5). Paid
 * sign-ups pass `line`, the sentence above "Don't email me these".
 * `variant` is the form it sits on.
 */
export function EmailChoiceBox({
  variant,
  line,
  label,
  checked,
  disabled,
  onChange,
}: {
  variant: "coach" | "offer" | "blc";
  line?: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className={`email-choice email-choice-${variant}`}>
      {line && (
        <p id={`${id}-line`} className="email-choice-line">
          {line}
        </p>
      )}
      <label className="email-choice-row" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          className="email-choice-box"
          aria-describedby={line ? `${id}-line` : undefined}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>{label}</span>
      </label>
    </div>
  );
}
