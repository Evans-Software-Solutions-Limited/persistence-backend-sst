import { useState } from "react";
import { useForm } from "react-hook-form";
import { messageAt } from "@/lib/form";
import { isCoachApiError } from "../api/coachApi";
import { useOnline, useRoster } from "../hooks/coachQueries";
import { IconSearch } from "../ui/icons";
import { Avatar, Dialog, Notice } from "../ui/parts";
import { useLibraryApi } from "./api";
import {
  assignWorkoutError,
  assignWorkoutResolver,
  type AssignWorkoutValues,
} from "./assignForm";

export interface AssignWorkoutDialogProps {
  workoutName: string;
  query: string;
  clients: { id: string; name: string; initials: string }[] | null;
  clientId: string;
  fieldError: string | null;
  error: string | null;
  busy: boolean;
  offline: boolean;
  onQuery: (q: string) => void;
  onPick: (id: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

/**
 * Assign one workout from Workouts (Brad, 29 Nov: existing patterns): the
 * iPhone Assign workout sheet as a dialog, one client, no due date.
 */
export function AssignWorkoutDialog(p: AssignWorkoutDialogProps) {
  return (
    <Dialog title="Assign workout" onClose={p.onClose}>
      <span className="sub" style={{ marginTop: -8 }}>
        {p.workoutName}
      </span>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
          <legend className="fl">Client</legend>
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
          <div className="lib-dlg-list" role="radiogroup" aria-label="Client">
            {p.clients === null ? (
              <p className="sub">Loading…</p>
            ) : p.clients.length === 0 ? (
              <p className="hint">
                {p.query ? "No clients match." : "No active clients yet."}
              </p>
            ) : (
              p.clients.map((c) => (
                <label key={c.id} className="lib-pick">
                  <input
                    type="radio"
                    name="assign-client"
                    className="pick"
                    checked={p.clientId === c.id}
                    onChange={() => p.onPick(c.id)}
                  />
                  <Avatar initials={c.initials} seed={c.name} />
                  <span className="tx" style={{ flex: 1 }}>
                    <span className="n">{c.name}</span>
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
            {p.busy ? "Assigning…" : "Assign workout"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function AssignWorkoutContainer({
  workoutId,
  workoutName,
  onDone,
  onClose,
}: {
  workoutId: string;
  workoutName: string;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const api = useLibraryApi();
  const online = useOnline();
  const roster = useRoster();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const form = useForm<AssignWorkoutValues>({
    resolver: assignWorkoutResolver,
    defaultValues: { clientId: "" },
  });
  const clientId = form.watch("clientId");
  const q = query.trim().toLowerCase();
  const active = (roster.data?.data ?? []).filter((c) => c.status === "active");
  const clients = roster.data
    ? active.filter((c) => !q || c.name.toLowerCase().includes(q))
    : null;

  async function submit(v: AssignWorkoutValues) {
    setError(null);
    try {
      await api.assignWorkout(v.clientId, workoutId);
      const name = active.find((c) => c.id === v.clientId)?.name ?? "client";
      onDone(`Assigned to ${name}`);
    } catch (e) {
      setError(
        isCoachApiError(e) && e.offline
          ? "You’re offline. Assigning needs a connection."
          : assignWorkoutError(isCoachApiError(e) ? e.code : null),
      );
    }
  }

  return (
    <AssignWorkoutDialog
      workoutName={workoutName}
      query={query}
      clients={clients}
      clientId={clientId}
      fieldError={messageAt(form.formState.errors, "clientId") ?? null}
      error={error}
      busy={form.formState.isSubmitting}
      offline={!online}
      onQuery={setQuery}
      onPick={(id) =>
        form.setValue("clientId", id, {
          shouldValidate: form.formState.isSubmitted,
        })
      }
      onSubmit={() => void form.handleSubmit(submit)()}
      onClose={onClose}
    />
  );
}
