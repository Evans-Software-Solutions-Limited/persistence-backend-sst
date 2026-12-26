import { useCallback, useEffect, useMemo, useState } from "react";
import type { Exercise } from "@/domain/models/exercise";
import { referenceName } from "@/shared/utils";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useDebouncedValue } from "@/ui/hooks/useDebouncedValue";
import { useLanguage } from "@/ui/hooks/useT";
import type { SwapChoice } from "@/ui/presenters/coach/ClientWorkoutSheets";

/**
 * PER-262 (C14d): what the swap sheet offers. Exercises that work the same
 * muscles come first, ranked by the server; two letters or more search the
 * whole library instead.
 */

const MATCHES = 30;
const SEARCH_MIN = 2;
const SEARCH_LIMIT = 50;

type Found = {
  /** What was asked, so an answer never shows under another question. */
  for: string;
  failed: boolean;
  rows: { id: string; name: string; exercise: Exercise | null }[];
};

/** "Biceps · Dumbbell", from the exercise's own labels. */
function detailOf(exercise: Exercise | null | undefined): string {
  const names = (
    kind: "muscleGroup" | "equipment",
    labels: readonly string[] | undefined,
  ) =>
    (labels ?? [])
      .filter((l) => l.length > 0)
      .map((l) => referenceName(kind, l))
      .join(", ");
  return [
    names("muscleGroup", exercise?.primaryMuscleGroupLabels),
    names("equipment", exercise?.equipmentLabels),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function useSwapChoices(p: {
  /** The exercise being replaced; null while the sheet is closed. */
  exerciseId: string | null;
  /** Already in the workout, so not offered. */
  excludeIds: readonly string[];
  /** The client has done these, so the sheet says so. */
  doneIds: readonly string[];
  /** "Sam did this before". */
  doneLabel: string;
}) {
  const { api, storage } = useAdapters();
  const language = useLanguage();
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  const typed = query.trim();
  const term = useDebouncedValue(typed, 250);
  const search = typed.length >= SEARCH_MIN ? term : "";
  const searching = typed.length >= SEARCH_MIN;
  const asking = `${p.exerciseId}|${search}`;

  // Each opening starts on the close matches.
  const [openFor, setOpenFor] = useState(p.exerciseId);
  if (openFor !== p.exerciseId) {
    setOpenFor(p.exerciseId);
    if (p.exerciseId) setQuery("");
  }

  const { exerciseId } = p;
  useEffect(() => {
    if (!exerciseId) return;
    let alive = true;
    const land = (rows: Found["rows"] | null) => {
      if (alive)
        setFound({ for: asking, failed: rows === null, rows: rows ?? [] });
    };
    if (search) {
      void api.searchExercises(search, {}, 0, SEARCH_LIMIT).then((r) =>
        land(
          r.ok
            ? r.value.data.map((e) => ({
                id: e.id,
                name: e.name,
                exercise: e,
              }))
            : null,
        ),
      );
    } else {
      void api
        .getExerciseSubstitutes({ forExerciseId: exerciseId, limit: MATCHES })
        .then((r) =>
          land(
            r.ok
              ? [...r.value.best, ...r.value.others].map((c) => ({
                  id: c.id,
                  name: c.name,
                  exercise: null,
                }))
              : null,
          ),
        );
    }
    return () => {
      alive = false;
    };
  }, [api, exerciseId, search, asking, attempt]);

  // The close matches come without labels; the phone's library has them.
  const library = useMemo(
    () =>
      new Map(
        exerciseId ? storage.getCachedExercises().map((e) => [e.id, e]) : [],
      ),
    [storage, exerciseId],
  );
  const current = found?.for === asking ? found : null;
  const excluded = p.excludeIds.join(",");
  const { doneIds, doneLabel } = p;
  const choices = useMemo<SwapChoice[]>(() => {
    void language; // The labels are in the language on screen.
    const done = new Set(doneIds);
    const skip = new Set(excluded.split(","));
    return (current?.rows ?? [])
      .filter((r) => !skip.has(r.id))
      .map((r) => ({
        id: r.id,
        name: r.name,
        detail: [
          detailOf(r.exercise ?? library.get(r.id)),
          done.has(r.id) ? doneLabel : "",
        ]
          .filter(Boolean)
          .join(" · "),
      }));
  }, [current, excluded, library, language, doneIds, doneLabel]);

  const retry = useCallback(() => {
    setFound(null);
    setAttempt((n) => n + 1);
  }, []);

  return {
    query,
    setQuery,
    choices,
    matches: !searching,
    status: (current === null
      ? "loading"
      : current.failed
        ? "failed"
        : "ready") as "loading" | "failed" | "ready",
    retry,
  };
}
