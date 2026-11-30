import { IconSearch } from "../ui/icons";
import { Avatar, Dialog, Notice, Toggle } from "../ui/parts";
import { startsLine } from "./programmes";

export interface AssignOption {
  id: string;
  name: string;
  initials: string;
  /** Already on this programme: shown, not pickable. */
  onIt: boolean;
}

export interface AssignFailure {
  name: string;
  message: string;
}

export interface AssignProgrammeDialogProps {
  programmeName: string;
  /** "48 workouts", or null while the programme loads. */
  workoutsLine: string | null;
  query: string;
  options: AssignOption[] | null;
  selected: string[];
  showInPlan: boolean;
  showInLibrary: boolean;
  fieldError: string | null;
  failures: AssignFailure[];
  error: string | null;
  busy: boolean;
  offline: boolean;
  onQuery: (q: string) => void;
  onToggle: (clientId: string) => void;
  onShowInPlan: (v: boolean) => void;
  onShowInLibrary: (v: boolean) => void;
  onSubmit: () => void;
  onClose: () => void;
}

/** C12d Assign programme, several clients at once, and S10. */
export function AssignProgrammeDialog(p: AssignProgrammeDialogProps) {
  const chosen = (p.options ?? []).filter((o) => p.selected.includes(o.id));
  return (
    <Dialog title="Assign programme" onClose={p.onClose}>
      <span className="sub" style={{ marginTop: -8 }}>
        {p.programmeName}
        {p.workoutsLine ? ` · ${p.workoutsLine}` : ""}
      </span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="fl">Clients</legend>
          <label className="search-field">
            <IconSearch size={16} />
            <span className="sr-only">Search your clients</span>
            <input
              type="search"
              className="fld"
              placeholder="Search your clients"
              value={p.query}
              onChange={(e) => p.onQuery(e.target.value)}
            />
          </label>
          <div className="lib-dlg-list" role="group" aria-label="Clients">
            {p.options === null ? (
              <p className="sub">Loading…</p>
            ) : p.options.length === 0 ? (
              <p className="hint">
                {p.query ? "No clients match." : "No active clients yet."}
              </p>
            ) : (
              p.options.map((o) => (
                <label
                  key={o.id}
                  className="lib-pick"
                  aria-disabled={o.onIt || undefined}
                >
                  <input
                    type="checkbox"
                    className="pick"
                    checked={o.onIt || p.selected.includes(o.id)}
                    disabled={o.onIt || p.busy}
                    onChange={() => p.onToggle(o.id)}
                  />
                  <Avatar initials={o.initials} seed={o.name} />
                  <span className="tx" style={{ flex: 1 }}>
                    <span className="n">{o.name}</span>
                    {o.onIt && (
                      <span className="s">Already on this programme</span>
                    )}
                  </span>
                </label>
              ))
            )}
          </div>
          {p.fieldError && (
            <span className="err" role="alert">
              {p.fieldError}
            </span>
          )}
        </fieldset>
        {chosen.length > 0 && (
          <p className="hint" style={{ margin: 0 }}>
            {startsLine(chosen.map((c) => c.name))}
          </p>
        )}
        <div className="row">
          <span className="tx">
            <span className="n">Show in training plan</span>
          </span>
          <Toggle
            checked={p.showInPlan}
            label="Show in training plan"
            onChange={p.onShowInPlan}
            disabled={p.busy}
          />
        </div>
        <div className="row">
          <span className="tx">
            <span className="n">Show in workouts library</span>
          </span>
          <Toggle
            checked={p.showInLibrary}
            label="Show in workouts library"
            onChange={p.onShowInLibrary}
            disabled={p.busy}
          />
        </div>
        {p.failures.length > 0 && (
          <Notice tone="error">
            <span>
              {p.failures.map((f) => (
                <span key={f.name} style={{ display: "block" }}>
                  {f.name}: {f.message}
                </span>
              ))}
            </span>
          </Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div className="footer-bar">
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={p.busy || p.offline}
          >
            {p.busy
              ? "Assigning…"
              : chosen.length > 1
                ? `Assign to ${chosen.length} clients`
                : "Assign programme"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
