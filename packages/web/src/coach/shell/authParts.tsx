import type { FormEvent, ReactNode } from "react";
import { useT } from "@/lib/useT";
import "../coach.css";

/**
 * Shared frame for the signed-out coach screens (sign in, forgot password,
 * set a new password; PER-162). Same layout the PER-124 sign-in used.
 */
export function AuthPage({
  onSubmit,
  children,
}: {
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <div className="persistence-coach">
      <main className="center-page">
        <form
          noValidate
          style={{
            width: "100%",
            maxWidth: 400,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
          onSubmit={onSubmit}
        >
          {children}
        </form>
      </main>
    </div>
  );
}

export function AuthBrand() {
  const t = useT();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <b style={{ fontSize: 17, letterSpacing: -0.4 }}>{t("common:brand")}</b>
      <span
        className="pl plV"
        style={{ height: 20, fontSize: 10, letterSpacing: 1.2 }}
      >
        {t("webCoach:auth.coachBadge")}
      </span>
    </div>
  );
}

/** "or" between two ways in, as on the app's sign-in screen. */
export function Divider() {
  const t = useT();
  const line = { flex: 1, height: 1, background: "var(--line-2)" };
  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: 12 }}
      aria-hidden="true"
    >
      <span style={line} />
      <span
        style={{
          font: "500 11px var(--font)",
          color: "var(--muted)",
          textTransform: "uppercase",
          letterSpacing: 3,
        }}
      >
        {t("webCoach:auth.or")}
      </span>
      <span style={line} />
    </div>
  );
}

export function FieldError({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  return (
    <span className="err" id={id} role="alert">
      {children}
    </span>
  );
}
