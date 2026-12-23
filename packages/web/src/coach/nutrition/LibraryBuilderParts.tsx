import { useId } from "react";
import { useT } from "@/lib/useT";
import { IconPlus, IconTrash } from "../ui/icons";

/**
 * The pieces the recipe and saved-meal builders share: a search that adds a
 * food (or recipe) to the list, and the list with an amount per row and its
 * kcal as typed. Presenters only.
 */

export interface PickRow {
  id: string;
  name: string;
  sub: string;
  kcal: string;
}

export interface PickSearchProps {
  label: string;
  query: string;
  /** null while searching. */
  rows: PickRow[] | null;
  empty: string;
  /** Optional Foods · Your recipes switch. */
  tabs?: {
    value: string;
    options: [string, string][];
    onChange: (value: string) => void;
  };
  onQuery: (q: string) => void;
  onPick: (id: string) => void;
}

export function PickSearch(p: PickSearchProps) {
  const t = useT();
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <input
        className="fld"
        type="search"
        placeholder={p.label}
        aria-label={p.label}
        value={p.query}
        onChange={(e) => p.onQuery(e.target.value)}
      />
      {p.tabs && (
        <div
          className="seg"
          role="radiogroup"
          aria-label={t("webCoachTools:foodLibrary.addFrom")}
        >
          {p.tabs.options.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={p.tabs!.value === key}
              onClick={() => p.tabs!.onChange(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div
        role="group"
        aria-label={t("webCoachTools:foodLibrary.searchResults")}
        style={{ display: "grid", gap: 4, maxHeight: 220, overflow: "auto" }}
      >
        {p.rows === null ? (
          <p className="sub">{t("webCoachTools:foodLibrary.searching")}</p>
        ) : p.rows.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            {p.empty}
          </p>
        ) : (
          p.rows.map((r) => (
            <button
              key={r.id}
              type="button"
              className="row"
              aria-label={t("webCoachTools:foodLibrary.addName", {
                name: r.name,
              })}
              onClick={() => p.onPick(r.id)}
            >
              <span aria-hidden="true" className="check todo">
                <IconPlus size={14} />
              </span>
              <span className="tx">
                <span className="n">{r.name}</span>
                <span className="s">{r.sub}</span>
              </span>
              <span className="mono">{r.kcal}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

export interface PickedRow {
  key: string;
  name: string;
  amount: string;
  /** "g", "× 100 g", "× portion" */
  unit: string;
  kcal: string;
  error: string | null;
}

export function PickedList({
  title,
  rows,
  amountLabel,
  empty,
  error,
  onAmount,
  onRemove,
}: {
  title: string;
  rows: PickedRow[];
  amountLabel: string;
  empty: string;
  error: string | null;
  onAmount: (key: string, text: string) => void;
  onRemove: (key: string) => void;
}) {
  const id = useId();
  const t = useT();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-t`}
      style={{ display: "grid", gap: 6 }}
    >
      <span id={`${id}-t`} className="fl">
        {title}
      </span>
      {rows.length === 0 && (
        <p className="hint" style={{ margin: 0 }}>
          {empty}
        </p>
      )}
      {rows.map((r) => (
        <div key={r.key} className="row">
          <div className="tx">
            <span className="n">{r.name}</span>
            {r.error && (
              <span className="err" role="alert">
                {r.error}
              </span>
            )}
          </div>
          <input
            className="fld mono"
            style={{ width: 72 }}
            inputMode="decimal"
            aria-label={t("webCoachTools:foodLibrary.amountOf", {
              label: amountLabel,
              name: r.name,
            })}
            aria-invalid={r.error ? "true" : undefined}
            value={r.amount}
            onChange={(e) => onAmount(r.key, e.target.value)}
          />
          <span className="hint" style={{ minWidth: 64 }}>
            {r.unit}
          </span>
          <span className="mono" style={{ minWidth: 48, textAlign: "right" }}>
            {r.kcal}
          </span>
          <button
            type="button"
            className="ibtn danger"
            aria-label={t("webCoachTools:foodLibrary.removeName", {
              name: r.name,
            })}
            onClick={() => onRemove(r.key)}
          >
            <IconTrash size={14} />
          </button>
        </div>
      ))}
      {error && (
        <span className="err" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
