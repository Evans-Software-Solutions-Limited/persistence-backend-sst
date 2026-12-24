import { and, eq, inArray } from "drizzle-orm";
import { coachEvents, workoutSessions } from "@persistence/db";
import { getDb } from "@persistence/db/client";
import type { Question } from "../coaching/forms/questions";
import { noteStillStands } from "./contentOriginals";
import {
  clientTextTranslationsFor,
  type ShownTranslation,
} from "./contentTranslations";
import { typedAnswers } from "./formTexts";

/**
 * Adds `translations` beside what a client wrote, for the coach reading it
 * (PER-246). The other way round from `coachTextReads.ts`, with the same rule:
 * every original is untouched, and with translation off, or nothing to add,
 * exactly what came in goes out.
 */

/** Typed answers only, by question id (`typedAnswers`). */
export async function withAnswerTranslations<
  R extends {
    id: string;
    answers: Record<string, unknown>;
    version: { questions: Question[] };
  },
>(
  coachId: string,
  clientId: string,
  responses: R[],
): Promise<
  (R & { translations?: { answers: Record<string, ShownTranslation> } })[]
> {
  const typed = (r: R) => typedAnswers(r.version.questions, r.answers);
  const t = await clientTextTranslationsFor(coachId, async () =>
    responses.map((r) => ({
      entity: "coach_form_response" as const,
      id: r.id,
      clientId,
      texts: Object.values(typed(r)),
    })),
  );
  return responses.map((r) => {
    const { translations } = t.of(r.id, typed(r));
    return translations
      ? {
          ...r,
          translations: {
            answers: translations as Record<string, ShownTranslation>,
          },
        }
      : r;
  });
}

const noteOf = (e: { kind: string; payload: Record<string, unknown> }) =>
  e.kind === "workout_completed" && typeof e.payload.note === "string"
    ? e.payload.note
    : null;

/** The note a client left on a finished workout. */
export async function withEventTranslations<
  E extends {
    id: string;
    kind: string;
    client: { id: string } | null;
    payload: Record<string, unknown>;
  },
>(
  coachId: string,
  events: E[],
): Promise<(E & { translations?: { note?: ShownTranslation } })[]> {
  const t = await clientTextTranslationsFor(coachId, async () => {
    const ids = events.filter(noteOf).map((e) => e.id);
    if (ids.length === 0) return [];
    const standing = await getDb()
      .select({ id: coachEvents.id })
      .from(coachEvents)
      .innerJoin(workoutSessions, eq(workoutSessions.id, coachEvents.entityId))
      .where(
        and(
          eq(coachEvents.trainerId, coachId),
          inArray(coachEvents.id, ids),
          noteStillStands,
        ),
      );
    const stands = new Set(standing.map((s) => s.id));
    return events.flatMap((e) =>
      e.client && stands.has(e.id)
        ? [
            {
              entity: "coach_event" as const,
              id: e.id,
              clientId: e.client.id,
              texts: [noteOf(e)!],
            },
          ]
        : [],
    );
  });
  return events.map((e) => ({ ...e, ...t.of(e.id, { note: noteOf(e) }) }));
}
