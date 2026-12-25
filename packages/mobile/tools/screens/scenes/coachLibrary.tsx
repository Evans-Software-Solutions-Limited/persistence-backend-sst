import type { ReactNode } from "react";
import { View } from "react-native";

import type {
  SetupItem,
  SetupSection,
} from "@/domain/models/coachClientProfiles";
import type {
  CoachForm,
  FormSchedule,
  Question,
} from "@/domain/models/coachForms";
import type { CoachResource } from "@/domain/models/coachResources";
import type { ProgramSummary } from "@/domain/models/program";
import type { Workout } from "@/domain/models/workout";
import { ClientPreviewPresenter } from "@/ui/presenters/coachClients/ClientPreviewPresenter";
import { ClientSettingsPresenter } from "@/ui/presenters/coachClients/ClientSettingsPresenter";
import { DeclarationSheetPresenter } from "@/ui/presenters/coachClients/DeclarationSheetPresenter";
import { InviteStepPresenter } from "@/ui/presenters/coachClients/InviteStepPresenter";
import { InvitedClientPresenter } from "@/ui/presenters/coachClients/InvitedClientPresenter";
import { InvitedListPresenter } from "@/ui/presenters/coachClients/InvitedListPresenter";
import { SetupChecklistPresenter } from "@/ui/presenters/coachClients/SetupChecklistPresenter";
import {
  CheckinsBody,
  MealPlanBody,
  ProgrammeBody,
  ResourcesBody,
  SectionPage,
  StarterFormsBody,
  TargetsBody,
  WelcomeBody,
} from "@/ui/presenters/coachClients/SetupSectionPresenters";
import { WhoStepPresenter } from "@/ui/presenters/coachClients/WhoStepPresenter";
import {
  ChecklistRow,
  ErrorLine,
  GhostButton,
  LibraryPicker,
  PageSub,
  PrimaryButton,
  QuestionsToggle,
  SavesHint,
  Steps,
  UpdatedElsewhere,
} from "@/ui/presenters/coachClients/kit";
import { CheckInsTabPresenter } from "@/ui/presenters/coachForms/CheckInsTabPresenter";
import {
  ClientSetupSheetPresenter,
  FormPickerSheetPresenter,
} from "@/ui/presenters/coachForms/ClientSetupSheetPresenter";
import { ClientTabStrip } from "@/ui/presenters/coachForms/ClientTabStrip";
import { CoachLibraryPresenter } from "@/ui/presenters/coachForms/CoachLibraryPresenter";
import { FormEditorPresenter } from "@/ui/presenters/coachForms/FormEditorPresenter";
import { FormResponsePresenter } from "@/ui/presenters/coachForms/FormResponsePresenter";
import { FormsLibraryPresenter } from "@/ui/presenters/coachForms/FormsLibraryPresenter";
import { LibrarySearchPresenter } from "@/ui/presenters/coachForms/LibrarySearchPresenter";
import { RuleFieldsPresenter } from "@/ui/presenters/coachForms/RuleFieldsPresenter";
import { SendFormSheetPresenter } from "@/ui/presenters/coachForms/SendFormSheetPresenter";
import { WorkoutsLibraryPresenter } from "@/ui/presenters/coachForms/WorkoutsLibraryPresenter";
import { CoachMealPlansLibraryPresenter } from "@/ui/presenters/coachMealPlans/CoachMealPlansLibraryPresenter";
import { CoachPlanEditorPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanEditorPresenter";
import {
  ResourcesLibraryPresenter,
  ShareResourceSheetPresenter,
} from "@/ui/presenters/coachResources/ResourcesLibraryPresenter";
import {
  FieldError,
  OpenedPill,
  ResourceGlyph,
  ResourceRow,
  SearchField,
  SmallButton,
  TickBox,
} from "@/ui/presenters/coachResources/resourceKit";
import type { Scene } from ".";

const noop = () => undefined;
const coach = (body: ReactNode): Scene => ({
  coach: true,
  render: () => <View style={{ flex: 1 }}>{body}</View>,
});
const padded = (body: ReactNode): Scene => ({
  coach: true,
  render: () => <View style={{ padding: 16, gap: 10 }}>{body}</View>,
});

const rule = {
  weekday: 7,
  timeLocal: "09:00",
  dueAfterHours: 48,
  reminders: [{ afterHours: 24 }],
};

const question = (
  id: string,
  type: Question["type"],
  prompt: string,
  over: Partial<Question> = {},
): Question => ({ id, type, prompt, required: true, ...over });

const questions: Question[] = [
  question("q1", "scale", "How was your energy?", { min: 1, max: 5 }),
  question("q2", "single_choice", "Sleep quality", {
    options: ["Poor", "Fine", "Great"],
  }),
  question("q3", "number", "Weight", { unit: "kg", prefill: "weight" }),
  question("q4", "yes_no", "Any pain?", { detailsIfYes: true }),
  question("q5", "photo", "Progress photos", { required: false }),
  question("q6", "long_text", "Anything else?"),
];

const editor = {
  isNew: false,
  title: "Weekly check-in",
  onTitle: noop,
  description: "Two minutes on a Sunday.",
  onDescription: noop,
  meta: "Version 3 · sent to 8 clients",
  questions,
  openIndex: 1,
  onOpen: noop,
  onChangeQuestion: noop,
  onRetype: noop,
  onMove: noop,
  onDuplicate: noop,
  onDelete: noop,
  onAdd: noop,
  problem: "Add at least two options.",
  saving: false,
  onSave: noop,
  onBack: noop,
  offline: true,
  conflict: true,
  onDismissConflict: noop,
};

const response = {
  found: true,
  clientName: "Sam Lee",
  changeLabel: "Change workout",
  replyLabel: "Reply to Sam",
  workouts: [
    {
      workoutId: "w1",
      name: "Upper B",
      ownVersion: true,
      when: { text: "Next", tone: "next" as const },
    },
    {
      workoutId: "w2",
      name: "Lower A",
      ownVersion: false,
      when: { text: "Thu", tone: "plain" as const },
    },
  ],
  versionLabel: "Sam’s version",
  onOpenWorkout: noop,
  title: "Weekly check-in",
  dateLabel: "Sun 13 Dec",
  late: true,
  reviewedLabel: null,
  rows: [
    {
      id: "a",
      prompt: "Energy",
      latest: "4/5",
      previous: "3/5",
      arrow: "↑" as const,
    },
    {
      id: "b",
      prompt: "Weight",
      latest: "82.4 kg",
      previous: "82.9 kg",
      arrow: "↓" as const,
    },
    {
      id: "c",
      prompt: "Anything else?",
      latest: "Elbow is sore.",
      previous: null,
      arrow: "" as const,
      notTranslated: true,
    },
  ],
  compareOptions: [
    { id: "r1", label: "6 Dec" },
    { id: "r2", label: "29 Nov" },
  ],
  compareId: "r1",
  onCompare: noop,
  compareLabel: "6 Dec",
  reply: "Great week.",
  onReply: noop,
  existingReply: null,
  canMarkReviewed: true,
  onMarkReviewed: noop,
  onSendReply: noop,
  offline: false,
  onBack: noop,
};

const libraryRow = (key: string, title: string, conflict = false) => ({
  key,
  formId: key,
  scheduleId: null,
  title,
  subtitle: "Sun 09:00 · 8 questions",
  count: conflict ? "—" : "8/11",
  countMuted: conflict,
  conflict,
});

const programme: ProgramSummary = {
  id: "p1",
  name: "Lean bulk · Upper / Lower",
  description: null,
  durationWeeks: 12,
  daysPerWeek: 4,
  workoutCount: 8,
  activeClientCount: 5,
  createdAt: null,
  updatedAt: null,
};

const workout = (id: string, name: string): Workout => ({
  id,
  name,
  description: "Push and pull.",
  createdBy: "coach-1",
  visibility: "private",
  estimatedDurationMinutes: 50,
  showInOwnerLibrary: true,
  exercises: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
});

const form: CoachForm = {
  id: "f1",
  title: "Upper body check",
  description: null,
  templateKey: null,
  available: true,
  revision: 1,
  archivedAt: null,
  createdAt: "x",
  updatedAt: "x",
  version: null,
};

const resource = (
  id: string,
  kind: CoachResource["kind"],
  title: string,
  mime: string | null,
): CoachResource => ({
  id,
  kind,
  title,
  url: kind === "link" ? "https://videos.example/warmup" : null,
  mediaId: null,
  mime,
  bytes: mime ? 240_000 : null,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
});

const resources = [
  resource("r1", "link", "Upper body warm-up", null),
  resource("r2", "file", "Meal guide", "application/pdf"),
  resource("r3", "file", "Squat depth", "image/png"),
  resource("r4", "file", "Bracing", "video/mp4"),
];

const clients = [
  { id: "c1", name: "Sam Lee", initials: "SL" },
  { id: "c2", name: "Ellie Hart", initials: "EH" },
  { id: "c3", name: "Jade Moss", initials: "JM" },
];

const send = {
  visible: true,
  onClose: noop,
  formTitle: "Weekly check-in",
  editing: false,
  audience: "selected" as const,
  onAudience: noop,
  clients,
  selectedIds: ["c1", "c3"],
  onToggleClient: noop,
  trigger: "weekly" as const,
  onTrigger: noop,
  rule,
  onRule: noop,
  sendCount: 2,
  canSend: true,
  onSend: noop,
  offline: false,
  conflict: false,
  onDismissConflict: noop,
};

const setup = {
  visible: true,
  onClose: noop,
  firstName: "Sam",
  formTitle: "Weekly check-in",
  status: "Sends Sunday 09:00",
  clientTrigger: "weekly" as const,
  onClientTrigger: noop,
  trigger: "weekly" as const,
  rule,
  onRule: noop,
  paused: false,
  canSave: true,
  offline: false,
  onPause: noop,
  onStop: noop,
  onSave: noop,
};

const row = (
  id: string,
  title: string,
  pill?: { text: string; sent: boolean },
) => ({
  id,
  title,
  subtitle: "4 meals · 180 P",
  kcal: "2,400",
  pill,
});

const meals = {
  tab: "plans" as const,
  plans: [
    row("a", "Lean bulk", { text: "Sent to 3", sent: true }),
    row("b", "Cut", { text: "Draft", sent: false }),
  ],
  recipes: [row("c", "Chicken rice")],
  meals: [],
  online: true,
  conflict: false,
  onTab: noop,
  onNew: noop,
  onPlan: noop,
  onPlanMenu: noop,
  onRecipe: noop,
  onImport: noop,
  onDismissConflict: noop,
};

const item = (id: string, name: string) => ({
  id,
  name,
  serving: "100 g",
  portion: "1.5",
  kcal: "240",
});

const planEditor = {
  isNew: false,
  backLabel: "Meals",
  clientLine: "Changes for Sam",
  name: "Lean bulk",
  nameError: null,
  mealsError: "Add food to every meal.",
  comparison: {
    targetKcal: 2500,
    plannedKcal: 2620,
    toPlanKcal: -120,
    state: "over" as const,
  },
  planned: { proteinG: 182, carbsG: 270, fatG: 72 },
  macros: (
    [
      ["protein", "Protein", "P", 182, 180],
      ["carbs", "Carbs", "C", 270, 260],
      ["fat", "Fat", "F", 72, null],
    ] as const
  ).map(([key, label, letter, plannedG, targetG]) => ({
    key,
    label,
    letter,
    plannedG,
    targetG,
  })),
  meals: [
    {
      id: "m1",
      name: "Breakfast",
      kcal: "620",
      summary: "Oats, whey",
      open: true,
      error: null,
      items: [item("i1", "Oats"), item("i2", "Whey")],
    },
    {
      id: "m2",
      name: "Lunch",
      kcal: "0",
      summary: "No food yet",
      open: false,
      error: "Add at least one food.",
      items: [],
    },
  ],
  saveLabel: "Save plan",
  canSave: true,
  online: true,
  conflict: true,
  error: "Couldn't save the plan.",
  onBack: noop,
  onName: noop,
  onMealName: noop,
  onToggleMeal: noop,
  onPortion: noop,
  onRemoveItem: noop,
  onRemoveMeal: noop,
  onAddTo: noop,
  onAddMeal: noop,
  onSave: noop,
  onDismissConflict: noop,
};

const resourceLibrary = {
  rows: resources,
  counts: { all: 4, file: 3, link: 1 },
  filter: "all" as const,
  onFilter: noop,
  query: "",
  onQuery: noop,
  offline: true,
  notice: "Couldn't upload that file.",
  onDismissNotice: noop,
  isRefreshing: false,
  onRefresh: noop,
  onUpload: noop,
  onLink: noop,
  onRow: noop,
  onRowMenu: noop,
  sharedWith: (r: CoachResource) =>
    r.id === "r1"
      ? { text: "Shared with 3", shared: true }
      : { text: "Not shared", shared: false },
};

const shell = (segment: "workouts" | "forms", children: ReactNode) => (
  <CoachLibraryPresenter
    segment={segment}
    onSegment={noop}
    onNewForm={noop}
    onNewWorkout={noop}
    onNewProgramme={noop}
    onNewExercise={noop}
    query=""
    onQuery={noop}
  >
    {children}
  </CoachLibraryPresenter>
);

const versioned: CoachForm = {
  ...form,
  title: "New client questions",
  version: { id: "v1", version: 1, questions, createdAt: "x" },
};

const schedule: FormSchedule = {
  ...rule,
  id: "f1",
  formId: "f1",
  trigger: "weekly",
  audience: "selected",
  status: "active",
  revision: 1,
  clients: [],
  createdAt: "x",
  updatedAt: "x",
};

const picked = (refId: string): SetupItem => ({
  refId,
  config: {},
  sortOrder: 0,
});

const body = { onChange: noop, clientFirst: "Lena" };

const section = (children: ReactNode) =>
  coach(
    <SectionPage
      title="Set up"
      sub="Lena gets this when she joins."
      backLabel="Lena"
      error="Couldn't save."
      conflict
      onBack={noop}
      onCancel={noop}
      onDismissConflict={noop}
      testID="section"
    >
      {children}
    </SectionPage>,
  );

const invitedRows: { section: SetupSection; title: string; sub: string }[] = [
  { section: "programme", title: "Programme", sub: "Lean bulk" },
  { section: "meal_plan", title: "Meal plan", sub: "Cut" },
];

const declaration = (agreed: boolean) => (
  <DeclarationSheetPresenter
    visible
    agreed={agreed}
    error={agreed ? "Couldn't confirm." : null}
    busy={false}
    onToggle={noop}
    onConfirm={noop}
    onClose={noop}
  />
);

const invite = {
  clientFirst: "Lena",
  email: "lena@example.test",
  invite: {
    kind: "code" as const,
    code: "ABCD 1234",
    link: "https://example.test/i/abcd",
    expires: "Expires 23 Dec",
  },
  offline: false,
  busy: false,
  error: null,
  copied: true,
  onShare: noop,
  onCopy: noop,
  onIssue: noop,
  onBack: noop,
  onDone: noop,
  declaration: null,
};

const invited = {
  name: "Lena Ortiz",
  initials: "LO",
  goal: "Run a 10k",
  clientFirst: "Lena",
  rows: invitedRows,
  canAddMore: true,
  inviteLine: "Invite sent 14 Dec",
  cancelled: false,
  offline: true,
  busy: false,
  error: "Couldn't resend.",
  linkCopied: true,
  conflict: true,
  isRefreshing: false,
  onRefresh: noop,
  onBack: noop,
  onOpen: noop,
  onAddMore: noop,
  onEditDetails: noop,
  onResend: noop,
  onCopyLink: noop,
  onCancelInvite: noop,
  onDismissConflict: noop,
  declaration: null,
};

const settings = {
  clientFirst: "Lena",
  values: {
    trackTraining: true,
    trackCalories: false,
    sessionsPerWeek: 4,
    alertMode: "default" as const,
    features: {
      messages: true,
      checkIns: true,
      photos: false,
      habits: true,
      nutrition: true,
      resources: false,
    },
  },
  sharing: null,
  conflict: true,
  loadFailed: false,
  ending: false,
  onFeature: noop,
  onAlertMode: noop,
  onEndCoaching: noop,
  onDismissConflict: noop,
};

export const coachLibraryScenes: Record<string, Scene> = {
  "coach-checkins-tab": padded(
    <CheckInsTabPresenter
      firstName="Sam"
      isLoading={false}
      offline
      latest={{
        responseId: "r1",
        eyebrow: "New · Sun",
        title: "Weekly check-in",
        summary: "Energy 4/5 · sleep 6.5 h",
      }}
      history={[
        { id: "h1", title: "Weekly · 6 Dec", subtitle: "3/5", toReview: true },
        {
          id: "h2",
          title: "Weekly · 29 Nov",
          subtitle: "4/5",
          toReview: false,
        },
      ]}
      sentTo={(["done", "waiting", "paused"] as const).map((tone) => ({
        formId: tone,
        title: "Weekly check-in",
        subtitle: "Sun 09:00",
        pill: { tone, text: tone },
      }))}
      onReview={noop}
      onOpenForm={noop}
      onAddForm={noop}
    />,
  ),
  "coach-sheet-client-setup": coach(<ClientSetupSheetPresenter {...setup} />),
  "coach-sheet-client-setup-paused": coach(
    <ClientSetupSheetPresenter {...setup} paused offline canSave={false} />,
  ),
  "coach-sheet-form-picker": coach(
    <FormPickerSheetPresenter
      visible
      onClose={noop}
      firstName="Sam"
      forms={[{ id: "f", title: "Weekly check-in", subtitle: "8 questions" }]}
      onPick={noop}
      onNewForm={noop}
    />,
  ),
  "coach-client-tab-strip": padded(
    <>
      <ClientTabStrip
        active="overview"
        onChange={noop}
        counts={{ "check-ins": 2, messages: 3 }}
      />
      <ClientTabStrip active="check-ins" onChange={noop} compact />
    </>,
  ),
  "coach-library": coach(shell("workouts", <View />)),
  "coach-library-workouts": coach(
    shell(
      "workouts",
      <WorkoutsLibraryPresenter
        workouts={[workout("w1", "Upper A"), workout("w2", "Lower A")]}
        isLoading={false}
        isRefreshing={false}
        error="Couldn't refresh."
        hasCache
        offline
        onRefresh={noop}
        onOpen={noop}
        onCreate={noop}
      />,
    ),
  ),
  "coach-library-workouts-empty": coach(
    <WorkoutsLibraryPresenter
      workouts={[]}
      isLoading={false}
      isRefreshing={false}
      error={null}
      hasCache
      offline={false}
      onRefresh={noop}
      onOpen={noop}
      onCreate={noop}
    />,
  ),
  "coach-library-forms": coach(
    shell(
      "forms",
      <FormsLibraryPresenter
        sections={[
          {
            key: "on_join",
            title: "Starter forms",
            addable: true,
            rows: [libraryRow("a", "New client questions")],
          },
          {
            key: "repeating",
            title: "Repeating",
            addable: true,
            rows: [libraryRow("b", "Weekly check-in", true)],
          },
          { key: "unsent", title: "Not sent", addable: false, rows: [] },
        ]}
        isLoading={false}
        isRefreshing={false}
        offline
        onRefresh={noop}
        onOpen={noop}
        onAdd={noop}
      />,
    ),
  ),
  "coach-form-editor": coach(<FormEditorPresenter {...editor} />),
  "coach-form-editor-choice": coach(
    <FormEditorPresenter {...editor} openIndex={0} />,
  ),
  "coach-rule-fields": padded(
    <>
      <RuleFieldsPresenter trigger="weekly" rule={rule} onChange={noop} />
      <RuleFieldsPresenter
        trigger="once"
        rule={{
          weekday: null,
          timeLocal: null,
          dueAfterHours: null,
          reminders: [],
        }}
        onChange={noop}
      />
    </>,
  ),
  "coach-form-response": coach(<FormResponsePresenter {...response} />),
  "coach-form-response-reviewed": coach(
    <FormResponsePresenter
      {...response}
      late={false}
      reviewedLabel="Reviewed Mon"
      existingReply="Great week, keep going."
      canMarkReviewed={false}
      offline
    />,
  ),
  "coach-library-search": padded(
    <LibrarySearchPresenter
      query="upper"
      results={{
        programmes: [programme],
        workouts: [workout("w1", "Upper A")],
        forms: [form],
        resources: [resources[0]!],
        total: 4,
      }}
      offline
      onOpenProgramme={noop}
      onOpenWorkout={noop}
      onOpenForm={noop}
      onOpenResource={noop}
    />,
  ),
  "coach-sheet-send-form": coach(<SendFormSheetPresenter {...send} />),
  "coach-sheet-send-form-join": coach(
    <SendFormSheetPresenter
      {...send}
      editing
      trigger="on_join"
      audience="all_clients"
      offline
      conflict
      canSend={false}
    />,
  ),
  "coach-library-meals": coach(<CoachMealPlansLibraryPresenter {...meals} />),
  "coach-library-meals-offline": coach(
    <CoachMealPlansLibraryPresenter
      {...meals}
      tab="recipes"
      online={false}
      conflict
    />,
  ),
  "coach-plan-editor": coach(<CoachPlanEditorPresenter {...planEditor} />),
  "coach-library-resources": coach(
    <ResourcesLibraryPresenter {...resourceLibrary} />,
  ),
  "coach-sheet-share-resource": coach(
    <ShareResourceSheetPresenter
      visible
      onClose={noop}
      title="Meal guide"
      clients={clients}
      query=""
      onQuery={noop}
      picked={["c1"]}
      onToggle={noop}
      busy={false}
      error="Couldn't share it."
      onShare={noop}
    />,
  ),
  "coach-resource-kit": padded(
    <>
      {resources.map((r) => (
        <ResourceRow
          key={r.id}
          kind={r.kind}
          mime={r.mime}
          title={r.title}
          subtitle="Added 1 Dec"
          detail="Shared with 3"
          detailAccent={r.id === "r1"}
          right={<OpenedPill opened={r.id === "r1"} />}
          chevron
          onPress={noop}
        />
      ))}
      <ResourceGlyph kind="file" mime="image/png" />
      <TickBox checked />
      <TickBox checked={false} />
      <SearchField value="" onChangeText={noop} placeholder="Search" />
      <SmallButton label="Upload" onPress={noop} filled />
      <SmallButton label="Add link" onPress={noop} />
      <SmallButton label="Add link" onPress={noop} disabled />
      <FieldError message="Enter a title." />
    </>,
  ),
  "coach-client-preview": coach(
    <ClientPreviewPresenter
      clientFirst="Lena"
      coachName="Ellie Hart"
      programmeName="Lean bulk"
      nextWorkout="Upper A"
      welcome="Great to have you."
      forms={[{ key: "f", title: "New client questions", meta: "6 questions" }]}
      targets="2,400 kcal · 180 g protein"
      plans={["Cut", "Lean bulk"]}
      resources={2}
      onClose={noop}
    />,
  ),
  "coach-client-settings": coach(<ClientSettingsPresenter {...settings} />),
  "coach-client-settings-failed": coach(
    <>
      <ClientSettingsPresenter
        {...settings}
        values={null}
        loadFailed
        conflict={false}
      />
      <ClientSettingsPresenter {...settings} values={null} conflict={false} />
      <ClientSettingsPresenter {...settings} values={null} loadFailed />
    </>,
  ),
  "coach-sheet-declaration": coach(declaration(false)),
  "coach-sheet-declaration-agreed": coach(declaration(true)),
  "coach-invite-step": coach(<InviteStepPresenter {...invite} />),
  "coach-invite-step-offline": coach(
    <InviteStepPresenter
      {...invite}
      offline
      copied={false}
      error="Couldn't make a code."
    />,
  ),
  "coach-invited-client": coach(<InvitedClientPresenter {...invited} />),
  "coach-invited-client-cancelled": coach(
    <InvitedClientPresenter {...invited} cancelled conflict={false} />,
  ),
  "coach-invited-list": padded(
    <InvitedListPresenter
      rows={[
        { id: "a", name: "Lena Ortiz", initials: "LO", line: "Invited 14 Dec" },
        { id: "b", name: "Ben Fox", initials: "BF", line: "Code expired" },
      ]}
      onOpen={noop}
    />,
  ),
  "coach-who-step": coach(
    <WhoStepPresenter
      mode="add"
      title="Add client"
      backLabel="Clients"
      values={{
        first: "Lena",
        last: "",
        contact: "lena@",
        goal: "",
        notes: "",
      }}
      errors={{ contact: "Enter an email address." }}
      conflict
      onChange={noop}
      onNext={noop}
      onBack={noop}
      onDismissConflict={noop}
    />,
  ),
  "coach-setup-checklist": coach(
    <SetupChecklistPresenter
      clientFirst="Lena"
      mode="add"
      rows={invitedRows.map((r, i) => ({
        section: r.section,
        title: r.title,
        summary: r.sub,
        added: i === 0,
      }))}
      done={1}
      total={7}
      conflict
      copySources={[{ id: "c1", name: "Sam Lee" }]}
      copyBusy={false}
      copyError="Couldn't copy."
      onOpen={noop}
      onPreview={noop}
      onCopyFrom={noop}
      onBack={noop}
      onSkip={noop}
      onNext={noop}
      onDismissConflict={noop}
    />,
  ),
  "coach-setup-starter-forms": section(
    <StarterFormsBody
      {...body}
      items={[picked("f1")]}
      forms={[versioned, { ...versioned, id: "f2", title: "Health" }]}
      libraryLoading={false}
    />,
  ),
  "coach-setup-checkins": section(
    <CheckinsBody
      {...body}
      items={[picked("f1")]}
      forms={[versioned]}
      schedules={[schedule]}
      libraryLoading={false}
    />,
  ),
  "coach-setup-programme": section(
    <ProgrammeBody
      {...body}
      items={[picked("p1")]}
      programmes={[programme]}
      workouts={{
        p1: [
          {
            id: "a",
            workoutId: "w1",
            position: 0,
            name: "Upper A",
            estimatedDurationMinutes: 50,
          },
        ],
      }}
      libraryLoading={false}
      offline={false}
    />,
  ),
  "coach-setup-targets": section(
    <>
      <TargetsBody
        {...body}
        items={[
          {
            refId: null,
            sortOrder: 0,
            config: { dailyKcal: 2400, proteinG: 180, carbsG: 260, fatG: 70 },
          },
        ]}
      />
      <TargetsBody
        {...body}
        items={[{ refId: null, sortOrder: 0, config: {} }]}
      />
    </>,
  ),
  "coach-setup-meal-plan": section(
    <MealPlanBody
      {...body}
      items={[picked("m1")]}
      plans={["m1", "m2"].map((id) => ({
        id,
        name: "Lean bulk",
        totals: { kcal: 2400, proteinG: 180, carbsG: 260, fatG: 70 },
        meals: [{ id: "a", name: "Breakfast" }],
      }))}
      libraryLoading={false}
      offline={false}
    />,
  ),
  "coach-setup-resources": section(
    <ResourcesBody
      {...body}
      items={[picked("r1")]}
      resources={resources}
      libraryLoading={false}
      offline
    />,
  ),
  "coach-setup-welcome": section(
    <WelcomeBody
      {...body}
      items={[
        { refId: null, sortOrder: 0, config: { text: "Great to have you." } },
      ]}
      programmeName="Lean bulk"
    />,
  ),
  "coach-setup-kit": padded(
    <>
      <PageSub>Add what Lena gets.</PageSub>
      <Steps states={["done", "current", "todo"]} />
      <Steps states={["done", "done", "current"]} compact />
      <ChecklistRow
        title="Programme"
        summary="Lean bulk"
        added
        onPress={noop}
      />
      <ChecklistRow
        title="Meal plan"
        summary="Not added"
        added={false}
        onPress={noop}
      />
      <GhostButton label="Preview" icon="eye" onPress={noop} full />
      <GhostButton label="Skip" onPress={noop} disabled />
      <PrimaryButton label="Next" onPress={noop} />
      <PrimaryButton label="Next" onPress={noop} disabled />
      <SavesHint />
      <UpdatedElsewhere onDismiss={noop} />
      <ErrorLine>Could not save.</ErrorLine>
      <QuestionsToggle questions={questions} />
      <LibraryPicker
        label="Add a form"
        empty="No forms yet."
        rows={[{ id: "a", title: "Health", sub: "4 questions" }]}
        onAdd={noop}
        testID="picker"
      />
    </>,
  ),
};
