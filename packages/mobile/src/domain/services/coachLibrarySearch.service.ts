import { t } from "@persistence/i18n";
import type { CoachForm } from "@/domain/models/coachForms";
import type { CoachResource } from "@/domain/models/coachResources";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import { questionsLine } from "@/domain/services/coachForms.service";
import { matchesQuery } from "@/domain/services/coachResources.service";

/**
 * PER-198 — the coach iPhone Library's library-wide search (canvas C5c,
 * "Search programmes, workouts, forms…"). It searches what is already on
 * the phone: the cached programmes, workouts, forms and resources. Nothing
 * here reads the network.
 */

export type LibrarySearchSources = {
  programmes: readonly ProgramSummary[] | null;
  workouts: readonly Workout[] | null;
  forms: readonly CoachForm[] | null;
  resources: readonly CoachResource[] | null;
};

export type LibrarySearchResults = {
  programmes: ProgramSummary[];
  workouts: Workout[];
  forms: CoachForm[];
  resources: CoachResource[];
  total: number;
};

/** Trimmed and lower-cased; "" means there is nothing to search for. */
export function normaliseLibraryQuery(query: string): string {
  return query.trim().toLowerCase();
}

function has(text: string | null | undefined, q: string): boolean {
  return text ? text.toLowerCase().includes(q) : false;
}

/**
 * Every item whose name contains the query, case-insensitively. Programmes
 * also match on their description, and resources on a link's site (the
 * Resources tab's own search). Archived forms and resources are left out.
 * A blank query finds nothing.
 */
export function searchLibrary(
  sources: LibrarySearchSources,
  query: string,
): LibrarySearchResults {
  const q = normaliseLibraryQuery(query);
  if (!q) {
    return { programmes: [], workouts: [], forms: [], resources: [], total: 0 };
  }
  const programmes = (sources.programmes ?? []).filter(
    (p) => has(p.name, q) || has(p.description, q),
  );
  const workouts = (sources.workouts ?? []).filter((w) => has(w.name, q));
  const forms = (sources.forms ?? []).filter(
    (f) => f.archivedAt === null && has(f.title, q),
  );
  const resources = (sources.resources ?? []).filter(
    (r) => r.archivedAt === null && matchesQuery(r, q),
  );
  return {
    programmes,
    workouts,
    forms,
    resources,
    total:
      programmes.length + workouts.length + forms.length + resources.length,
  };
}

/** C5c's programme line: "12 wk · 4 d · 5 using it", or "… · Draft". */
export function programmeLine(p: ProgramSummary): string {
  const length =
    p.durationWeeks === null
      ? t("coachTools:library.ongoing")
      : t("coachTools:library.weeks", { count: p.durationWeeks });
  const days = t("coachTools:library.days", { count: p.daysPerWeek });
  const using =
    p.activeClientCount > 0
      ? t("coachTools:library.using", { number: p.activeClientCount })
      : t("coachTools:library.draft");
  return `${length} · ${days} · ${using}`;
}

/** "14 questions". */
export function formLine(f: Pick<CoachForm, "version">): string {
  return questionsLine(f);
}
