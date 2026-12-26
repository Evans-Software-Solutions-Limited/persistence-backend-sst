import type { ReactElement } from "react";

import type { CoachTextTranslation } from "@/domain/models/coachText";
import type { FormHistoryItem } from "@/domain/models/athleteForms";
import type { FormResponse, Question } from "@/domain/models/coachForms";
import type { AthleteProgramDetail } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import { pastResponseView } from "@/domain/services/athleteFormHistory.service";
import { compareRows } from "@/domain/services/coachForms.service";
import { describeEvent } from "@/domain/services/coachNotifications.service";
import { FormResponsePresenter } from "@/ui/presenters/coachForms/FormResponsePresenter";
import { CoachNotificationsPresenter } from "@/ui/presenters/coachNotifications/CoachNotificationsPresenter";
import { AthleteProgramPresenter } from "@/ui/presenters/AthleteProgramPresenter";
import { FormFillPresenter } from "@/ui/presenters/athleteForms/FormFillPresenter";
import { PastFormResponsePresenter } from "@/ui/presenters/athleteForms/PastFormResponsePresenter";
import { CoachPlanSheetPresenter } from "@/ui/presenters/fuel/PlanSheetsPresenter";
import { PlanNotes } from "@/ui/presenters/plan/PlanNotes";
import { WorkoutDetailPresenter } from "@/ui/presenters/WorkoutDetailPresenter";

/**
 * Every client screen that shows a coach's translated text, and every coach
 * screen that shows a client's (PER-246), with the same coaching in it. `on: false` is what the server sends while
 * translation is off: no `translations` anywhere.
 */
const noop = () => {};

export const tr = (
  id: string,
  text: string,
  sourceLanguage: string | null = "de",
): CoachTextTranslation => ({ id, text, sourceLanguage });

export const QUESTION: Question = {
  id: "mood",
  type: "single_choice",
  prompt: "Wie war dein Schlaf?",
  help: "Denk an die ganze Woche.",
  required: true,
  options: ["Gut", "Schlecht"],
};
export const translatedQuestion: Question = {
  ...QUESTION,
  translations: {
    prompt: tr("q-prompt", "How did you sleep?"),
    help: tr("q-help", "Think of the whole week."),
    options: [tr("q-good", "Well"), null],
  },
};

const historyItem = (question: Question): FormHistoryItem => ({
  requestId: "done-1",
  formId: "f1",
  title: "Wochen-Check-in",
  coach: { id: "jordan", name: "Jordan Reid" },
  trigger: "weekly",
  periodKey: "p",
  sentAt: "2026-11-22T09:00:00Z",
  dueAt: null,
  status: "completed",
  replaced: false,
  response: {
    id: "resp-1",
    submittedAt: "2026-11-22T10:14:00Z",
    late: false,
    answers: { mood: "Gut" },
    reviewedAt: null,
    replyText: "Weiter so.",
    version: { id: "v", version: 1, questions: [question] },
  },
});

const checkIn = (
  id: string,
  [sleep, pain]: [string, string],
  answers: Record<string, CoachTextTranslation>,
): FormResponse => ({
  id,
  requestId: `req-${id}`,
  formId: "f1",
  title: "Weekly check-in",
  trigger: "weekly",
  periodKey: id,
  sentAt: "2026-11-29T09:00:00Z",
  submittedAt: "2026-11-29T10:00:00Z",
  late: false,
  answers: { sleep, pain: { value: true, details: pain }, mood: "Gut", kg: 61 },
  reviewedAt: null,
  replyText: null,
  version: {
    id: "v",
    version: 1,
    questions: [
      { id: "sleep", type: "short_text", prompt: "Sleep?", required: true },
      {
        id: "pain",
        type: "yes_no",
        prompt: "Any pain?",
        required: true,
        detailsIfYes: true,
      },
      QUESTION,
      { id: "kg", type: "number", prompt: "Weight", required: true },
    ],
  },
  translations: { answers },
});

export type CoachTextScreen = {
  name: string;
  /** The part that holds the coach's text. */
  part: string;
  original: string;
  /** With the phone in German, when our own words around it change. */
  originalInGerman?: string;
  translated: string;
  /** The translations its first line stands for. */
  ids: string[];
  ui(on: boolean): ReactElement;
};

export const SCREENS: CoachTextScreen[] = [
  {
    name: "Plan note",
    part: "train-visible-briefs",
    original: "Gute Arbeit am Montag.",
    translated: "Nice work Monday.",
    ids: ["brief"],
    ui: (on) => (
      <PlanNotes
        coachMention="Jordan"
        coachName="Jordan Reid"
        notes={[
          {
            id: "b1",
            title: null,
            content: "Gute Arbeit am Montag.",
            createdAt: "2026-11-23T12:00:00Z",
            ...(on
              ? { translations: { content: tr("brief", "Nice work Monday.") } }
              : {}),
          },
        ]}
      />
    ),
  },
  {
    name: "Workout",
    part: "workout-detail-hero",
    original: "Schwere Brusteinheit",
    translated: "Heavy chest session",
    ids: ["workout"],
    ui: (on) => {
      const workout: Workout = {
        id: "w-1",
        name: "Brusttag",
        description: "Schwere Brusteinheit",
        createdBy: "jordan",
        visibility: "private",
        estimatedDurationMinutes: 45,
        showInOwnerLibrary: true,
        exercises: [],
        createdAt: "2026-04-28T00:00:00Z",
        updatedAt: "2026-04-28T00:00:00Z",
        ...(on
          ? {
              translations: {
                name: tr("workout-name", "Chest day"),
                description: tr("workout", "Heavy chest session"),
              },
            }
          : {}),
      };
      return (
        <WorkoutDetailPresenter
          workout={workout}
          history={null}
          isHistoryLoading={false}
          muscles={[]}
          equipmentLabel={null}
          isOwner={false}
          isLoading={false}
          error={null}
          onClose={noop}
          onEdit={noop}
          onStartWorkout={noop}
          onExercisePress={noop}
        />
      );
    },
  },
  {
    name: "Programme",
    part: "athlete-program-scroll",
    original: "Acht Wochen, vier Tage.",
    translated: "Eight weeks, four days.",
    ids: ["programme"],
    ui: (on) => {
      const program: AthleteProgramDetail = {
        id: "p-1",
        name: "Aufbau",
        description: "Acht Wochen, vier Tage.",
        durationWeeks: 8,
        daysPerWeek: 4,
        workoutCount: 1,
        status: "started",
        startDate: "2026-07-01",
        endDate: null,
        week: 2,
        workouts: [
          {
            id: "pw-1",
            workoutId: "w-1",
            position: 0,
            name: "Brusttag",
            estimatedDurationMinutes: 45,
          },
        ],
        ...(on
          ? {
              translations: {
                description: tr("programme", "Eight weeks, four days."),
              },
            }
          : {}),
      };
      return (
        <AthleteProgramPresenter
          program={program}
          isLoading={false}
          isRefreshing={false}
          error={null}
          onRefresh={noop}
          onBack={noop}
          onOpenWorkout={noop}
        />
      );
    },
  },
  {
    name: "Meal plan note",
    part: "coach-plan-sheet-note",
    original: "“Iss vor dem Training.”",
    originalInGerman: "„Iss vor dem Training.“",
    translated: "“Eat before training.”",
    ids: ["plan-note"],
    ui: (on) => (
      <CoachPlanSheetPresenter
        visible
        coachName="Jordan Reid"
        coachInitials="JR"
        planName="Trainingstag"
        note="Iss vor dem Training."
        {...(on
          ? { noteTranslation: tr("plan-note", "Eat before training.") }
          : {})}
        comparison={{
          state: "no_target",
          targetKcal: null,
          plannedKcal: 2000,
          toPlanKcal: null,
        }}
        planned={{ proteinG: 150, carbsG: 200, fatG: 60 }}
        macros={[]}
        meals={[]}
        onClose={noop}
        onView={noop}
      />
    ),
  },
  {
    name: "Form question",
    part: "form-fill",
    original: "Wie war dein Schlaf?",
    translated: "How did you sleep?",
    ids: ["q-prompt", "q-help", "q-good"],
    ui: (on) => (
      <FormFillPresenter
        state="form"
        formTitle="Wochen-Check-in"
        coachName="Jordan Reid"
        questions={[
          {
            question: on ? translatedQuestion : QUESTION,
            value: "Gut",
            error: null,
            prefillNote: null,
          },
        ]}
        answered={1}
        saved={false}
        busy={false}
        banner={null}
        filled={[
          {
            index: 0,
            prompt: "Wie war dein Schlaf?",
            detail: "7 h · from Body",
          },
        ]}
        scrollTo={null}
        onChange={noop}
        onAddPhoto={noop}
        onSend={noop}
        onClose={noop}
      />
    ),
  },
  {
    name: "Past form answer",
    part: "past-response",
    original: "Wie war dein Schlaf?",
    translated: "How did you sleep?",
    ids: ["q-prompt", "q-good"],
    ui: (on) => (
      <PastFormResponsePresenter
        state="ready"
        view={pastResponseView(
          historyItem(on ? translatedQuestion : QUESTION),
          new Date("2026-11-29T12:00:00Z"),
        )}
        photos={{}}
        online
        onClose={noop}
      />
    ),
  },
  {
    name: "Check-in answer, read by the coach",
    part: "form-response",
    original: "“Schlecht geschlafen”",
    translated: "“Slept badly”",
    ids: ["a-sleep", "a-sleep-before"],
    ui: (on) => {
      const latest = checkIn("r2", ["Schlecht geschlafen", "Linkes Knie"], {
        sleep: tr("a-sleep", "Slept badly"),
      });
      const before = checkIn("r1", ["Gut geschlafen", "Rücken"], {
        sleep: tr("a-sleep-before", "Slept well"),
      });
      const strip = (r: FormResponse) => {
        const { translations: _, ...rest } = r;
        return rest;
      };
      return (
        <FormResponsePresenter
          found
          clientName="Sam Patel"
          changeLabel="Change Sam’s training"
          replyLabel="Reply to Sam"
          versionLabel="Sam’s version"
          workouts={[]}
          onOpenWorkout={noop}
          title="Weekly check-in"
          dateLabel="29 Nov"
          late={false}
          reviewedLabel={null}
          rows={
            on
              ? compareRows(latest, before)
              : compareRows(strip(latest), strip(before))
          }
          compareOptions={[{ id: "r1", label: "22 Nov" }]}
          compareId="r1"
          onCompare={noop}
          compareLabel="22 Nov"
          reply=""
          onReply={noop}
          existingReply={null}
          canMarkReviewed
          onMarkReviewed={noop}
          onSendReply={noop}
          offline={false}
          onBack={noop}
        />
      );
    },
  },
  {
    name: "Workout note, read by the coach",
    part: "coach-note-row-e1",
    original: "Today 10:00 · rated 4/5 · “Rücken gezwickt”",
    originalInGerman: "Heute 10:00 · bewertet mit 4/5 · „Rücken gezwickt“",
    translated: "Today 10:00 · rated 4/5 · “Tweaked my back”",
    ids: ["note"],
    ui: (on) => {
      const { title, detail, detailTranslation, tone, pill } = describeEvent(
        {
          id: "e1",
          kind: "workout_completed",
          client: { id: "c1", name: "Lena Ortiz", avatarUrl: null },
          relationshipId: "r1",
          entityType: "workout_session",
          entityId: "s1",
          payload: {
            workoutName: "Upper B",
            rating: 4,
            note: "Rücken gezwickt",
          },
          occurredAt: new Date(2026, 10, 25, 10).toISOString(),
          readAt: null,
          actionedAt: null,
          actionable: false,
          ...(on
            ? { translations: { note: tr("note", "Tweaked my back") } }
            : {}),
        },
        new Date(2026, 10, 25, 12),
      );
      return (
        <CoachNotificationsPresenter
          onRemove={noop}
          onClearAll={noop}
          types={[]}
          type="all"
          clientLabel="All clients"
          groups={[
            {
              key: "c1",
              name: "Lena Ortiz",
              initials: "LO",
              summary: "1 new",
              unread: 1,
              canOpen: true,
              rows: [
                {
                  id: "e1",
                  title,
                  detail,
                  detailTranslation,
                  clientName: "Lena Ortiz",
                  tone,
                  pill,
                  unread: true,
                  actionLabel: null,
                },
              ],
            },
          ]}
          quiet={[]}
          showQuiet={false}
          unreadTotal={1}
          notice={null}
          isLoading={false}
          loadError={null}
          isRefreshing={false}
          onBack={noop}
          onOpenFilter={noop}
          onType={noop}
          onOpenGroup={noop}
          onMarkGroup={noop}
          onMarkAll={noop}
          onAction={noop}
          onShowQuiet={noop}
          onRefresh={noop}
        />
      );
    },
  },
];
