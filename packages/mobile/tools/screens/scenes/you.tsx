import type { ComponentProps } from "react";
import { View } from "react-native";

import {
  defaultHabitConfig,
  HABIT_ORDER,
  type HabitCategory,
  type HabitConfig,
} from "@/domain/models/habit-config";
import type { HomePayload } from "@/domain/models/progress";
import type { PersonalRecord } from "@/domain/models/record";
import { NOTHING_SHARED, withEveryArea } from "@/domain/models/sharingAreas";
import { AcceptInvitePresenter } from "@/ui/presenters/AcceptInvitePresenter";
import { ContactSupportPresenter } from "@/ui/presenters/ContactSupportPresenter";
import { EditProfilePresenter } from "@/ui/presenters/EditProfilePresenter";
import { HabitsGridPresenter } from "@/ui/presenters/HabitsGridPresenter";
import { HabitSetupPresenter } from "@/ui/presenters/habits/HabitSetupPresenter";
import { StreakSectionPresenter } from "@/ui/presenters/habits/StreakSectionPresenter";
import { HelpCenterPresenter } from "@/ui/presenters/HelpCenterPresenter";
import { HomePresenter } from "@/ui/presenters/HomePresenter";
import { InvitePreviewPresenter } from "@/ui/presenters/InvitePreviewPresenter";
import { PlanHabits } from "@/ui/presenters/plan/PlanHabits";
import { PrivacyPolicyPresenter } from "@/ui/presenters/PrivacyPolicyPresenter";
import { PrivacySettingsPresenter } from "@/ui/presenters/PrivacySettingsPresenter";
import { AddProgressPhotosPresenter } from "@/ui/presenters/progressPhotos/AddProgressPhotosPresenter";
import { ProgressPhotosGalleryPresenter } from "@/ui/presenters/progressPhotos/ProgressPhotosGalleryPresenter";
import { SleepLogSheetPresenter } from "@/ui/presenters/SleepLogSheetPresenter";
import { TermsOfServicePresenter } from "@/ui/presenters/TermsOfServicePresenter";
import { YouPresenter } from "@/ui/presenters/YouPresenter";
import type { Scene } from ".";

const noop = () => undefined;

const invite: ComponentProps<typeof AcceptInvitePresenter> = {
  code: "",
  onCodeChange: noop,
  isSubmitting: false,
  errorMessage: "",
  onSubmit: noop,
  onBack: noop,
  isOffline: false,
};

const support: ComponentProps<typeof ContactSupportPresenter> = {
  email: "sam@example.com",
  subject: "",
  message: "",
  onSubjectChange: noop,
  onMessageChange: noop,
  onSend: noop,
  onOpenDirectEmail: noop,
  onBack: noop,
};

const profile: ComponentProps<typeof EditProfilePresenter> = {
  fullName: "Sam Patel",
  fitnessLevel: "intermediate",
  dateOfBirth: "1990-06-14",
  gender: "female",
  heightCm: "172",
  weightUnit: "kg",
  heightUnit: "cm",
  isProfilePublic: false,
  isSaving: false,
  isLoadingInitial: false,
  errorMessage: null,
  onFullNameChange: noop,
  onFitnessLevelChange: noop,
  onDateOfBirthChange: noop,
  onGenderChange: noop,
  onHeightCmChange: noop,
  onWeightUnitChange: noop,
  onHeightUnitChange: noop,
  onIsProfilePublicChange: noop,
  onSave: noop,
  onBack: noop,
  onSelectAvatar: noop,
};

const preview: ComponentProps<typeof InvitePreviewPresenter> = {
  coachName: "Jordan Reid",
  coachFirstName: "Jordan",
  initials: "JR",
  readyLine: "Strength block · 2 forms",
  agreed: false,
  areas: NOTHING_SHARED,
  onToggleArea: noop,
  onToggleAllAreas: noop,
  isSubmitting: false,
  isOffline: false,
  isExpired: false,
  errorMessage: "",
  onToggleAgree: noop,
  onAccept: noop,
  onCancel: noop,
  onOpenPrivacyPolicy: noop,
};

const privacy: ComponentProps<typeof PrivacySettingsPresenter> = {
  isLoading: false,
  isProfilePublic: false,
  onUpdateVisibility: noop,
  onBack: noop,
  onOpenPrivacyPolicy: noop,
  onOpenTerms: noop,
  onDeleteAccount: noop,
  emailUpdatesOn: true,
  emailUpdatesReady: true,
  emailUpdatesFailed: false,
  onSetEmailUpdates: noop,
  metaAttributionAvailable: true,
  metaAttributionEnabled: true,
  onSetMetaAttributionEnabled: noop,
  showTemplateWorkouts: false,
  onSetShowTemplateWorkouts: noop,
};

const WEEK = Array.from({ length: 7 }, (_, i) => {
  const d = new Date();
  // Three days gone, today, three to come: every kind of cell.
  d.setDate(d.getDate() - 3 + i);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
});
const DONE = [true, false, true, true, false, false, false];
const NOT_YET = [true, true, false, false, false, false, false];
const grid: ComponentProps<typeof HabitsGridPresenter> = {
  weekDates: WEEK,
  habits: [
    {
      id: "a",
      category: "water",
      label: "Water",
      tone: "primary",
      days: NOT_YET,
    },
    {
      id: "b",
      category: "gym",
      label: "Gym",
      tone: "trainer",
      days: DONE,
      sessions: [2, 0, 1, 1, 0, 0, 0],
    },
    { id: "c", category: "steps", label: "Steps", tone: "ember", days: DONE },
    {
      id: "d",
      category: "sleep",
      label: "Sleep",
      tone: "success",
      days: NOT_YET,
    },
    {
      id: "e",
      category: "calories",
      label: "Calories",
      tone: "gold",
      days: DONE,
    },
  ],
  onLog: { water: noop, sleep: noop },
  onManageHabits: noop,
};

const record = (id: string, name: string, value: number): PersonalRecord => ({
  id,
  userId: "me",
  exerciseId: id,
  exerciseName: name,
  recordType: "max_weight",
  value,
  achievedAt: new Date().toISOString(),
  sessionId: null,
  setId: null,
});

const ring = (current: number, target: number, unit: string) => ({
  current,
  target,
  pct: current / target,
  unit,
});
const homePayload = (fuel: unknown) =>
  ({
    rings: {
      move: ring(6210, 8000, "steps"),
      train: ring(32, 45, "min"),
      fuel,
    },
    recentPRs: [],
    habits: [],
    todayWorkout: [],
    activeProgramme: null,
    todaysTraining: [],
  }) as unknown as HomePayload;

const home: ComponentProps<typeof HomePresenter> = {
  user: { name: "Sam" },
  greeting: "Morning",
  dateLabel: "Wed 16 Dec",
  home: homePayload(ring(1640, 2400, "kcal")),
  coachSections: [],
  workouts: [],
  workoutsLoading: false,
  habits: grid.habits,
  weekDates: WEEK,
  recentPRs: [record("a", "Bench Press", 100)],
  weightUnit: "kg",
  isLoading: false,
  isRefreshing: false,
  error: null,
  onRefresh: noop,
  onSignOut: noop,
  onOpenWorkout: noop,
  onOpenWorkoutsList: noop,
  onOpenTab: noop,
  onManageHabits: noop,
  onLogHabit: { water: noop, sleep: noop },
  onOpenPlan: noop,
  onFillInForm: noop,
  onAnswerSession: noop,
};

const configs = (over: Partial<HabitConfig>, off: HabitCategory[] = []) =>
  Object.fromEntries(
    HABIT_ORDER.map((c) => [
      c,
      { ...defaultHabitConfig(c), enabled: !off.includes(c), ...over },
    ]),
  ) as Record<HabitCategory, HabitConfig>;

const setup: ComponentProps<typeof HabitSetupPresenter> = {
  configs: configs({}, ["steps", "sleep"]),
  streak: 23,
  longest: 41,
  freezeTokens: 2,
  atRisk: false,
  skipped: false,
  canSave: true,
  saving: false,
  onBack: noop,
  onToggle: noop,
  onTargetChange: noop,
  onFreqChange: noop,
  onLeniencyChange: noop,
  onSpendFreeze: noop,
  onAdjustNutrition: noop,
  onSave: noop,
};

const T0 = Date.UTC(2026, 11, 1);
const series = [82.9, 82.6, 82.7, 82.1, 81.9].map((value, i) => ({
  t: T0 + i * 86_400_000,
  value,
}));
const you: ComponentProps<typeof YouPresenter> = {
  coaches: [
    { id: "a", initials: "JR", name: "Jordan Reid", subtitle: "Trainer" },
  ],
  gallery: {
    setId: "s",
    dateLabel: "25 Oct",
    photos: (["Front", "Side", "Back"] as const).map((pose) => ({
      pose,
      uri: "",
      cacheKey: pose,
    })),
  },
  badges: [
    { label: "2w", earned: true, icon: "flame" },
    { label: "4w", earned: true, icon: "bolt" },
    { label: "6w", earned: false, icon: "dumbbell" },
    { label: "8w", earned: false, icon: "medal" },
    { label: "12w", earned: false, icon: "crown" },
  ],
  recentPRs: [record("a", "Bench Press", 100)],
  weightUnit: "kg",
  muscles: {
    shading: {
      regions: [
        { slug: "chest", intensity: 4 },
        { slug: "biceps", intensity: 3 },
        { slug: "abs", intensity: 2 },
        { slug: "quadriceps", intensity: 1 },
      ],
      accessibilityLabel: "Muscles",
    },
    gender: "male",
    trainNext: { text: "Legs, back", hint: "Not trained for 6 days" },
    rest: { text: "Chest", hint: "Trained yesterday" },
  },
  lastSevenDays: { workouts: "4", volume: "12.4 t", time: "3 h 20" },
  weight: {
    value: "81.9",
    unit: "kg",
    detail: "Today",
    change: { text: "▼ 1.0 kg · 30 days", direction: "down", tone: "good" },
    series,
  },
  bodyFat: {
    value: "15.2",
    unit: "%",
    detail: "12 Dec",
    change: { text: "▲ 0.4 % · 30 days", direction: "up", tone: "bad" },
    series,
  },
  steps: {
    today: "6,210",
    detail: "avg 7,400",
    days: [8000, 5000, null, 9000, 7200, 8100, 6210],
    average: 7400,
    accessibilityLabel: "Steps",
  },
  topLifts: [
    {
      key: "a",
      rank: "1",
      name: "Squat",
      detail: "5 × 5",
      value: "140 kg",
      gold: true,
    },
    {
      key: "b",
      rank: "2",
      name: "Row",
      detail: "4 × 8",
      value: "80 kg",
      gold: false,
    },
  ],
  hasData: true,
  isLoading: false,
  isRefreshing: false,
  error: null,
  onRefresh: noop,
  onOpenSettings: noop,
  onOpenCoach: noop,
  onOpenAcceptInvite: noop,
  onOpenBadges: noop,
  onOpenPRHistory: noop,
  onOpenWeight: noop,
  onOpenBodyFat: noop,
  onOpenSteps: noop,
  onOpenHistory: noop,
  onOpenRecap: noop,
  onOpenGallery: noop,
  onOpenGalleryPhoto: noop,
  onAddPhotos: noop,
};
const nothing = {
  value: null,
  unit: "kg",
  detail: null,
  change: null,
  series: [],
};

const slot = (
  pose: "front" | "side" | "back",
  label: "Front" | "Side" | "Back",
  over: object = {},
) => ({ pose, label, photo: null, busy: false, ...over });
const addPhotos: ComponentProps<typeof AddProgressPhotosPresenter> = {
  slots: [
    slot("front", "Front", { photo: { uri: "" } }),
    slot("side", "Side", { busy: true }),
    slot("back", "Back"),
  ],
  dateLabel: "Today, 27 Oct",
  takenOn: "2026-10-27",
  maxDate: "2026-10-27",
  weightLabel: "82.4 kg",
  canSave: false,
  ctaLabel: "Add 2 more to save",
  isSaving: false,
  onBack: noop,
  onTakePose: noop,
  onChangeDate: noop,
  onSave: noop,
};

const gallery: ComponentProps<typeof ProgressPhotosGalleryPresenter> = {
  sets: [
    {
      id: "a",
      dateLabel: "25 Oct",
      detail: "82.4 kg",
      photos: you.gallery!.photos,
    },
  ],
  pendingWarning: "Keep the app until these photos have uploaded.",
  isRefreshing: false,
  onRefresh: noop,
  onBack: noop,
  onAdd: noop,
  onOpenPhoto: noop,
  onEditSet: noop,
  onCompare: noop,
};

const page = { padding: 16, gap: 14, paddingTop: 60 } as const;

export const youScenes: Readonly<Record<string, Scene>> = {
  "you-invite": { render: () => <AcceptInvitePresenter {...invite} /> },
  "you-invite-error": {
    render: () => (
      <AcceptInvitePresenter
        {...invite}
        code="ABC123"
        errorMessage="That code isn't right."
      />
    ),
  },
  "you-invite-offline": {
    render: () => <AcceptInvitePresenter {...invite} code="ABC123" isOffline />,
  },
  "you-invite-busy": {
    render: () => (
      <AcceptInvitePresenter {...invite} code="ABC123" isSubmitting />
    ),
  },
  "you-consent": { render: () => <InvitePreviewPresenter {...preview} /> },
  "you-consent-agreed": {
    render: () => (
      <InvitePreviewPresenter
        {...preview}
        agreed
        areas={withEveryArea(NOTHING_SHARED, true)}
      />
    ),
  },
  "you-consent-offline": {
    render: () => <InvitePreviewPresenter {...preview} isOffline />,
  },
  "you-consent-busy": {
    render: () => <InvitePreviewPresenter {...preview} agreed isSubmitting />,
  },
  "you-support": { render: () => <ContactSupportPresenter {...support} /> },
  "you-support-filled": {
    render: () => (
      <ContactSupportPresenter
        {...support}
        subject="Steps"
        message="My steps don't show."
      />
    ),
  },
  "you-help": {
    render: () => <HelpCenterPresenter onBack={noop} onContactSupport={noop} />,
  },
  "you-privacy": { render: () => <PrivacySettingsPresenter {...privacy} /> },
  "you-privacy-loading": {
    render: () => <PrivacySettingsPresenter {...privacy} isLoading />,
  },
  "you-privacy-policy": {
    render: () => <PrivacyPolicyPresenter onBack={noop} />,
  },
  "you-terms": { render: () => <TermsOfServicePresenter onBack={noop} /> },
  "you-profile": { render: () => <EditProfilePresenter {...profile} /> },
  "you-profile-error": {
    render: () => (
      <EditProfilePresenter
        {...profile}
        fullName=""
        heightCm=""
        heightUnit="ftin"
        errorMessage="Couldn't save your profile."
        isSaving
        isAvatarWorking
      />
    ),
  },
  "you-profile-onboarding": {
    render: () => (
      <EditProfilePresenter
        {...profile}
        onboarding
        eyebrow="Step 1 of 6"
        subtitle="You can change this later."
        onSkip={noop}
      />
    ),
  },
  "you-profile-loading": {
    render: () => <EditProfilePresenter {...profile} isLoadingInitial />,
  },
  "you-habits": { render: () => <HabitSetupPresenter {...setup} /> },
  "you-habits-coach": {
    coach: true,
    render: () => (
      <HabitSetupPresenter
        {...setup}
        configs={configs({ assignedByCoach: true, locked: true })}
        isCoach
        coachSubtitle="Set by you"
        justSaved
        deferredChangesPending
      />
    ),
  },
  "you-habits-locked": {
    render: () => (
      <HabitSetupPresenter
        {...setup}
        configs={configs({
          assignedByCoach: true,
          assignedByName: "Jordan Reid",
          locked: true,
          pending: {
            from: "2026-12-28",
            targetValue: 5,
            daysPerWeek: 3,
            tolerancePct: 10,
          },
        })}
        canSave={false}
        saving
      />
    ),
  },
  "you-habits-streaks": {
    render: () => (
      <View style={page}>
        {(
          [
            [true, 2, false],
            [true, 2, true],
            [true, 0, false],
          ] as const
        ).map(([atRisk, freezeTokens, skipped], i) => (
          <StreakSectionPresenter
            key={i}
            {...{ atRisk, freezeTokens, skipped }}
            streak={23}
            longest={41}
            onSpendFreeze={noop}
          />
        ))}
      </View>
    ),
  },
  "you-habits-week": {
    render: () => (
      <View style={page}>
        <HabitsGridPresenter {...grid} />
        <HabitsGridPresenter {...grid} habits={[]} />
        <PlanHabits
          title="Habits"
          note="From Jordan"
          habits={HABIT_ORDER.map(defaultHabitConfig)}
          hits={(h) => (h.category === "sleep" ? null : 2)}
          onManage={noop}
        />
      </View>
    ),
  },
  "you-sleep": {
    render: () => (
      <SleepLogSheetPresenter visible onClose={noop} onSave={noop} />
    ),
  },
  "you-sleep-saving": {
    render: () => (
      <SleepLogSheetPresenter visible saving onClose={noop} onSave={noop} />
    ),
  },
  "you-home": { render: () => <HomePresenter {...home} /> },
  "you-home-empty": {
    render: () => (
      <HomePresenter
        {...home}
        user={{ name: null }}
        home={homePayload("gated")}
        habits={[]}
        recentPRs={[]}
      />
    ),
  },
  "you-home-loading": {
    render: () => <HomePresenter {...home} home={null} isLoading />,
  },
  "you-home-error": {
    render: () => (
      <HomePresenter
        {...home}
        home={null}
        error={{ kind: "api", code: "server", message: "x" } as never}
      />
    ),
  },
  "you-page": { render: () => <YouPresenter {...you} /> },
  "you-page-lower": {
    render: () => (
      <YouPresenter {...you} coaches={[]} gallery={null} recentPRs={[]} />
    ),
  },
  "you-page-end": {
    // Far enough down to show the last tiles, the lifts and the recap button.
    render: () => (
      <View style={{ marginTop: -900, height: 1774 }}>
        <YouPresenter {...you} />
      </View>
    ),
  },
  "you-page-empty": {
    render: () => (
      <YouPresenter
        {...you}
        coaches={[]}
        gallery={{ setId: null, dateLabel: null, photos: [] }}
        badges={you.badges.map((b) => ({ ...b, earned: false }))}
        recentPRs={[]}
        weight={nothing}
        bodyFat={nothing}
        steps={{
          ...you.steps,
          today: null,
          detail: null,
          average: null,
          days: Array.from({ length: 7 }, () => null),
        }}
        topLifts={[]}
      />
    ),
  },
  "you-page-error": {
    render: () => (
      <YouPresenter
        {...you}
        hasData={false}
        error={{ kind: "api", code: "server", message: "x" } as never}
      />
    ),
  },
  "you-photos-add": {
    render: () => <AddProgressPhotosPresenter {...addPhotos} />,
  },
  "you-photos-saving": {
    render: () => (
      <AddProgressPhotosPresenter {...addPhotos} canSave isSaving />
    ),
  },
  "you-photos-ready": {
    render: () => (
      <AddProgressPhotosPresenter
        {...addPhotos}
        canSave
        ctaLabel="Save photos"
      />
    ),
  },
  "you-photos": {
    render: () => <ProgressPhotosGalleryPresenter {...gallery} />,
  },
  "you-photos-empty": {
    render: () => (
      <ProgressPhotosGalleryPresenter
        {...gallery}
        sets={[]}
        pendingWarning={null}
        onCompare={null}
      />
    ),
  },
};
