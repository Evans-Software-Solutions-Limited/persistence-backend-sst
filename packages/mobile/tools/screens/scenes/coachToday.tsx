import type { ReactNode } from "react";
import { View } from "react-native";

import { blankValues } from "@/ui/forms/scheduleSessionForms";
import {
  CoachTabPresenter,
  PlanNote,
  type CoachTabPresenterProps,
} from "@/ui/presenters/CoachTabPresenter";
import {
  CoachPlanHeader,
  type CoachPlanHeaderProps,
} from "@/ui/presenters/plan/CoachPlanHeader";
import {
  CoachYouPresenter,
  type CoachYouPresenterProps,
} from "@/ui/presenters/CoachYouPresenter";
import {
  CoachCalendarPresenter,
  type CoachCalendarPresenterProps,
} from "@/ui/presenters/coachCalendar/CoachCalendarPresenter";
import { CoachSessionsSection } from "@/ui/presenters/coachCalendar/CoachSessionsSection";
import {
  PickerModal,
  RepeatPicker,
} from "@/ui/presenters/coachCalendar/SchedulePickers";
import {
  ScheduleSheetPresenter,
  type ScheduleSheetPresenterProps,
} from "@/ui/presenters/coachCalendar/ScheduleSheetPresenter";
import {
  SessionSheetPresenter,
  type SessionSheetPresenterProps,
} from "@/ui/presenters/coachCalendar/SessionSheetPresenter";
import {
  CoachNotificationSettingsPresenter,
  type CoachNotificationSettingsPresenterProps,
} from "@/ui/presenters/coachNotifications/CoachNotificationSettingsPresenter";
import {
  CoachNotificationsFilterPresenter,
  CoachNotificationsPresenter,
  type CoachNotificationsPresenterProps,
  type NoteGroupVM,
} from "@/ui/presenters/coachNotifications/CoachNotificationsPresenter";
import {
  CoachTodayPresenter,
  type CoachTodayPresenterProps,
  type TodayRowVM,
} from "@/ui/presenters/coachNotifications/CoachTodayPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const coach = (body: ReactNode): Scene => ({
  coach: true,
  render: () => <View style={{ flex: 1 }}>{body}</View>,
});

const todayRow = (
  eventId: string,
  over: Partial<TodayRowVM> = {},
): TodayRowVM => ({
  eventId,
  name: "Sam Patel",
  initials: "SP",
  label: "Weekly check-in",
  facts: "82.4 kg (+0.4) · 4 of 4 sessions",
  time: "2h",
  unread: true,
  actionLabel: "Review",
  canOpenPerson: true,
  ...over,
});

const today: CoachTodayPresenterProps = {
  dateLabel: "Wed 16 Dec",
  cells: [
    { key: "need", value: "7", of: null, label: "Need you" },
    { key: "clients", value: "14", of: "/20", label: "Clients" },
    { key: "training", value: "9", of: "/14", label: "Training" },
    { key: "calories", value: "6", of: "/11", label: "Calories" },
  ],
  filters: [
    { id: "all", label: "All", count: 4 },
    { id: "sessions", label: "Sessions", count: 2 },
  ],
  filter: "all",
  sessions: [
    {
      id: "s1",
      state: "Session today",
      at: "12:30",
      title: "Priya Shah",
      detail: "Video call · Lower Body check-in",
      time: "in 2 h",
      confirmed: true,
      action: { kind: "open", label: "Open" },
    },
    {
      id: "s2",
      state: "Not confirmed",
      at: "17:30",
      title: "Tom Reid",
      detail: "In person · Tom hasn’t accepted yet",
      time: "17:30",
      confirmed: false,
      action: { kind: "message", label: "Message", clientId: "c" },
    },
  ],
  rows: [
    todayRow("r1"),
    todayRow("r2", {
      name: "Jade Moss",
      initials: "JM",
      label: "Missed weekly check-in",
      actionLabel: "Message",
      unread: false,
    }),
  ],
  moreLabel: "Show 5 more",
  notice: "Offline · as of 08:45",
  isLoading: false,
  loadError: null,
  isRefreshing: false,
  onRefresh: noop,
  onFilter: noop,
  onShowMore: noop,
  onOpenSession: noop,
  onSessionAction: noop,
  onShowCalendar: noop,
  onOpenPerson: noop,
  onAction: noop,
};

const tones = ["done", "outstanding", "trained", "record", "info"] as const;

const group = (key: string, name: string, unread: number): NoteGroupVM => ({
  key,
  name,
  initials: name
    .split(" ")
    .map((w) => w[0])
    .join(""),
  summary: "2 new · Weekly check-in",
  unread,
  canOpen: true,
  rows: tones.map((tone, i) => ({
    id: `${key}-${tone}`,
    title: "Weekly check-in",
    detail: "82.4 kg · energy 4/5",
    clientName: name,
    tone,
    pill: i < 2 ? "New" : null,
    unread: i < unread,
    actionLabel: i % 2 === 0 ? "Review" : null,
  })),
});

const notifications: CoachNotificationsPresenterProps = {
  types: [
    { id: "all", label: "All", count: 12 },
    { id: "check-ins", label: "Check-ins", count: 3 },
  ],
  type: "all",
  clientLabel: "All clients",
  groups: [group("a", "Sam Patel", 2)],
  quiet: [group("b", "Jade Moss", 0)],
  showQuiet: false,
  unreadTotal: 2,
  notice: "Offline · as of 08:45",
  isLoading: false,
  loadError: null,
  isRefreshing: false,
  onBack: noop,
  onOpenFilter: noop,
  onType: noop,
  onOpenGroup: noop,
  onMarkGroup: noop,
  onMarkAll: noop,
  onRemove: noop,
  onClearAll: noop,
  onAction: noop,
  onShowQuiet: noop,
  onRefresh: noop,
};

const channels = [
  { value: "push" as const, label: "Push" },
  { value: "email" as const, label: "Email" },
  { value: "both" as const, label: "Both" },
  { value: "off" as const, label: "Off" },
];

const settings: CoachNotificationSettingsPresenterProps = {
  rows: [
    {
      kind: "check_in",
      label: "Check-ins",
      value: "both",
      valueLabel: "Both",
      options: channels,
    },
    {
      kind: "record",
      label: "Records",
      value: "off",
      valueLabel: "Off",
      options: channels,
    },
  ],
  openKind: "check_in",
  quietSummary: "22:00 to 07:00",
  quietOpen: true,
  quietEnabled: true,
  quietFrom: "22:00",
  quietUntil: "25:00",
  errors: { quietUntil: "Use a time like 07:00." },
  timeZone: "Europe/London",
  emailAvailable: false,
  disabled: false,
  notice: "Offline · showing saved settings",
  error: "Couldn't save.",
  isLoading: false,
  loadError: null,
  onBack: noop,
  onRetry: noop,
  onToggleRow: noop,
  onChannel: noop,
  onToggleQuiet: noop,
  onQuietEnabled: noop,
  onQuietTime: noop,
  onQuietTimeFocus: noop,
  onQuietTimeDone: noop,
};

const kinds = [
  "in_person",
  "video",
  "check_in_call",
  "own_training",
  "forms",
] as const;

const calendar: CoachCalendarPresenterProps = {
  dayLabel: "Wed 16 Dec",
  weekLabel: "14–20 Dec",
  days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((weekday, i) => ({
    key: weekday,
    weekday,
    date: String(14 + i),
    selected: i === 3,
    today: i === 2,
    dots: kinds.slice(0, i % 4),
    label: `${weekday} ${14 + i}`,
  })),
  rows: [
    ...(
      ["done", "next", "cancelled", "declined", "accepted", "invited"] as const
    ).map((pill, i) => ({
      type: "session" as const,
      key: pill,
      time: `${9 + i}:00`,
      tone: kinds[i % 4]!,
      title: "Priya Shah",
      subtitle: "Video call · 45 min",
      pill,
      waiting: pill === "invited",
    })),
    {
      type: "forms",
      key: "forms",
      title: "3 forms due",
      detail: "1 late",
      late: 1,
      expanded: true,
      clients: [
        { id: "a", name: "Sam Lee", late: true },
        { id: "b", name: "Ellie Hart", late: false },
      ],
    },
  ],
  notice: "Offline · as of 08:45",
  conflict: true,
  toast: "Session cancelled",
  isLoading: false,
  loadError: null,
  isRefreshing: false,
  onShowQueue: noop,
  onShowToday: noop,
  onPrevWeek: noop,
  onNextWeek: noop,
  onSelectDay: noop,
  onOpenSession: noop,
  onToggleForms: noop,
  onOpenClient: noop,
  onSchedule: noop,
  onRefresh: noop,
  onDismissConflict: noop,
  onDismissToast: noop,
};

const sessions = (["invited", "accepted", "declined", "invited"] as const).map(
  (answer, i) => ({
    id: String(i),
    title: "Video call with Ellie",
    detail: "Thu 17 Dec · 18:00",
    answer,
    cancelled: i === 3,
    canAnswer: i < 3,
    highlighted: i === 0,
  }),
);

const sessionSheet: SessionSheetPresenterProps = {
  visible: true,
  title: "Video call",
  rows: [
    { label: "When", value: "Thu 17 Dec · 18:00" },
    { label: "Length", value: "45 min" },
  ],
  attendees: (["invited", "accepted", "declined", "cancelled"] as const).map(
    (status) => ({ id: status, name: "Priya Shah", status }),
  ),
  canChange: true,
  waiting: true,
  sending: false,
  repeating: true,
  confirming: false,
  busy: false,
  error: "Couldn't save the change.",
  onEdit: noop,
  onAskCancel: noop,
  onKeep: noop,
  onCancel: noop,
  onClose: noop,
};

const schedule: ScheduleSheetPresenterProps = {
  visible: true,
  title: "Schedule with Sam",
  mode: "create",
  values: {
    ...blankValues({
      clientIds: ["c-sam"],
      start: new Date(2026, 11, 18, 7),
    }),
    workoutId: "w-up",
    repeatWeeks: 4,
    repeatDays: [1],
  },
  errors: {},
  onChange: noop,
  kinds: ["in_person", "video", "check_in_call"],
  clients: null,
  withNames: null,
  getsLabel: "Sam gets",
  workouts: [{ id: "w-up", name: "Upper B", from: "Lean bulk" }],
  scope: null,
  onScope: noop,
  chooser: null,
  onChooser: noop,
  dateOpen: false,
  onDateOpen: noop,
  minDate: "2026-12-16",
  maxDate: "2027-12-16",
  busy: false,
  offline: false,
  error: null,
  onSubmit: noop,
  onClose: noop,
};

const coachRow = {
  id: "c-1",
  trainerId: "t-1",
  name: "Ellie Hart",
  firstName: "Ellie",
  initials: "EH",
  subtitle: "Coaching since October",
  messages: true,
};

const lastMessage = {
  preview: "Great week. Squat looked strong, so add 2.5 kg on Lower A.",
  time: "09:12",
};
type Chat = NonNullable<CoachPlanHeaderProps["messages"]>;
const chatOf = (over: Partial<Chat> = {}): Chat => ({
  latest: lastMessage,
  unread: 0,
  onOpen: noop,
  ...over,
});
/** Chat, at the top of Train › Plan, for each coach's name given. */
const planChat = (
  messages: CoachPlanHeaderProps["messages"],
  ...names: string[]
): Scene =>
  coach(
    <View style={{ padding: 16, gap: 32 }}>
      {names.map((firstName) => (
        <CoachPlanHeader
          key={firstName}
          coach={{
            firstName,
            initials: firstName.slice(0, 1) || "?",
            subtitle: "Coaching you since October · Lean bulk",
          }}
          messages={messages}
        />
      ))}
    </View>,
  );
/** A short name, a long one, and a coach with none. */
const NAMES = ["Sam", "Maximiliane-Alexandra", ""];

const coachTab: CoachTabPresenterProps = {
  coaches: [
    coachRow,
    {
      ...coachRow,
      id: "c-2",
      name: "Sam Lee",
      firstName: "Sam",
      initials: "SL",
    },
  ],
  selected: coachRow,
  isLoading: false,
  isRefreshing: false,
  onSelect: noop,
  onRefresh: noop,
  messages: { latest: null, unread: 0, onOpen: noop },
  planNote: <PlanNote note="Keep two reps in reserve this week." />,
  sessions: (
    <CoachSessionsSection
      rows={sessions.slice(0, 2)}
      more={2}
      note="Times are yours."
      onAnswer={noop}
      testID="sessions"
    />
  ),
  resources: (["pdf", "link", "video"] as const).map((kind, i) => ({
    assignmentId: kind,
    resourceId: kind,
    kind: kind === "video" ? ("link" as const) : ("file" as const),
    title: "Warm-up guide",
    note: null,
    url: null,
    urlExpiresAt: null,
    mime: "application/pdf",
    bytes: 240_000,
    coach: { id: "t-1", name: "Ellie Hart", avatarUrl: null },
    assignedAt: "2026-12-10T09:00:00.000Z",
    openedAt: i === 0 ? null : "2026-12-11T09:00:00.000Z",
  })),
  onOpenResource: noop,
  onLeave: noop,
  isLeaving: false,
};

const you: CoachYouPresenterProps = {
  initials: "EH",
  name: "Ellie Hart",
  line: "Coach Pro · 14 of 20 clients",
  practice: {
    state: "ok",
    month: "December",
    delta: { text: "+2 clients vs Nov", tone: "up" },
    cells: [
      { key: "active", value: "14", unit: null, label: "Active" },
      {
        key: "training",
        value: "10",
        unit: "/14",
        label: "Training",
        window: "Last 7 days",
      },
      { key: "retention", value: "92", unit: "%", label: "Retention" },
      { key: "records", value: "9", unit: null, label: "Records" },
    ],
  },
  session: { when: "Today · 18:00", name: "Upper A", workoutId: "w1" },
  programme: "Strength block week 3 of 8",
  mealPlan: "Training day plan",
  isRefreshing: false,
  onRefresh: noop,
  onOpenAthleteMode: noop,
  onStart: noop,
  onPlanTraining: noop,
  onPlanMeals: noop,
  onOpenNotifications: noop,
};

export const coachTodayScenes: Record<string, Scene> = {
  "coach-today": coach(<CoachTodayPresenter {...today} />),
  "coach-today-empty": coach(
    <CoachTodayPresenter
      {...today}
      sessions={[]}
      rows={[]}
      moreLabel={null}
      notice={null}
    />,
  ),
  "coach-today-error": coach(
    <CoachTodayPresenter
      {...today}
      sessions={[]}
      rows={[]}
      loadError="Couldn't load Today."
    />,
  ),
  "coach-notifications": coach(
    <CoachNotificationsPresenter {...notifications} />,
  ),
  "coach-notifications-open": coach(
    <CoachNotificationsPresenter
      {...notifications}
      showQuiet
      type="check-ins"
    />,
  ),
  "coach-notifications-empty": coach(
    <CoachNotificationsPresenter
      {...notifications}
      groups={[]}
      quiet={[]}
      unreadTotal={0}
    />,
  ),
  "coach-notifications-filter": coach(
    <CoachNotificationsFilterPresenter
      visible
      types={[
        { id: "check-ins", label: "Check-ins", on: true },
        { id: "workouts", label: "Workouts", on: false },
      ]}
      allClients={false}
      people={[
        { key: "a", name: "Sam Patel", initials: "SP", on: true },
        { key: "b", name: "Jade Moss", initials: "JM", on: false },
      ]}
      hiddenPeople={3}
      matches={12}
      onClose={noop}
      onReset={noop}
      onToggleType={noop}
      onAllClients={noop}
      onTogglePerson={noop}
      onShowAllPeople={noop}
      onApply={noop}
    />,
  ),
  "coach-notification-settings": coach(
    <CoachNotificationSettingsPresenter {...settings} />,
  ),
  "coach-calendar": coach(<CoachCalendarPresenter {...calendar} />),
  "coach-calendar-error": coach(
    <CoachCalendarPresenter
      {...calendar}
      rows={[]}
      conflict={false}
      toast={null}
      loadError="Couldn't load the calendar."
    />,
  ),
  "coach-sessions-section": coach(
    <View style={{ padding: 16 }}>
      <CoachSessionsSection
        rows={sessions}
        more={2}
        note="Offline · as of 08:45"
        onAnswer={noop}
        testID="sessions"
      />
    </View>,
  ),
  "coach-sheet-session": coach(<SessionSheetPresenter {...sessionSheet} />),
  "coach-sheet-session-cancel": coach(
    <SessionSheetPresenter {...sessionSheet} confirming />,
  ),
  "coach-sheet-schedule": coach(<ScheduleSheetPresenter {...schedule} />),
  "coach-sheet-schedule-errors": coach(
    <ScheduleSheetPresenter
      {...schedule}
      mode="edit"
      scope="this"
      clients={[
        { id: "c-sam", name: "Sam Lee" },
        { id: "c-el", name: "Ellie Hart" },
      ]}
      errors={{ date: "Pick a date.", clientIds: "Pick a client." }}
      offline
      error="Couldn't schedule it."
    />,
  ),
  "coach-picker": coach(
    <PickerModal
      visible
      label="Length"
      options={[
        { value: "30", label: "30 min" },
        { value: "60", label: "1 h" },
      ]}
      value="60"
      onPick={noop}
      onClose={noop}
      testID="picker"
    />,
  ),
  "coach-picker-repeat": coach(
    <RepeatPicker
      visible
      startDay={5}
      weeks={4}
      chosen={[1]}
      weekOptions={[1, 2, 4, 8]}
      onChange={noop}
      onClose={noop}
      testID="repeat"
    />,
  ),
  "coach-tab": coach(<CoachTabPresenter {...coachTab} />),
  "coach-chat-unread": planChat(chatOf({ unread: 3 }), ...NAMES),
  "coach-chat-many": planChat(
    chatOf({ latest: { ...lastMessage, preview: "Hi" }, unread: 120 }),
    ...NAMES,
  ),
  "coach-chat-read": planChat(chatOf(), ...NAMES),
  "coach-chat-none": planChat(chatOf({ latest: null }), ...NAMES),
  "coach-chat-not-ready": planChat(chatOf({ onOpen: null }), ...NAMES),
  "coach-chat-off": planChat(null, ...NAMES),
  "coach-tab-loading": coach(
    <>
      <CoachTabPresenter {...coachTab} coaches={[]} selected={null} isLoading />
      <CoachTabPresenter {...coachTab} coaches={[]} selected={null} />
      <CoachTabPresenter
        {...coachTab}
        coaches={[]}
        selected={null}
        isRefreshing
      />
    </>,
  ),
  "coach-you": coach(<CoachYouPresenter {...you} />),
  "coach-you-error": coach(
    <CoachYouPresenter
      {...you}
      practice={{ state: "error", onRetry: noop }}
      session={null}
      programme={null}
      mealPlan={null}
    />,
  ),
};
