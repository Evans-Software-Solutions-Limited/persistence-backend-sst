import type { ComponentProps } from "react";
import { View } from "react-native";

import type { ChatLink, ChatMessage } from "@/domain/models/chat";
import type { Question } from "@/domain/models/coachForms";
import type { Notification } from "@/domain/models/notification";
import type { TimelineItem } from "@/domain/services/chat.service";
import { FormFillPresenter } from "@/ui/presenters/athleteForms/FormFillPresenter";
import { JoiningFormsPresenter } from "@/ui/presenters/athleteForms/JoiningFormsPresenter";
import { PastFormResponsePresenter } from "@/ui/presenters/athleteForms/PastFormResponsePresenter";
import { AskWorkoutSheetPresenter } from "@/ui/presenters/chat/AskWorkoutSheetPresenter";
import { ChatInboxPresenter } from "@/ui/presenters/chat/ChatInboxPresenter";
import { ChatLinkPickerPresenter } from "@/ui/presenters/chat/ChatLinkPickerPresenter";
import { ChatNewMessagePresenter } from "@/ui/presenters/chat/ChatNewMessagePresenter";
import { ChatThreadPresenter } from "@/ui/presenters/chat/ChatThreadPresenter";
import { NotificationPreferencesPresenter } from "@/ui/presenters/NotificationPreferencesPresenter";
import { NotificationsListPresenter } from "@/ui/presenters/NotificationsListPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const ME = "me";
const THEM = "them";

const message = (
  id: string,
  userId: string,
  text: string,
  over: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  channelId: "c",
  userId,
  text,
  createdAt: "2026-12-16T08:12:00.000Z",
  attachments: [],
  ...over,
});
const item = (
  m: ChatMessage,
  over: Partial<TimelineItem> = {},
): TimelineItem => ({
  message: m,
  status: "sent",
  outbox: null,
  read: false,
  ...over,
});
const linked = (link: ChatLink) => ({
  attachments: [{ type: "link" as const, link }],
});

const workout: ChatLink = {
  kind: "workout",
  id: "w",
  title: "Lower Body B",
  programme: "Strength block",
  exercise: { id: "x", name: "Back Squat" },
};
const changed: ChatLink = {
  kind: "workout",
  id: "w2",
  title: "Lower Body B",
  replaces: "w",
  changes: [
    {
      kind: "swapped",
      from: { id: "x", name: "Back Squat" },
      to: { id: "y", name: "Leg Press" },
    },
  ],
};
const finished: ChatLink = {
  kind: "finished_workout",
  id: "f",
  title: "Push A",
  finished: {
    workoutId: "w",
    completedAt: "2026-12-15T18:00:00.000Z",
    minutes: 52,
    sets: 18,
  },
};
const form: ChatLink = { kind: "form", id: "q", title: "Weekly check-in" };
const plan: ChatLink = { kind: "meal_plan", id: "m", title: "Lean week" };

const composer: ComponentProps<typeof ChatThreadPresenter>["composer"] = {
  text: "",
  placeholder: "Message Jordan",
  link: null,
  imageUri: null,
  error: null,
  onChangeText: noop,
  onAttach: noop,
  onRemoveLink: noop,
  onRemoveImage: noop,
  onSend: noop,
};
const thread: ComponentProps<typeof ChatThreadPresenter> = {
  backLabel: "Coach",
  onBack: noop,
  action: null,
  role: "athlete",
  myId: ME,
  items: [
    item(message("a", THEM, "Morning Sam. Great squats on Monday.")),
    item(message("b", ME, "Knee felt fine, a bit tight."), { read: true }),
    item(message("c", ME, "On my way"), { status: "sending" }),
    item(message("d", ME, "Can we swap this?"), { status: "failed" }),
  ],
  isLoading: false,
  connectionNote: null,
  readOnlyNote: null,
  composer,
  onRetry: noop,
  onDiscard: noop,
  onOpenLink: noop,
};
const links = [
  item(message("a", ME, "Is this too heavy?", linked(workout))),
  item(message("b", THEM, "Try this instead.", linked(changed))),
  item(message("c", ME, "", linked(finished))),
  item(message("d", THEM, "", linked(form))),
  item(message("e", ME, "", linked(plan))),
];
const linkAction = () => ({ label: "Use this workout", onPress: noop });
const german = [
  item(message("a", THEM, "Guten Morgen")),
  item(message("b", THEM, "Wie war das Training?")),
  item(message("c", THEM, "Bis Mittwoch")),
  item(message("d", THEM, "Gut gemacht")),
  item(message("e", THEM, "Jordan joined", { system: true })),
];
const translations = {
  byId: new Map([
    [
      "a",
      {
        kind: "translated",
        text: "Good morning",
        from: "de",
        showsOriginal: false,
      },
    ],
    [
      "b",
      {
        kind: "translated",
        text: "How was it?",
        from: "de",
        showsOriginal: true,
      },
    ],
    ["c", { kind: "failed", asking: false }],
    ["d", { kind: "off" }],
  ] as const),
  onToggleOriginal: noop,
  onTryAgain: noop,
  onOptions: noop,
};

const row = (channelId: string, name: string, over: object = {}) => ({
  channelId,
  relationshipId: channelId,
  otherPartyId: channelId,
  name,
  initials: name.slice(0, 2).toUpperCase(),
  preview: "See you Wednesday",
  time: "08:12",
  unread: 0,
  frozen: false,
  waiting: false,
  ...over,
});
const inbox: ComponentProps<typeof ChatInboxPresenter> = {
  rows: [
    row("a", "Priya Shah", { unread: 2 }),
    row("b", "Sam Patel", { waiting: true }),
    row("c", "Alex Morgan", { frozen: true }),
  ],
  unreadCount: 2,
  filter: "all",
  query: "",
  notice: null,
  isRefreshing: false,
  isEmpty: false,
  onQuery: noop,
  onFilter: noop,
  onOpen: noop,
  onRefresh: noop,
  onBack: noop,
  onNewMessage: noop,
};

const ask = { visible: true } as const;
const askActions = {
  onClose: noop,
  onPickWorkout: noop,
  onSelectExercise: noop,
  onAdd: noop,
};

const NOW = Date.parse("2026-12-16T09:00:00.000Z");
const notice = (
  id: string,
  type: string,
  title: string,
  readAt: string | null = "2026-12-16T08:30:00.000Z",
): Notification => ({
  id,
  type: type as Notification["type"],
  title,
  body: "From Jordan · 3 exercises",
  deepLink: null,
  data: {},
  relatedEntityType: null,
  relatedEntityId: null,
  readAt,
  createdAt: "2026-12-16T08:12:00.000Z",
});
const notices: ComponentProps<typeof NotificationsListPresenter> = {
  groups: [
    {
      label: "Today",
      notifications: [
        notice("a", "workout_assigned", "Lower Body B is ready", null),
        notice("b", "friend_request", "Sam wants to train", null),
      ],
    },
    {
      label: "Yesterday",
      notifications: [
        notice("c", "workout_reminder", "Time to train"),
        notice("d", "goal_milestone", "Halfway there"),
        notice("e", "something_new", "News"),
      ],
    },
  ],
  unreadCount: 2,
  isRefreshing: false,
  isLoading: false,
  error: null,
  onTap: noop,
  onMarkAllRead: noop,
  onRemove: noop,
  onClearAll: noop,
  onRefresh: noop,
  onLoadMore: noop,
  onBack: noop,
  now: NOW,
};
const preferences: ComponentProps<typeof NotificationPreferencesPresenter> = {
  preferences: { workout_assigned: false } as never,
  onToggle: noop,
  permissionGranted: true,
  onOpenSettings: noop,
  onBack: noop,
};

const question = (type: Question["type"], over: Partial<Question> = {}) => ({
  id: type,
  type,
  prompt: `How was the ${type.replace("_", " ")}?`,
  required: true,
  ...over,
});
const asked = (
  q: Question,
  value: unknown,
  over: { error?: string; prefillNote?: string } = {},
) => ({
  question: q,
  value: value as never,
  error: null,
  prefillNote: null,
  ...over,
});
const fill: ComponentProps<typeof FormFillPresenter> = {
  state: "form",
  formTitle: "Weekly check-in",
  questions: [
    asked(question("scale"), 4),
    asked(question("single_choice", { options: ["Good", "Bad"] }), "Good"),
    asked(
      question("multiple_choice", { options: ["Sore", "Tired", "Fresh"] }),
      ["Sore", "Tired"],
      { prefillNote: "Filled for you · from Train" },
    ),
  ],
  answered: 3,
  saved: true,
  busy: false,
  banner: null,
  filled: [{ index: 0, prompt: "Sessions done", detail: "4 · from Train" }],
  scrollTo: null,
  onChange: noop,
  onAddPhoto: noop,
  onSend: noop,
  onClose: noop,
};
const EMPTY = "Answer this one before you send.";

const joining: ComponentProps<typeof JoiningFormsPresenter> = {
  coachFirstName: "Jordan",
  headline: "Two forms before you start",
  summary: { forms: 2, questions: 20, minutes: 12 },
  rows: [
    { requestId: "a", title: "About you", detail: "14 questions · 8 min" },
    { requestId: "b", title: "Your goals", detail: "6 questions · 4 min" },
  ],
  healthCopy: null,
  onLater: noop,
  onStart: noop,
};

const answer = (questionId: string, text: string | null, photo?: string) => ({
  questionId,
  prompt: "How did it go?",
  text,
  photoMediaId: photo ?? null,
});
const past: ComponentProps<typeof PastFormResponsePresenter> = {
  state: "ready",
  view: {
    title: "Weekly check-in",
    sentLine: "Sent Sun 10:14",
    reply: { heading: "Jordan replied", text: "Good week. Keep going." },
    coachName: "Jordan",
    answers: [
      answer("a", "Well"),
      answer("b", null, "p1"),
      answer("c", null, "p2"),
      answer("d", null, "p3"),
    ],
  },
  photos: { p1: { uri: "", cacheKey: "p1" }, p2: "failed" },
  online: true,
  onClose: noop,
};

export const messagesScenes: Readonly<Record<string, Scene>> = {
  "chat-athlete": {
    render: () => (
      <ChatThreadPresenter
        {...thread}
        workoutActions={{ onAsk: noop, onShare: noop }}
      />
    ),
  },
  "chat-athlete-typing": {
    render: () => (
      <ChatThreadPresenter
        {...thread}
        connectionNote="You're offline. Your message will send later."
        connectionWaiting
        composer={{
          ...composer,
          text: "Can we swap this?",
          link: workout,
          imageUri: "x",
          error: "That photo is too big.",
        }}
      />
    ),
  },
  "chat-athlete-links": {
    render: () => (
      <ChatThreadPresenter {...thread} items={links} linkAction={linkAction} />
    ),
  },
  "chat-coach": {
    coach: true,
    render: () => (
      <ChatThreadPresenter
        {...thread}
        role="coach"
        action={{ label: "Priya’s week", onPress: noop }}
        connectionNote="You're offline."
        quickReplies={[
          { label: "See you then", onPress: noop, testID: "a" },
          { label: "Moved it for you", onPress: noop, testID: "b" },
        ]}
      />
    ),
  },
  "chat-coach-typing": {
    coach: true,
    render: () => (
      <ChatThreadPresenter
        {...thread}
        role="coach"
        items={links}
        linkAction={linkAction}
        composer={{ ...composer, text: "Try this", link: changed }}
      />
    ),
  },
  "chat-coach-link": {
    coach: true,
    render: () => (
      <ChatThreadPresenter
        {...thread}
        role="coach"
        composer={{ ...composer, link: form }}
      />
    ),
  },
  "chat-translated": {
    render: () => (
      <ChatThreadPresenter
        {...thread}
        items={german}
        translations={translations}
        translationOffer={{
          kind: "ask",
          title: "Translate Jordan's messages?",
          onTurnOn: noop,
          onNotNow: noop,
        }}
      />
    ),
  },
  "chat-translation-off": {
    render: () => (
      <ChatThreadPresenter
        {...thread}
        items={german}
        translationOffer={{ kind: "off", onTurnOn: noop }}
      />
    ),
  },
  "chat-ended": {
    coach: true,
    render: () => (
      <ChatThreadPresenter
        {...thread}
        role="coach"
        readOnlyNote="Coaching has ended."
        translationOffer={{ kind: "client_off" }}
      />
    ),
  },
  "chat-empty": {
    render: () => <ChatThreadPresenter {...thread} items={[]} />,
  },
  "chat-inbox": {
    coach: true,
    render: () => <ChatInboxPresenter {...inbox} notice="You're offline." />,
  },
  "chat-inbox-empty": {
    coach: true,
    render: () => (
      <ChatInboxPresenter {...inbox} rows={[]} filter="unread" query="zz" />
    ),
  },
  "chat-pick-link": {
    render: () => (
      <ChatLinkPickerPresenter
        visible
        sections={[
          {
            kind: "workout",
            title: "Workouts",
            items: [{ id: "a", title: "Push A" }],
          },
          { kind: "form", title: "Forms", items: [] },
        ]}
        onPick={noop}
        onClose={noop}
      />
    ),
  },
  "chat-new": {
    coach: true,
    render: () => (
      <ChatNewMessagePresenter
        visible
        // One person for each of the five tints.
        targets={["a", "b", "c", "d", "e"].map((id) => ({
          channelId: id,
          otherPartyId: id,
          name: `Client ${id}`,
          initials: `C${id}`,
        }))}
        onPick={noop}
        onClose={noop}
      />
    ),
  },
  "chat-new-empty": {
    coach: true,
    render: () => (
      <ChatNewMessagePresenter
        visible
        targets={[]}
        onPick={noop}
        onClose={noop}
      />
    ),
  },
  "chat-ask": {
    render: () => (
      <AskWorkoutSheetPresenter
        {...ask}
        {...askActions}
        step={{
          kind: "workouts",
          sections: [
            {
              key: "a",
              title: "Your plan",
              rows: [
                {
                  key: "a",
                  name: "Lower Body B",
                  line: "Next · 7 exercises",
                  isNext: true,
                },
                { key: "b", name: "Push A", line: "5 exercises" },
              ],
            },
          ],
        }}
      />
    ),
  },
  "chat-ask-exercise": {
    render: () => (
      <AskWorkoutSheetPresenter
        {...ask}
        {...askActions}
        step={{
          kind: "exercises",
          workout: "Lower Body B",
          exercises: [{ id: "a", name: "Back Squat" }],
          selected: "a",
        }}
      />
    ),
  },
  "chat-ask-none": {
    render: () => (
      <AskWorkoutSheetPresenter
        {...ask}
        {...askActions}
        step={{ kind: "none", body: "Your coach hasn't sent one yet." }}
      />
    ),
  },
  "chat-ask-loading": {
    render: () => (
      <>
        <ChatThreadPresenter {...thread} />
        <AskWorkoutSheetPresenter
          {...ask}
          {...askActions}
          step={{ kind: "loading" }}
        />
      </>
    ),
  },
  notices: { render: () => <NotificationsListPresenter {...notices} /> },
  "notices-empty": {
    render: () => (
      <NotificationsListPresenter {...notices} groups={[]} unreadCount={0} />
    ),
  },
  "notices-settings": {
    render: () => (
      <NotificationPreferencesPresenter
        {...preferences}
        permissionGranted={false}
      />
    ),
  },
  form: { render: () => <FormFillPresenter {...fill} /> },
  "form-errors": {
    render: () => (
      <FormFillPresenter
        {...fill}
        banner="Two questions still need an answer."
        filled={[]}
        questions={[
          asked(question("short_text"), "", { error: EMPTY }),
          asked(question("number", { unit: "kg" }), "", { error: EMPTY }),
          asked(question("yes_no", { detailsIfYes: true }), {
            value: true,
            details: "",
          }),
        ]}
      />
    ),
  },
  "form-photos": {
    render: () => (
      <FormFillPresenter
        {...fill}
        filled={[]}
        busy
        translationOffer={{
          title: "Translate this form?",
          body: "Read it in German.",
          onTurnOn: noop,
        }}
        questions={[
          asked(question("photo"), { uri: null, mediaId: null }),
          asked(question("photo", { id: "p2" }), { uri: "x", mediaId: null }),
          asked(question("photo", { id: "p3", prefill: "progress_photos" }), {
            uri: null,
            mediaId: null,
            poses: { front: { uri: "x" } },
          }),
        ]}
      />
    ),
  },
  "form-closed": {
    render: () => <FormFillPresenter {...fill} state="closed" />,
  },
  "form-joining": {
    render: () => (
      <View style={{ flex: 1 }}>
        <JoiningFormsPresenter {...joining} />
      </View>
    ),
  },
  "form-past": { render: () => <PastFormResponsePresenter {...past} /> },
  "form-past-missing": {
    render: () => (
      <PastFormResponsePresenter {...past} state="missing" view={null} />
    ),
  },
};
