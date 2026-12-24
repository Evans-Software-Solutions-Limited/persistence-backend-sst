import type { Question } from "../coaching/forms/questions";
import { briefAuthor } from "./briefAuthor";
import { translationsFor, type Translations } from "./contentTranslations";
import { formTexts } from "./formTexts";

/**
 * Adds `translations` beside the coach-written text in what a client reads
 * (PER-246, L9 and L13). Each takes what the route was about to send and
 * returns it with every original untouched. With translation off, or nothing
 * to add, that is exactly what comes back.
 */

interface WorkoutText {
  id: string;
  createdBy: string | null;
  name: string;
  description: string | null;
  exercises: { notes: string | null }[];
}
export async function withWorkoutTranslations<W extends WorkoutText>(
  readerId: string,
  workouts: W[],
) {
  const t = await translationsFor(
    readerId,
    workouts.map((w) => ({
      entity: "workout",
      id: w.id,
      trainerId: w.createdBy,
      texts: [w.name, w.description, ...w.exercises.map((e) => e.notes)],
    })),
  );
  return workouts.map((w) => ({
    ...w,
    ...t.of(w.id, { name: w.name, description: w.description }),
    exercises: w.exercises.map((e) => ({
      ...e,
      ...t.of(w.id, { notes: e.notes }),
    })) as W["exercises"],
  }));
}

interface ProgrammeText {
  id: string;
  createdBy: string | null;
  name: string;
  description: string | null;
  workouts: { workoutId: string; createdBy: string | null; name: string }[];
}
export async function withProgrammeTranslations<P extends ProgrammeText>(
  readerId: string,
  programme: P,
) {
  const p = programme;
  const t = await translationsFor(readerId, [
    {
      entity: "workout_program",
      id: p.id,
      trainerId: p.createdBy,
      texts: [p.name, p.description],
    },
    ...p.workouts.map((w) => ({
      entity: "workout" as const,
      id: w.workoutId,
      trainerId: w.createdBy,
      texts: [w.name],
    })),
  ]);
  const { createdBy: _author, ...rest } = p;
  return {
    ...rest,
    ...t.of(p.id, { name: p.name, description: p.description }),
    workouts: p.workouts.map(({ createdBy: _by, ...w }) => ({
      ...w,
      ...t.of(w.workoutId, { name: w.name }),
    })),
  };
}

interface FormVersion {
  id: string;
  questions: Question[];
}
/**
 * `options` lines up with the question's own options, null where there is no
 * translation. An answer must still send the ORIGINAL option.
 */
function translatedVersion<V extends FormVersion>(t: Translations, v: V): V {
  return {
    ...v,
    questions: v.questions.map((q) => {
      const { translations } = t.of(v.id, { prompt: q.prompt, help: q.help });
      const options = (q.options ?? []).map((o) => t.one(v.id, o));
      return translations || options.some(Boolean)
        ? {
            ...q,
            translations: {
              ...translations,
              ...(options.some(Boolean) ? { options } : {}),
            },
          }
        : q;
    }),
  };
}

export async function withFormRequestTranslations<
  R extends {
    formId: string;
    title: string;
    description: string | null;
    coach: { id: string };
    version: FormVersion;
  },
>(readerId: string, requests: R[]) {
  const t = await translationsFor(
    readerId,
    requests.flatMap((r) => [
      {
        entity: "coach_form" as const,
        id: r.formId,
        trainerId: r.coach.id,
        texts: [r.title, r.description],
      },
      {
        entity: "coach_form_version" as const,
        id: r.version.id,
        trainerId: r.coach.id,
        texts: formTexts(r.version.questions),
      },
    ]),
  );
  return requests.map((r) => ({
    ...r,
    ...t.of(r.formId, { title: r.title, description: r.description }),
    version: translatedVersion(t, r.version),
  }));
}

/** The client's own answers, and the coach's reply to them, stay as written. */
export async function withFormHistoryTranslations<
  H extends {
    formId: string;
    title: string;
    coach: { id: string };
    response: { version: FormVersion } | null;
  },
>(readerId: string, items: H[]) {
  const t = await translationsFor(
    readerId,
    items.flatMap((h) => [
      {
        entity: "coach_form" as const,
        id: h.formId,
        trainerId: h.coach.id,
        texts: [h.title],
      },
      ...(h.response
        ? [
            {
              entity: "coach_form_version" as const,
              id: h.response.version.id,
              trainerId: h.coach.id,
              texts: formTexts(h.response.version.questions),
            },
          ]
        : []),
    ]),
  );
  return items.map((h) => ({
    ...h,
    ...t.of(h.formId, { title: h.title }),
    response: h.response && {
      ...h.response,
      version: translatedVersion(t, h.response.version),
    },
  }));
}

interface PlanText {
  id: string;
  name: string;
  notes: string | null;
  meals: { name: string }[];
}
interface SentPlan {
  plan: PlanText;
  trainerId: string;
  assignmentId: string;
  note: string | null;
}
const planTexts = (s: SentPlan) => [
  {
    entity: "nutrition_plan" as const,
    id: s.plan.id,
    trainerId: s.trainerId,
    texts: [s.plan.name, s.plan.notes, ...s.plan.meals.map((m) => m.name)],
  },
  {
    entity: "nutrition_plan_assignment" as const,
    id: s.assignmentId,
    trainerId: s.trainerId,
    texts: [s.note],
  },
];
function translatedPlan<P extends PlanText>(t: Translations, plan: P) {
  return {
    ...plan,
    ...t.of(plan.id, { name: plan.name, notes: plan.notes }),
    meals: plan.meals.map((m) => ({
      ...m,
      ...t.of(plan.id, { name: m.name }),
    })) as P["meals"],
  };
}

export async function withSentPlanTranslations<
  S extends {
    plan: PlanText;
    coach: { id: string };
    assignmentId: string;
    note: string | null;
  },
>(readerId: string, sent: S[]) {
  const t = await translationsFor(
    readerId,
    sent.flatMap((s) => planTexts({ ...s, trainerId: s.coach.id })),
  );
  return {
    fromCoaches: sent.map((s) => ({
      ...s,
      ...t.of(s.assignmentId, { note: s.note }),
      plan: translatedPlan(t, s.plan),
    })),
    // A changes-only read never asks about an unchanged plan again, so the app
    // reads in full once a day while this is said.
    ...(t.pending ? { translationsPending: true } : {}),
  };
}

export async function withPlanTranslations<
  P extends PlanText,
  A extends { id: string; trainerId: string; note: string | null },
>(readerId: string, plan: P, assignment: A) {
  const t = await translationsFor(
    readerId,
    planTexts({
      plan,
      trainerId: assignment.trainerId,
      assignmentId: assignment.id,
      note: assignment.note,
    }),
  );
  return {
    ...translatedPlan(t, plan),
    assignment: {
      ...assignment,
      ...t.of(assignment.id, { note: assignment.note }),
    },
  };
}

export async function withResourceTranslations<
  R extends { resourceId: string; title: string; coach: { id: string } },
>(readerId: string, resources: R[]) {
  const t = await translationsFor(
    readerId,
    resources.map((r) => ({
      entity: "coach_resource",
      id: r.resourceId,
      trainerId: r.coach.id,
      texts: [r.title],
    })),
  );
  return resources.map((r) => ({
    ...r,
    ...t.of(r.resourceId, { title: r.title }),
  }));
}

/** Only a coach's brief or welcome message: the rest we write ourselves. */
export async function withNotificationTranslations<
  N extends { id: string; type: string; message: string | null; data: unknown },
>(readerId: string, rows: N[]) {
  const t = await translationsFor(
    readerId,
    rows.flatMap((n) => {
      const trainerId = briefAuthor(n);
      return trainerId
        ? [
            {
              entity: "notification" as const,
              id: n.id,
              trainerId,
              texts: [n.message],
            },
          ]
        : [];
    }),
  );
  return rows.map((n) => ({ ...n, ...t.of(n.id, { message: n.message }) }));
}

/** The same briefs, as the coaching summary shows them. */
export async function withBriefTranslations<
  B extends { id: string; content: string },
  R extends { trainerId: string; assignment: { visibleBriefs: B[] } | null },
>(readerId: string, relationships: R[]) {
  const t = await translationsFor(
    readerId,
    relationships.flatMap((r) =>
      (r.assignment?.visibleBriefs ?? []).map((b) => ({
        entity: "notification" as const,
        id: b.id,
        trainerId: r.trainerId,
        texts: [b.content],
      })),
    ),
  );
  return relationships.map((r) =>
    r.assignment?.visibleBriefs?.length
      ? {
          ...r,
          assignment: {
            ...r.assignment,
            visibleBriefs: r.assignment.visibleBriefs.map((b) => ({
              ...b,
              ...t.of(b.id, { content: b.content }),
            })),
          },
        }
      : r,
  );
}
