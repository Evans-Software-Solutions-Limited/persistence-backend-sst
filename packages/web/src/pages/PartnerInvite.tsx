import { appDestination } from "@/lib/appDestination";
import { appFor } from "@/lib/appFor";
import { currentPlatform } from "@/lib/platform";
import { useT } from "@/lib/useT";
import { appStoreLive, appStoreUrl } from "@/marketing/config";
import { useEffect, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";

/**
 * A training partner's invitation link (PER-265):
 * `https://persistence.evans-software-solutions.com/partner?code=…`.
 *
 * The app shares this in place of its own-scheme link, which messengers don't
 * make tappable and which does nothing on a phone without the app. The page
 * hands the code to the app (`<scheme>://together/partners?code=…`), where the
 * person is found and nobody is added until an invitation is sent and
 * accepted. `App` mounts this page outside the marketing tree, so no pixel or
 * affiliate tag sees the address with the code in it.
 *
 * Opening the app waits for a tap: a phone without the app shows an error for
 * a link it's sent to on its own, and Android refuses one outright.
 */
const CODE = /^[A-Za-z0-9_-]{32}$/;

const wrap: CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "1rem",
  padding: "2rem",
  textAlign: "center",
  color: "var(--foreground)",
  background: "var(--background)",
};

const card: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "1rem",
  maxWidth: "26rem",
};

const button: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "0.75rem 1.5rem",
  borderRadius: "0.75rem",
  fontWeight: 600,
  color: "var(--primary-foreground)",
  background: "var(--primary)",
  textDecoration: "none",
};

const muted: CSSProperties = { color: "var(--muted-foreground)" };
const plain: CSSProperties = { color: "var(--primary)", fontWeight: 600 };

const PartnerInvite = () => {
  const t = useT();
  const [params] = useSearchParams();
  const given = params.get("code") ?? "";
  const code = CODE.test(given) ? given : null;
  // An iPad's browser says it's a Mac; only the touch screen gives it away.
  const sniffed = currentPlatform();
  const platform =
    sniffed === "other" &&
    /Macintosh/.test(navigator.userAgent) &&
    navigator.maxTouchPoints > 1
      ? "ios"
      : sniffed;
  // Asked again for an iPad, which the site's own check takes for a computer.
  const sited = appDestination();
  const store =
    platform === "ios" && appStoreLive()
      ? { ...sited, href: appStoreUrl()! }
      : sited;
  const app = appFor(window.location.hostname);
  const path = `together/partners?code=${code}`;
  const open =
    platform === "android"
      ? `intent://${path}#Intent;scheme=${app.scheme};package=${app.androidPackage};S.browser_fallback_url=${encodeURIComponent(new URL(store.href, window.location.origin).href)};end`
      : `${app.scheme}://${path}`;

  useEffect(() => {
    document.title = t("marketing:partner.tab");
  }, [t]);

  // A link to one person: not for a search index.
  useEffect(() => {
    const found = document.head.querySelector<HTMLMetaElement>(
      'meta[name="robots"]',
    );
    const robots = found ?? document.createElement("meta");
    const previous = found?.getAttribute("content") ?? null;
    if (!found) {
      robots.setAttribute("name", "robots");
      document.head.appendChild(robots);
    }
    robots.setAttribute("content", "noindex, nofollow");
    // Nor may the page this one leads to learn the address with the code.
    const referrer = document.createElement("meta");
    referrer.name = "referrer";
    referrer.content = "no-referrer";
    document.head.append(referrer);
    return () => {
      referrer.remove();
      if (!found) robots.remove();
      else if (previous !== null) robots.setAttribute("content", previous);
    };
  }, []);

  return (
    <main style={wrap}>
      <div style={card}>
        <img
          src="/apple-touch-icon.png"
          alt=""
          aria-hidden="true"
          width={64}
          height={64}
          style={{ borderRadius: "1rem" }}
        />
        <h1 style={{ fontSize: "1.75rem", fontWeight: 700 }}>
          {t("marketing:partner.title")}
        </h1>
        {code === null ? (
          <p style={muted}>{t("marketing:partner.incomplete")}</p>
        ) : platform === "other" ? (
          <p style={muted}>{t("marketing:partner.onPhone")}</p>
        ) : (
          <>
            <p style={muted}>{t("marketing:partner.body")}</p>
            <a href={open} style={button}>
              {t("marketing:partner.open")}
            </a>
            <p style={muted}>{t("marketing:partner.noApp")}</p>
            <a href={store.href} style={plain}>
              {t("marketing:store.getApp")}
            </a>
          </>
        )}
        <Link to="/" style={plain}>
          {t("marketing:login.home")}
        </Link>
      </div>
    </main>
  );
};

export default PartnerInvite;
