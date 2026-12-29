import { translator } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { useLeadSubmit, isValidEmail } from "./useLeadSubmit";
import { loadTurnstileScript, turnstileSiteKey } from "../lib/turnstile";

/**
 * Marketing lead-capture forms — "Get Persistence updates" (email only; it was
 * the launch waitlist) and a coach enquiry (structured). Both post to the
 * public `/leads/*` Core API endpoints via {@link useLeadSubmit}, carry a box
 * that starts unticked and must be ticked to send (UK GDPR), and a hidden
 * honeypot field the server drops silently when filled.
 *
 * Presentational only beyond the submit hook — styles live under `.mkt
 * .lead-*` in marketing.css so nothing leaks onto /privacy or /terms.
 */

/**
 * Visually-hidden anti-bot field. A real user never sees or fills it.
 *
 * Exported so the founding checkout uses the SAME field name and shape the
 * server already drops on — a second, subtly different honeypot would be a
 * second thing to keep in step.
 */
export function Honeypot({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  // Nobody sees it, and English-only pages use it too.
  const t = translator("en");
  return (
    <div className="lead-hp" aria-hidden="true">
      <label>
        {t("marketing:lead.honeypot")}
        <input
          type="text"
          name="lead_hp"
          tabIndex={-1}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

export function ConsentRow({
  checked,
  onChange,
  id,
  invalid,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  id: string;
  /** True once the form is submitted without ticking — shows the error state. */
  invalid?: boolean;
}) {
  const t = useT();
  return (
    <label
      className={`lead-consent${invalid ? " lead-consent-invalid" : ""}`}
      htmlFor={id}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        required
        aria-required="true"
      />
      <span>
        <span className="lead-consent-req">{t("marketing:lead.required")}</span>
        {t("marketing:lead.consent")}{" "}
        <Link to="/privacy">{t("marketing:cookies.policy")}</Link>.
      </span>
    </label>
  );
}

/** Imperative handle exposed by {@link TurnstileWidget} to its parent form. */
export interface TurnstileHandle {
  /**
   * Resets the underlying widget so Turnstile issues a fresh token. Call
   * this after a failed submit — Cloudflare tokens are single-use, so
   * resubmitting the same (already-consumed) token gets a
   * timeout-or-duplicate rejection and the form would otherwise be stuck
   * until a full page reload.
   */
  reset: () => void;
}

/**
 * Cloudflare Turnstile widget — renders only when `VITE_TURNSTILE_SITE_KEY`
 * is set (spec-30 R3.3); otherwise renders nothing and the form submits
 * exactly as it did before Turnstile existed, matching the backend's
 * unconfigured-secret no-op. Loads the challenge script lazily on mount
 * (never eagerly at app startup) and reports the solved token back to the
 * form via `onToken`. Clears the token via `onToken("")` when Turnstile
 * reports the challenge expired (~5 min); the parent form is responsible
 * for clearing its own token state on a failed submit and calling
 * `ref.current.reset()` so a retry gets a fresh challenge.
 */
export const TurnstileWidget = forwardRef<
  TurnstileHandle,
  { onToken: (token: string) => void }
>(function TurnstileWidget({ onToken }, ref) {
  const siteKey = turnstileSiteKey();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  // Keep the latest callback in a ref so the widget doesn't need to be
  // re-created every time a parent re-renders (e.g. on each keystroke).
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useImperativeHandle(
    ref,
    () => ({
      reset: () => {
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.reset(widgetIdRef.current);
        }
      },
    }),
    [],
  );

  useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(""),
        });
      })
      .catch(() => {
        // Best-effort: a failed script load just means no token is
        // captured. The backend skips verification the same way it does
        // when TURNSTILE_SECRET is unset, so submission still works.
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
      }
    };
  }, [siteKey]);

  if (!siteKey) return null;
  return <div ref={containerRef} className="lead-turnstile" />;
});

/**
 * The wording version of the box below, as `emailUpdates/surfaces.ts` in core
 * names it. The server saves nothing from a page that sends another one, so
 * change both together whenever the box's words change in any language.
 */
export const UPDATES_WORDING = "box-1";

interface UpdatesFields {
  email: string;
  agree: boolean;
  /** The honeypot, under the name the other forms use for it. */
  lead_hp: string;
}

/**
 * "Get Persistence updates" (PER-266, canvas frames 8a–8d): an email address
 * and one box that starts unticked and must be ticked to send. A yes is saved
 * with the page it came from, the campaign and the wording shown.
 */
export function WaitlistForm({
  source,
  campaign,
}: {
  /** Which page this form is on. */
  source: "home" | "updates";
  /** The marketing campaign slug the visitor arrived by, if any. */
  campaign?: string;
}) {
  const t = useT();
  const { status, submit } = useLeadSubmit("waitlist");
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<UpdatesFields>({
    defaultValues: { email: "", agree: false, lead_hp: "" },
    // Nothing is flagged until they try to send.
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileRef = useRef<TurnstileHandle>(null);
  const id = useId();

  const send = async ({ email, lead_hp: hp }: UpdatesFields) => {
    const ok = await submit({
      email: email.trim(),
      source,
      wording: UPDATES_WORDING,
      ...(campaign ? { campaign } : {}),
      hp,
      ...(turnstileToken ? { turnstileToken } : {}),
    });
    if (!ok) {
      // The token Turnstile just issued was consumed by that attempt —
      // reset the widget and clear it so a retry gets a fresh one.
      turnstileRef.current?.reset();
      setTurnstileToken("");
    }
  };

  if (status === "success") {
    return (
      <p className="lead-success" role="status">
        {t("marketing:updates.done")}
      </p>
    );
  }

  // One message at a time: the address first, then the box.
  const unticked = !errors.email && errors.agree !== undefined;
  return (
    <form
      className="lead-form"
      onSubmit={(event) => void handleSubmit(send)(event)}
      noValidate
    >
      <div className="lead-row">
        <input
          type="email"
          className="lead-input"
          placeholder={t("marketing:lead.emailPlaceholder")}
          aria-label={t("marketing:lead.email")}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${id}-email` : undefined}
          autoComplete="email"
          {...register("email", { validate: isValidEmail })}
        />
        <button
          type="submit"
          className="btn btn-accent"
          disabled={status === "submitting"}
        >
          {status === "submitting"
            ? t("marketing:lead.joining")
            : t("marketing:updates.submit")}
        </button>
      </div>
      <label
        className={`lead-consent lead-consent-plain${unticked ? " lead-consent-unticked" : ""}`}
        htmlFor={`${id}-agree`}
      >
        <input
          id={`${id}-agree`}
          type="checkbox"
          aria-invalid={unticked ? true : undefined}
          aria-describedby={unticked ? `${id}-tick` : undefined}
          {...register("agree", { validate: (ticked) => ticked })}
        />
        <span>
          {t("marketing:updates.box")}{" "}
          <Link to="/privacy">{t("marketing:updates.policy")}</Link>.
        </span>
      </label>
      <TurnstileWidget ref={turnstileRef} onToken={setTurnstileToken} />
      <div className="lead-hp" aria-hidden="true">
        <label>
          {translator("en")("marketing:lead.honeypot")}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            {...register("lead_hp")}
          />
        </label>
      </div>
      {errors.email && (
        <p className="lead-error" role="alert" id={`${id}-email`}>
          {t("marketing:lead.badEmail")}
        </p>
      )}
      {unticked && (
        <p className="lead-error" role="alert" id={`${id}-tick`}>
          {t("marketing:lead.tickBox")}
        </p>
      )}
      {status === "error" && (
        <p className="lead-error" role="alert">
          {t("common:somethingWentWrongRetry")}
        </p>
      )}
    </form>
  );
}

export function CoachEnquiryForm() {
  const t = useT();
  const { status, submit } = useLeadSubmit("coach");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [clientCount, setClientCount] = useState("");
  const [currentTool, setCurrentTool] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [hp, setHp] = useState("");
  const [touched, setTouched] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileRef = useRef<TurnstileHandle>(null);

  const emailOk = isValidEmail(email);
  const nameOk = name.trim().length > 0;
  const canSubmit = nameOk && emailOk && consent && status !== "submitting";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!canSubmit) return;
    const ok = await submit({
      name: name.trim(),
      email: email.trim(),
      clientCount,
      currentTool: currentTool.trim(),
      message: message.trim(),
      hp,
      ...(turnstileToken ? { turnstileToken } : {}),
    });
    if (!ok) {
      // The token Turnstile just issued was consumed by that attempt —
      // reset the widget and clear it so a retry gets a fresh one.
      turnstileRef.current?.reset();
      setTurnstileToken("");
    }
  }

  if (status === "success") {
    return (
      <p className="lead-success" role="status">
        {t("marketing:lead.thanks")}
      </p>
    );
  }

  return (
    <form className="lead-form lead-form-stack" onSubmit={onSubmit} noValidate>
      <div className="lead-grid">
        <input
          type="text"
          className="lead-input"
          placeholder={t("marketing:lead.name")}
          aria-label={t("marketing:lead.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
        />
        <input
          type="email"
          className="lead-input"
          placeholder={t("marketing:lead.emailPlaceholder")}
          aria-label={t("marketing:lead.email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
        <select
          className="lead-input"
          aria-label={t("marketing:lead.howManyLabel")}
          value={clientCount}
          onChange={(e) => setClientCount(e.target.value)}
        >
          <option value="">{t("marketing:lead.howMany")}</option>
          <option value="1-5">1–5</option>
          <option value="6-20">6–20</option>
          <option value="21-50">21–50</option>
          <option value="50+">50+</option>
        </select>
        <input
          type="text"
          className="lead-input"
          placeholder={t("marketing:lead.nowUsing")}
          aria-label={t("marketing:lead.tools")}
          value={currentTool}
          onChange={(e) => setCurrentTool(e.target.value)}
        />
      </div>
      <textarea
        className="lead-input lead-textarea"
        placeholder={t("marketing:lead.anything")}
        aria-label={t("marketing:lead.message")}
        rows={3}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <ConsentRow
        checked={consent}
        onChange={setConsent}
        id="coach-consent"
        invalid={touched && nameOk && emailOk && !consent}
      />
      <TurnstileWidget ref={turnstileRef} onToken={setTurnstileToken} />
      <div className="lead-row">
        <button
          type="submit"
          className="btn btn-violet"
          disabled={status === "submitting"}
        >
          {status === "submitting"
            ? t("marketing:lead.sending")
            : t("marketing:lead.register")}
        </button>
      </div>
      {touched && !(nameOk && emailOk) && (
        <p className="lead-error" role="alert">
          {t("marketing:lead.nameAndEmail")}
        </p>
      )}
      {touched && nameOk && emailOk && !consent && (
        <p className="lead-error" role="alert">
          {t("marketing:lead.tickConsent")}
        </p>
      )}
      {status === "error" && (
        <p className="lead-error" role="alert">
          {t("common:somethingWentWrongRetry")}
        </p>
      )}
      <Honeypot value={hp} onChange={setHp} />
    </form>
  );
}
