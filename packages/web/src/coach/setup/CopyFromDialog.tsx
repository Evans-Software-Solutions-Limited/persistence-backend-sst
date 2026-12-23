import { useState } from "react";
import { Avatar, Dialog, Notice } from "../ui/parts";
import { useT } from "@/lib/useT";

/** "Copy setup from a client" (C11b): pick an active client or invited profile. */
export interface CopySource {
  kind: "client" | "profile";
  id: string;
  name: string;
  initials: string;
  detail: string;
}

export function CopyFromDialog({
  sources,
  busy,
  error,
  clientFirst,
  onCopy,
  onClose,
}: {
  sources: CopySource[];
  busy: boolean;
  error: string | null;
  clientFirst: string;
  onCopy: (source: CopySource) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q
    ? sources.filter((s) => s.name.toLowerCase().includes(q))
    : sources;
  return (
    <Dialog title={t("webCoach:copyFrom.title")} onClose={onClose}>
      <p className="sub" style={{ margin: 0 }}>
        {t("webCoach:copyFrom.intro", { name: clientFirst })}
      </p>
      {sources.length > 5 && (
        <input
          className="fld"
          type="search"
          placeholder={t("webCoach:copyFrom.search")}
          aria-label={t("webCoach:copyFrom.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {sources.length === 0 ? (
        <p className="sub">{t("webCoach:copyFrom.none")}</p>
      ) : (
        <div role="list" aria-label={t("webCoach:say.clients")}>
          {shown.map((s) => (
            <div className="row" role="listitem" key={`${s.kind}-${s.id}`}>
              <Avatar initials={s.initials} size={32} seed={s.name} />
              <span className="tx">
                <span className="n">{s.name}</span>
                <span className="s">{s.detail}</span>
              </span>
              <button
                type="button"
                className="act"
                disabled={busy}
                onClick={() => onCopy(s)}
              >
                {t("webCoach:copyFrom.copy")}
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="footer-bar">
        <button type="button" className="btn sm ghost" onClick={onClose}>
          {t("common:close")}
        </button>
      </div>
    </Dialog>
  );
}
