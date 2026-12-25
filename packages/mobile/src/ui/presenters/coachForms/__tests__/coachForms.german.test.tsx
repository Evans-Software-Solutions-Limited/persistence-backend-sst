import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { type ReactElement, useState } from "react";
import type { Question, RuleFields } from "@/domain/models/coachForms";
import {
  CheckInsTabPresenter,
  type CheckInsTabPresenterProps,
} from "../CheckInsTabPresenter";
import {
  ClientSetupSheetPresenter,
  FormPickerSheetPresenter,
} from "../ClientSetupSheetPresenter";
import { CLIENT_TAB_LABELS, ClientTabStrip } from "../ClientTabStrip";
import {
  CoachLibraryPresenter,
  LIBRARY_SEGMENT_LABELS,
  LIBRARY_SEGMENTS,
} from "../CoachLibraryPresenter";
import { FormEditorPresenter } from "../FormEditorPresenter";
import { FormPagePresenter } from "../FormPagePresenter";
import {
  FormResponsePresenter,
  type FormResponsePresenterProps,
} from "../FormResponsePresenter";
import { FormsLibraryPresenter } from "../FormsLibraryPresenter";
import {
  LibrarySearchPresenter,
  type LibrarySearchPresenterProps,
} from "../LibrarySearchPresenter";
import { RuleFieldsPresenter } from "../RuleFieldsPresenter";
import { SendFormSheetPresenter } from "../SendFormSheetPresenter";
import { WorkoutsLibraryPresenter } from "../WorkoutsLibraryPresenter";
import {
  DayChips,
  EditedElsewhere,
  EyebrowHead,
  InDevelopment,
  SectionHead,
} from "../kit";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { leftInEnglish, textsOn } from "./leftInEnglish";

const noop = () => {};
const WEEKLY: RuleFields = {
  weekday: 7,
  timeLocal: "09:00",
  dueAfterHours: 27,
  reminders: [{ afterHours: 9 }],
};
const NO_RULE: RuleFields = {
  weekday: null,
  timeLocal: null,
  dueAfterHours: 27,
  reminders: [{ afterHours: 48 }],
};

/** Mounts in English, switches to German, and checks nothing stays English. */
function german(ui: ReactElement) {
  const view = renderWithTheme(ui);
  expect(leftInEnglish(view.toJSON() as never)).not.toEqual([]);
  act(() => setCurrentLanguage("de"));
  const check = () => expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
  check();
  return { ...view, check, texts: () => textsOn(view.toJSON() as never) };
}

describe("coach forms screens in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes the shared pieces while they are on screen", () => {
    const view = german(
      <>
        <SectionHead title="A" onAdd={noop} />
        <EyebrowHead title="B" onAdd={noop} />
        <InDevelopment title="C" ticket="PER-1" />
        <InDevelopment title="D" />
        <EditedElsewhere onDismiss={noop} />
        <DayChips value={2} onChange={noop} />
      </>,
    );
    expect(view.getAllByText("+ Hinzufügen")).toHaveLength(2);
    expect(view.getByLabelText("Zu „A“ hinzufügen")).toBeTruthy();
    expect(
      view.getByText("In Entwicklung (PER-1). Noch nicht in dieser Version."),
    ).toBeTruthy();
    expect(view.getByText("Auf einem anderen Gerät bearbeitet")).toBeTruthy();
    expect(view.getByText("Di")).toBeTruthy();
  });

  it("shows a weekly rule, and keeps the stepper ids the same", () => {
    const view = german(
      <RuleFieldsPresenter
        trigger="weekly"
        rule={WEEKLY}
        onChange={noop}
        testID="rule"
      />,
    );
    expect(view.getByText("Uhrzeit")).toBeTruthy();
    expect(view.getByLabelText("Fällig: Mo 12:00")).toBeTruthy();
    expect(view.getByText("falls noch offen")).toBeTruthy();
    expect(
      view.getByLabelText("Erinnerung Sonntag 18:00 entfernen"),
    ).toBeTruthy();
    fireEvent.press(view.getByLabelText("Fällig: Mo 12:00"));
    view.check();
    const ids = view.UNSAFE_root.findAll(
      (n) => typeof n.props.testID === "string",
    ).map((n) => n.props.testID as string);
    expect(ids.some((id) => id.endsWith("minus"))).toBe(true);
    expect(ids.some((id) => id.endsWith("plus"))).toBe(true);
  });

  it("counts hours and days when a rule has no send time", () => {
    const view = german(
      <RuleFieldsPresenter
        trigger="on_join"
        rule={NO_RULE}
        onChange={noop}
        testID="rule"
      />,
    );
    fireEvent.press(view.getByLabelText("Fällig: 27 Stunden nach dem Senden"));
    view.check();
    expect(view.getByText("27 Stunden")).toBeTruthy();
    fireEvent.press(view.getByLabelText("Erinnerung 2 Tage nach dem Senden"));
    view.check();
    expect(view.getByText("2 Tage")).toBeTruthy();
  });

  it("sends to one client or several", () => {
    const sheet = (sendCount: number, over = {}) => (
      <SendFormSheetPresenter
        visible
        onClose={noop}
        formTitle="Check-in"
        editing={false}
        audience="selected"
        onAudience={noop}
        clients={[{ id: "a", name: "Sam Lee", initials: "SL" }]}
        selectedIds={["a"]}
        onToggleClient={noop}
        trigger="weekly"
        onTrigger={noop}
        rule={WEEKLY}
        onRule={noop}
        sendCount={sendCount}
        canSend
        onSend={noop}
        offline
        conflict
        onDismissConflict={noop}
        {...over}
      />
    );
    const view = german(sheet(1));
    expect(view.getByText("An 1 Kunden senden")).toBeTruthy();
    expect(view.getByText("Check-in senden")).toBeTruthy();
    fireEvent.press(view.getByLabelText("Kunden wählen: 1 gewählt"));
    fireEvent.press(view.getByLabelText("Wann: Wöchentlich"));
    view.check();
    expect(view.getByText("Täglich")).toBeTruthy();
    view.rerender(sheet(4, { selectedIds: [], clients: [] }));
    view.check();
    expect(view.getByText("An 4 Kunden senden")).toBeTruthy();
    view.rerender(
      sheet(4, { trigger: "on_join", audience: "all_clients", editing: true }),
    );
    view.check();
    expect(view.getByText("Speichern")).toBeTruthy();
    expect(
      view.getByText("Formulare zu Beginn gehen an alle neuen Kunden."),
    ).toBeTruthy();
  });

  it("edits a form, and keeps a typed decimal limit intact", () => {
    const start: Question[] = [
      {
        id: "n",
        type: "number",
        prompt: "Gewicht",
        required: true,
        min: 1.125,
        max: 9,
      },
      {
        id: "c",
        type: "single_choice",
        prompt: "",
        required: false,
        options: ["a", "b", "c"],
      },
      {
        id: "y",
        type: "yes_no",
        prompt: "Schmerzen?",
        required: false,
        prefill: "meal_plan_followed",
      },
    ];
    const bare: Question = {
      id: "b",
      type: "single_choice",
      prompt: "",
      required: false,
    };
    const saved = jest.fn();
    function Editor(p: { open: number | null; isNew: boolean }) {
      const [questions, setQuestions] = useState([...start, bare]);
      return (
        <FormEditorPresenter
          isNew={p.isNew}
          title=""
          onTitle={noop}
          description=""
          onDescription={noop}
          meta={null}
          questions={questions}
          openIndex={p.open}
          onOpen={noop}
          onChangeQuestion={(i, q) =>
            setQuestions((all) => all.map((x, n) => (n === i ? q : x)))
          }
          onRetype={noop}
          onMove={noop}
          onDuplicate={noop}
          onDelete={noop}
          onAdd={noop}
          problem={null}
          saving={false}
          onSave={() => saved(questions)}
          onBack={noop}
          offline={false}
          conflict={false}
          onDismissConflict={noop}
        />
      );
    }
    const view = german(<Editor open={0} isNew={false} />);
    expect(view.getByText("Formular bearbeiten")).toBeTruthy();
    expect(view.getByLabelText("Minimum").props.value).toMatch(/^1[.,]125$/);
    fireEvent.changeText(view.getByLabelText("Einheit"), "kg");
    fireEvent.press(view.getByText("Speichern"));
    expect(saved.mock.calls[0]![0][0]).toMatchObject({
      min: 1.125,
      max: 9,
      unit: "kg",
    });
    view.rerender(<Editor open={1} isNew />);
    view.check();
    expect(view.getByText("Neues Formular")).toBeTruthy();
    expect(view.getByLabelText("Frage 2: Neue Frage")).toBeTruthy();
    expect(view.getByLabelText("Option 3 entfernen")).toBeTruthy();
    view.rerender(<Editor open={2} isNew />);
    view.check();
    expect(view.getByText("Bei Ja nach Details fragen")).toBeTruthy();
    const last = () => {
      fireEvent.press(view.getByText("Speichern"));
      return (saved.mock.calls.at(-1)![0] as Question[]).at(-1)!;
    };
    const yesNo = () => {
      last();
      return (saved.mock.calls.at(-1)![0] as Question[])[2]!;
    };
    fireEvent(view.getByLabelText("Bei Ja nach Details fragen"), "press");
    expect(yesNo().detailsIfYes).toBe(true);
    fireEvent(view.getByLabelText("Bei Ja nach Details fragen"), "press");
    expect(yesNo()).not.toHaveProperty("detailsIfYes");

    // "Filled in for them" on and off again, and a choice question that
    // arrived without any options.
    view.rerender(<Editor open={0} isNew />);
    const number = () => {
      last();
      return (saved.mock.calls.at(-1)![0] as Question[])[0]!;
    };
    fireEvent.press(view.getByTestId("form-editor-q-0-prefill-weight"));
    expect(number().prefill).toBe("weight");
    fireEvent.press(view.getByTestId("form-editor-q-0-prefill-none"));
    expect(number()).not.toHaveProperty("prefill");
    view.rerender(<Editor open={3} isNew />);
    view.check();
    fireEvent.press(view.getByText("+ Option hinzufügen"));
    expect(last().options).toEqual(["Option 1"]);
  });

  it("shows a form's page", () => {
    const page = (found: boolean) => (
      <FormPagePresenter
        title="Check-in"
        subtitle=""
        rules={found ? [{ id: "r", title: "Wöchentlich", subtitle: "" }] : []}
        outstanding={[]}
        found={found}
        offline
        conflict={false}
        isRefreshing={false}
        onRefresh={noop}
        onDismissConflict={noop}
        onBack={noop}
        onSend={noop}
        onEdit={noop}
        onOpenRule={noop}
      />
    );
    const view = german(page(true));
    expect(view.getByText("An Kunden senden")).toBeTruthy();
    expect(view.getByLabelText("Wöchentlich ändern")).toBeTruthy();
    view.rerender(page(false));
    view.check();
    expect(
      view.getByText("Dieses Formular ist nicht in deiner Bibliothek."),
    ).toBeTruthy();
  });

  it("shows a response to review and compare", () => {
    const page = (over: Partial<FormResponsePresenterProps> = {}) => (
      <FormResponsePresenter
        found
        clientName="Sam Patel"
        changeLabel="Training von Sam ändern"
        replyLabel="Sam antworten"
        versionLabel="Version von Sam"
        workouts={[]}
        onOpenWorkout={noop}
        title="Check-in"
        dateLabel="So, 25. Okt."
        late
        reviewedLabel={null}
        rows={[
          { id: "a", prompt: "Schlaf", latest: "6", previous: "7", arrow: "↓" },
        ]}
        compareOptions={[
          { id: "o", label: "So, 18. Okt." },
          { id: "p", label: "So, 11. Okt." },
        ]}
        compareId="o"
        onCompare={noop}
        compareLabel="So, 18. Okt."
        reply=""
        onReply={noop}
        existingReply={null}
        canMarkReviewed
        onMarkReviewed={noop}
        onSendReply={noop}
        offline={false}
        onBack={noop}
        {...over}
      />
    );
    const view = german(page());
    expect(view.getByText("Check-in · So, 25. Okt. · verspätet")).toBeTruthy();
    expect(view.getByText("vs. So, 18. Okt.")).toBeTruthy();
    fireEvent.press(view.getByLabelText("Vergleichen mit So, 18. Okt."));
    view.check();
    expect(view.getByText("Kein Vergleich")).toBeTruthy();
    view.rerender(page({ reply: "Top" }));
    view.check();
    expect(view.getByText("Senden und als geprüft markieren")).toBeTruthy();
    view.rerender(page({ compareLabel: null, existingReply: "Top" }));
    view.check();
    expect(view.getByLabelText("Vergleichen mit nichts")).toBeTruthy();
    expect(view.getByText("Du hast geantwortet")).toBeTruthy();
    view.rerender(page({ found: false }));
    view.check();
  });

  it("shows the check-ins tab and the set-up sheets", () => {
    const tab = (over: Partial<CheckInsTabPresenterProps> = {}) => (
      <CheckInsTabPresenter
        firstName="Sam"
        isLoading={false}
        offline={false}
        latest={{ responseId: "r", eyebrow: "", title: "T", summary: "" }}
        history={[{ id: "r", title: "T", subtitle: "", toReview: true }]}
        sentTo={[
          {
            formId: "f",
            title: "Start",
            subtitle: "",
            pill: { tone: "waiting", text: "Noch offen" },
          },
        ]}
        onReview={noop}
        onOpenForm={noop}
        onAddForm={noop}
        {...over}
      />
    );
    const view = german(tab());
    expect(view.getByText("Gesendet an Sam")).toBeTruthy();
    expect(
      view.getByLabelText("Start, Noch offen. Für Sam einrichten"),
    ).toBeTruthy();
    view.rerender(tab({ latest: null, history: [], sentTo: [] }));
    view.check();
    expect(view.getByText("Noch keine Check-ins.")).toBeTruthy();

    const setup = (paused: boolean) => (
      <ClientSetupSheetPresenter
        visible
        onClose={noop}
        firstName="Sam"
        formTitle="Start"
        status=""
        clientTrigger="weekly"
        onClientTrigger={noop}
        trigger="weekly"
        rule={WEEKLY}
        onRule={noop}
        paused={paused}
        canSave
        offline={false}
        onPause={noop}
        onStop={noop}
        onSave={noop}
      />
    );
    view.rerender(setup(false));
    view.check();
    expect(view.getByText("Nur für Sam")).toBeTruthy();
    expect(view.getByText("Pausieren")).toBeTruthy();
    expect(view.getByText("Einmalig")).toBeTruthy();
    view.rerender(setup(true));
    expect(view.getByText("Fortsetzen")).toBeTruthy();
    view.rerender(
      <FormPickerSheetPresenter
        visible
        onClose={noop}
        firstName="Sam"
        forms={[]}
        onPick={noop}
        onNewForm={noop}
      />,
    );
    view.check();
    expect(view.getByText("Formular an Sam senden")).toBeTruthy();
  });

  it("names the client's tabs, ids unchanged", () => {
    const view = german(
      <ClientTabStrip
        active="overview"
        onChange={noop}
        counts={{ "check-ins": 2 }}
      />,
    );
    expect(view.getByText("Übersicht")).toBeTruthy();
    expect(view.getByLabelText("Check-ins, 2 zu prüfen")).toBeTruthy();
    expect(CLIENT_TAB_LABELS.messages).toBe("Nachrichten");
    expect(CLIENT_TAB_LABELS["check-ins"]).toBe("Check-ins");
    expect(CLIENT_TAB_LABELS.resources).toBe("Material");
  });

  it("names the library's sections and its search", () => {
    const library = (segment: (typeof LIBRARY_SEGMENTS)[number]) => (
      <CoachLibraryPresenter
        segment={segment}
        query=""
        onSegment={noop}
        onNewForm={noop}
        onNewWorkout={noop}
        onNewProgramme={noop}
        onNewExercise={noop}
        onQuery={noop}
      >
        {null}
      </CoachLibraryPresenter>
    );
    const view = german(library("forms"));
    expect(view.getByLabelText("Neues Formular")).toBeTruthy();
    for (const segment of LIBRARY_SEGMENTS) {
      view.rerender(library(segment));
      view.check();
      expect(view.getByTestId(`coach-library-segment-${segment}`)).toBeTruthy();
      expect(view.texts()).toContain(LIBRARY_SEGMENT_LABELS[segment]);
    }
  });

  it("shows the forms list, the workouts list and an empty search", () => {
    const view = german(
      <FormsLibraryPresenter
        sections={[
          {
            key: "repeating",
            title: "Wiederkehrend",
            addable: true,
            rows: [],
          },
          {
            key: "once",
            title: "Einmalig",
            addable: false,
            rows: [
              {
                key: "k",
                formId: "f",
                scheduleId: null,
                title: "Start",
                subtitle: "",
                count: "—",
                countMuted: true,
                conflict: true,
              },
            ],
          },
        ]}
        isLoading={false}
        isRefreshing={false}
        offline={false}
        onRefresh={noop}
        onOpen={noop}
        onAdd={noop}
      />,
    );
    expect(
      view.getByLabelText("Formular zu „Wiederkehrend“ hinzufügen"),
    ).toBeTruthy();
    expect(view.getByText("Auf einem anderen Gerät bearbeitet")).toBeTruthy();
    view.rerender(
      <LibrarySearchPresenter
        {...({
          query: " bein ",
          results: {
            programmes: [],
            workouts: [],
            forms: [],
            resources: [],
            total: 0,
          },
          offline: false,
          onOpenProgramme: noop,
          onOpenWorkout: noop,
          onOpenForm: noop,
          onOpenResource: noop,
        } as LibrarySearchPresenterProps)}
      />,
    );
    view.check();
    expect(view.getByText("Keine Treffer für „bein“")).toBeTruthy();
    for (const error of [null, "x"]) {
      view.rerender(
        <WorkoutsLibraryPresenter
          workouts={[]}
          isLoading={false}
          isRefreshing={false}
          error={error}
          hasCache={false}
          offline={false}
          onRefresh={noop}
          onOpen={noop}
          onCreate={noop}
        />,
      );
      view.check();
    }
    expect(
      view.getByText("Deine Workouts konnten nicht geladen werden."),
    ).toBeTruthy();
  });

  it("titles each search section and keeps its id", () => {
    const view = renderWithTheme(
      <LibrarySearchPresenter
        {...({
          query: "a",
          offline: false,
          onOpenProgramme: noop,
          onOpenWorkout: noop,
          onOpenForm: noop,
          onOpenResource: noop,
          results: {
            programmes: [
              {
                id: "p",
                name: "A",
                description: null,
                durationWeeks: 12,
                daysPerWeek: 4,
                workoutCount: 1,
                activeClientCount: 0,
                createdAt: null,
                updatedAt: null,
              },
            ],
            workouts: [],
            forms: [],
            resources: [
              {
                id: "r",
                kind: "link",
                title: "A",
                url: "https://a.de",
                mediaId: null,
                mime: null,
                bytes: null,
                revision: 1,
                archivedAt: null,
                createdAt: "",
                updatedAt: "",
              },
            ],
            total: 2,
          },
        } as LibrarySearchPresenterProps)}
      />,
    );
    expect(view.getByText("Programmes · 1")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText("Programme · 1")).toBeTruthy();
    expect(view.getByText("Material · 1")).toBeTruthy();
    expect(view.getByText("12 Wo. · 4 Tage · Entwurf")).toBeTruthy();
    expect(view.getByTestId("library-search-section-programmes")).toBeTruthy();
    expect(view.getByTestId("library-search-section-resources")).toBeTruthy();
  });
});
