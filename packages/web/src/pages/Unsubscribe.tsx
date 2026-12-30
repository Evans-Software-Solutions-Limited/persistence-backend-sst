import { marketingApiBase } from "@/lib/marketingApiBase";
import { useT } from "@/lib/useT";
import { CONTACT_EMAIL } from "@/marketing/config";
import "@/marketing/fonts";
import "@/marketing/marketing.css";
import { useSeo } from "@/marketing/seo";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";

/**
 * `/unsubscribe?token=…` (PER-266, canvas frames 6a–6c): the link in a
 * marketing email. No sign-in. Opening it turns the emails off straight away;
 * "Resubscribe" turns them back on.
 *
 * The token is the address's own random value and says nothing about who it
 * belongs to. `App` still mounts this page outside the marketing tree, so no
 * pixel or affiliate tag ever sees an address with a token in it.
 */
type State = "working" | "off" | "on" | "failed";

const TOKEN = /^[0-9a-f]{64}$/;

async function answer(token: string, wants: boolean): Promise<State> {
  try {
    const res = await fetch(
      `${marketingApiBase()}/email-updates/${wants ? "resubscribe" : "unsubscribe"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      ok?: unknown;
      status?: unknown;
    } | null;
    if (!res.ok || body?.ok !== true) return "failed";
    return body.status === "on" ? "on" : "off";
  } catch {
    return "failed";
  }
}

export default function Unsubscribe() {
  const t = useT();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const valid = TOKEN.test(token);
  const [state, setState] = useState<State>(valid ? "working" : "failed");
  /**
   * A press that didn't go through. They stay on the page that is still true
   * (unsubscribed, or back on the list), with a line asking them to try again:
   * "You haven't been unsubscribed yet" would be false here.
   */
  const [retry, setRetry] = useState(false);
  const shown = useRef<"off" | "on">("off");
  /** The newest request wins: an older answer arriving late is dropped. */
  const latest = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const titles = {
    working: t("common:brand"),
    off: t("marketing:updates.unsub.offTitle"),
    on: t("marketing:updates.unsub.onTitle"),
    failed: t("marketing:updates.unsub.failTitle"),
  };
  useSeo({
    title: titles[state],
    description: t("marketing:updates.unsub.offBody"),
    path: "/unsubscribe",
    noindex: true,
  });

  /** A press on Resubscribe or Unsubscribe. */
  const press = (wants: boolean) => {
    const from = shown.current;
    const mine = ++latest.current;
    setRetry(false);
    setState("working");
    void answer(token, wants).then((next) => {
      if (mine !== latest.current) return;
      setRetry(next === "failed");
      setState(next === "failed" ? from : next);
    });
  };
  useEffect(() => {
    if (state === "off" || state === "on") shown.current = state;
  }, [state]);

  // Opening the link is the unsubscribe: the page starts out "working".
  useEffect(() => {
    if (!valid) return;
    const mine = ++latest.current;
    void answer(token, false).then((next) => {
      if (mine === latest.current) setState(next);
    });
  }, [valid, token]);

  // Tell a screen reader what happened, once it has.
  useEffect(() => {
    if (state !== "working") heading.current?.focus();
  }, [state]);

  return (
    <div className="mkt">
      <div className="unsub-page">
        <div className="unsub-brand">{t("common:brand")}</div>
        <main className="unsub-main" aria-busy={state === "working"}>
          {state === "working" && (
            <p className="unsub-body" role="status">
              {t("marketing:updates.unsub.working")}
            </p>
          )}
          {state === "off" && (
            <>
              <h1 className="unsub-title" tabIndex={-1} ref={heading}>
                {t("marketing:updates.unsub.offTitle")}
              </h1>
              <p className="unsub-body">
                {t("marketing:updates.unsub.offBody")}
              </p>
              <div className="unsub-action">
                {t("marketing:updates.unsub.changed")}{" "}
                <button type="button" onClick={() => press(true)}>
                  {t("marketing:updates.unsub.resubscribe")}
                </button>
              </div>
            </>
          )}
          {state === "on" && (
            <>
              <h1 className="unsub-title" tabIndex={-1} ref={heading}>
                {t("marketing:updates.unsub.onTitle")}
              </h1>
              <p className="unsub-body">
                {t("marketing:updates.unsub.onBody")}
              </p>
              <div className="unsub-action">
                <button type="button" onClick={() => press(false)}>
                  {t("marketing:updates.unsub.unsubscribe")}
                </button>
              </div>
            </>
          )}
          {state === "failed" && (
            <>
              <h1 className="unsub-title" tabIndex={-1} ref={heading}>
                {t("marketing:updates.unsub.failTitle")}
              </h1>
              <p className="unsub-body">
                {t("marketing:updates.unsub.failBody")}
              </p>
              <div className="unsub-action">
                <a
                  href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t("marketing:updates.unsub.subject"))}`}
                >
                  {t("marketing:updates.unsub.emailUs")}
                </a>
              </div>
            </>
          )}
          {retry && state !== "working" && (
            <p className="lead-error" role="alert">
              {t("common:somethingWentWrongRetry")}
            </p>
          )}
        </main>
        <p className="unsub-company">{t("marketing:updates.unsub.company")}</p>
      </div>
    </div>
  );
}
