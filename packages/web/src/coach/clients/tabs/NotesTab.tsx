import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../../api/coachApi";
import { Notice } from "../../ui/parts";
import { SectionLine, type SectionState } from "../sections/parts";
import { stateLine } from "../sections/stateLine";
import {
  noteResolver,
  noteServerFields,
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
  const t = useT();
  const [filter, setFilter] = useState<NoteFilter>("all");
  const entries = state.kind === "ready" ? state.data.entries : [];
  const counts = noteCounts(entries);
  const shown =
    filter === "all" ? entries : entries.filter((e) => e.kind === filter);
  return (
    <div className="ctab-grid notes-grid">
      <section aria-label={t("webCoach:notes.timeline")}>
        {stateLine(state, { what: "notes", clientFirst }) ?? (
          <>
            <div
              className="chips"
              role="group"
              aria-label={t("webCoach:notes.show")}
            >
              {NOTE_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`chip${filter === f.key ? " on" : ""}`}
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                >
                  {t(f.labelKey)} <b className="mono chip-n">{counts[f.key]}</b>
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <SectionLine>
                {filter === "all"
                  ? t("webCoach:overview.noNotes", { name: clientFirst })
                  : t("webCoach:notes.nothing")}
              </SectionLine>
            ) : (
              <ol className="notes-list">
                {shown.map((e) => (
                  <li key={`${e.kind}-${e.id}`} className="note-item">
                    <span className="note-meta">
                      <span className="pl" data-kind={e.kind}>
                        {t(NOTE_PILL[e.kind])}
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
            {t("webCoach:notes.new")}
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
  const t = useT();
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
          ? t("webCoach:notes.briefSent", { name: clientFirst })
          : t("webCoach:notes.saved"),
      );
    } catch (e) {
      if (applyServerErrors(e, form.setError, noteServerFields())) return;
      setError(
        isCoachApiError(e) && e.offline
          ? t("webCoach:say.offlineRetry")
          : isCoachApiError(e)
            ? e.message
            : values.mode === "brief"
              ? t("webCoach:notes.sendFailed")
              : t("webCoach:notes.saveFailed"),
      );
    }
  });

  return (
    <form noValidate onSubmit={(e) => void submit(e)}>
      <div
        className="note-modes"
        role="tablist"
        aria-label={t("webCoach:notes.type")}
      >
        {(
          [
            ["private", t("webCoach:notes.privateNote")],
            ["brief", t("webCoach:notes.briefTo", { name: clientFirst })],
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
        {mode === "brief"
          ? t("webCoach:notes.briefTo", { name: clientFirst })
          : t("webCoach:notes.privateNote")}
      </label>
      <textarea
        id="note-text"
        className="note-box"
        placeholder={
          mode === "brief"
            ? t("webCoach:notes.briefPlaceholder", { name: clientFirst })
            : t("webCoach:notes.privatePlaceholder")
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
            ? t("webCoach:say.sending")
            : t("webCoach:say.saving")
          : mode === "brief"
            ? t("webCoach:notes.sendBrief")
            : t("webCoach:notes.saveNote")}
      </button>
    </form>
  );
}
