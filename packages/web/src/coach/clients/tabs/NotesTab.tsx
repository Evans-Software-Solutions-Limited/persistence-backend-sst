import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { isCoachApiError } from "../../api/coachApi";
import { Notice } from "../../ui/parts";
import { SectionLine, type SectionState } from "../sections/parts";
import { stateLine } from "../sections/stateLine";
import {
  NOTE_SERVER_FIELDS,
  noteResolver,
  type NoteFormValues,
  type NoteMode,
} from "./forms";
import {
  NOTE_FILTERS,
  NOTE_PILL,
  noteCounts,
  noteDay,
  type NoteFilter,
} from "./lib";
import type { NotesTimeline } from "./types";
import "./tabs.css";

/**
 * PER-218: the client's Notes tab on the web (C3.8a). Left, one timeline of
 * this coach's private notes, the briefs they sent and their session notes,
 * filtered by All / Private / Briefs / Sessions. Right, New note: a private
 * note (only this coach sees it) or a brief to the client (sent as a
 * notification). Pure: the container reads and saves.
 */
export function NotesTabView({
  clientFirst,
  state,
  onSave,
}: {
  clientFirst: string;
  state: SectionState<NotesTimeline>;
  /** Throws when the API refuses; resolves when saved. */
  onSave: (values: NoteFormValues) => Promise<void>;
}) {
  const [filter, setFilter] = useState<NoteFilter>("all");
  const entries = state.kind === "ready" ? state.data.entries : [];
  const counts = noteCounts(entries);
  const shown =
    filter === "all" ? entries : entries.filter((e) => e.kind === filter);
  return (
    <div className="ctab-grid notes-grid">
      <section aria-label="Notes timeline">
        {stateLine(state, { what: "notes", clientFirst }) ?? (
          <>
            <div className="chips" role="group" aria-label="Show">
              {NOTE_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`chip${filter === f.key ? " on" : ""}`}
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label} <b className="mono chip-n">{counts[f.key]}</b>
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <SectionLine>
                {filter === "all"
                  ? `No notes on ${clientFirst} yet.`
                  : "Nothing here yet."}
              </SectionLine>
            ) : (
              <ol className="notes-list">
                {shown.map((e) => (
                  <li key={`${e.kind}-${e.id}`} className="note-item">
                    <span className="note-meta">
                      <span className="pl" data-kind={e.kind}>
                        {NOTE_PILL[e.kind]}
                      </span>
                      <span className="mono note-day">{noteDay(e.at)}</span>
                    </span>
                    <span className="note-text">{e.text}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>
      <section className="notes-new" aria-labelledby="notes-new-head">
        <div className="ctab-head">
          <h2 id="notes-new-head" className="eb">
            New note
          </h2>
        </div>
        <NoteComposer clientFirst={clientFirst} onSave={onSave} />
      </section>
    </div>
  );
}

function NoteComposer({
  clientFirst,
  onSave,
}: {
  clientFirst: string;
  onSave: (values: NoteFormValues) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const form = useForm<NoteFormValues>({
    resolver: noteResolver,
    defaultValues: { mode: "private", text: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const mode = useWatch({ control: form.control, name: "mode" });

  const pick = (m: NoteMode) => {
    form.setValue("mode", m);
    form.clearErrors();
    setError(null);
    setSaved(null);
  };

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    setSaved(null);
    try {
      await onSave(values);
      form.reset({ mode: values.mode, text: "" });
      setSaved(
        values.mode === "brief"
          ? `Brief sent to ${clientFirst}.`
          : "Note saved.",
      );
    } catch (e) {
      if (applyServerErrors(e, form.setError, NOTE_SERVER_FIELDS)) return;
      setError(
        isCoachApiError(e) && e.offline
          ? "You're offline. Try again when you're back online."
          : isCoachApiError(e)
            ? e.message
            : values.mode === "brief"
              ? "We couldn't send that brief. Try again."
              : "We couldn't save that note. Try again.",
      );
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      <div className="note-modes" role="tablist" aria-label="Note type">
        {(
          [
            ["private", "Private note"],
            ["brief", `Brief to ${clientFirst}`],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => pick(m)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <label className="sr-only" htmlFor="note-text">
        {mode === "brief" ? `Brief to ${clientFirst}` : "Private note"}
      </label>
      <textarea
        id="note-text"
        className="note-box"
        placeholder={
          mode === "brief"
            ? `${clientFirst} gets this as a notification…`
            : "Only you see private notes…"
        }
        aria-invalid={!!errors.text}
        aria-describedby={errors.text ? "note-text-err" : undefined}
        {...form.register("text")}
      />
      {errors.text?.message && (
        <span className="err" id="note-text-err">
          {errors.text.message}
        </span>
      )}
      {saved && (
        <span className="hint" role="status">
          {saved}
        </span>
      )}
      <button
        type="submit"
        className="btn v sm note-save"
        disabled={isSubmitting}
      >
        {isSubmitting
          ? mode === "brief"
            ? "Sending…"
            : "Saving…"
          : mode === "brief"
            ? "Send brief"
            : "Save note"}
      </button>
    </form>
  );
}
