import type { ComponentProps, ReactNode } from "react";
import { ScrollView } from "react-native";
import { View } from "@tamagui/core";
import { useForm } from "react-hook-form";

import type { TogetherLobbySnapshot } from "@/domain/ports/togetherLobby.port";
import type { TogetherSharedSnapshot } from "@/domain/ports/togetherShared.port";
import type { TogetherWorkoutReview } from "@/domain/ports/togetherWorkout.port";
import type { OnePhoneSentPartner } from "@/domain/services/onePhoneSession";
import {
  reviewValues,
  type ReviewValues,
} from "@/ui/forms/onePhoneReviewForms";
import { TogetherAdmissionRecoveryPresenter } from "@/ui/presenters/TogetherAdmissionRecoveryPresenter";
import { TogetherAudienceOptions } from "@/ui/presenters/TogetherAudienceOptions";
import { TogetherBlockedPresenter } from "@/ui/presenters/TogetherBlockedPresenter";
import { TogetherFinishChoicePresenter } from "@/ui/presenters/TogetherFinishChoicePresenter";
import { TogetherHubPresenter } from "@/ui/presenters/TogetherHubPresenter";
import { TogetherInvitationQr } from "@/ui/presenters/TogetherInvitationQr";
import { TogetherJoinConsentPresenter } from "@/ui/presenters/TogetherJoinConsentPresenter";
import { TogetherJoiningPresenter } from "@/ui/presenters/TogetherJoiningPresenter";
import { TogetherJoinPresenter } from "@/ui/presenters/TogetherJoinPresenter";
import { TogetherJoinRequestBar } from "@/ui/presenters/TogetherJoinRequestBar";
import { TogetherLeaveSheet } from "@/ui/presenters/TogetherLeaveSheet";
import { TogetherLobbyPresenter } from "@/ui/presenters/TogetherLobbyPresenter";
import { TogetherOnlineSheetPresenter } from "@/ui/presenters/TogetherOnlineSheetPresenter";
import { TogetherPartnerPresenter } from "@/ui/presenters/TogetherPartnerPresenter";
import { TogetherPartnersPresenter } from "@/ui/presenters/TogetherPartnersPresenter";
import { TogetherPickWorkoutPresenter } from "@/ui/presenters/TogetherPickWorkoutPresenter";
import { TogetherPreparingPresenter } from "@/ui/presenters/TogetherPreparingPresenter";
import { TogetherRecoveryPresenter } from "@/ui/presenters/TogetherRecoveryPresenter";
import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import { TogetherSettingsPresenter } from "@/ui/presenters/TogetherSettingsPresenter";
import { sharingState } from "@/ui/presenters/togetherSharing";
import { TogetherSharingPresenter } from "@/ui/presenters/TogetherSharingPresenter";
import { TogetherStartSessionPresenter } from "@/ui/presenters/TogetherStartSessionPresenter";
import { TogetherStartSheet } from "@/ui/presenters/TogetherStartSheet";
import { TogetherWorkoutChoice } from "@/ui/presenters/TogetherWorkoutChoice";
import { TogetherWorkoutRow } from "@/ui/presenters/TogetherWorkoutRow";
import {
  bradley,
  NOW,
  waitingDetail,
  waitingRow,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import {
  HandOverPresenter,
  RatingBadge,
} from "@/ui/presenters/onePhone/HandOverPresenter";
import {
  MutedPartnersPresenter,
  PreviousNumbersPresenter,
} from "@/ui/presenters/onePhone/OnePhonePeoplePages";
import { OnePhoneRow } from "@/ui/presenters/onePhone/OnePhoneRow";
import { OnePhoneSavedPresenter } from "@/ui/presenters/onePhone/OnePhoneSavedPresenter";
import { OnePhoneSettingsSection } from "@/ui/presenters/onePhone/OnePhoneSettingsSection";
import { PartnerRequestSheet } from "@/ui/presenters/onePhone/PartnerRequestSheet";
import {
  AddPartnerSheet,
  PickPartnersPresenter,
} from "@/ui/presenters/onePhone/PickPartnersPresenter";
import {
  NotSavedResult,
  PreviousNumbersOffer,
  RemovedResult,
  SavedResult,
} from "@/ui/presenters/onePhone/SentWorkoutResults";
import { SentWorkoutReviewPresenter } from "@/ui/presenters/onePhone/SentWorkoutReviewPresenter";
import {
  DeclineSheet,
  EffortSheet,
  OverlapSheet,
} from "@/ui/presenters/onePhone/SentWorkoutSheets";
import {
  HomeWaitingWorkouts,
  HubNoneWaiting,
  HubWaitingWorkouts,
} from "@/ui/presenters/onePhone/WaitingWorkouts";
import { WorkoutRatingPresenter } from "@/ui/presenters/WorkoutRatingPresenter";
import type { Scene } from ".";

const noop = () => undefined;
const scene = (render: () => React.ReactElement): Scene => ({ render });
/** For a piece that sits on another page. */
const page = (children: ReactNode) => (
  <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }}>
    {children}
  </ScrollView>
);

const NOTICE = "That didn’t work. Check your connection and try again.";
const person = (userId: string, displayName: string) => ({
  userId,
  displayName,
  avatarUrl: null,
});
const mia = person("mia", "Mia Osei");
const tom = person("tom", "Tom Vance");
const ines = person("ines", "Inés Marco");
const qr = <TogetherInvitationQr value="K7Q2XM" size={168} quietZone={8} />;

const hub = (over: Partial<ComponentProps<typeof TogetherHubPresenter>>) =>
  scene(() => (
    <TogetherHubPresenter
      accessState="allowed"
      nearby
      partners={[
        {
          userId: "tom",
          name: "Tom Vance",
          live: { sessionId: "s1", occupancy: 2, workoutName: "Push A" },
        },
        { userId: "mia", name: "Mia Osei", since: "July" },
        {
          userId: "ines",
          name: "Inés Marco",
          live: { sessionId: "s2", occupancy: 4 },
        },
      ]}
      refreshing={false}
      onUpgrade={noop}
      onRetry={noop}
      onStart={noop}
      onJoin={noop}
      onPartner={noop}
      onAddPartner={noop}
      onSettings={noop}
      onJoinOnline={noop}
      onRefresh={noop}
      onResume={noop}
      {...over}
    />
  ));

const join = (over: Partial<ComponentProps<typeof TogetherJoinPresenter>>) =>
  scene(() => (
    <TogetherJoinPresenter
      code=""
      search="online"
      rows={[]}
      refreshing={false}
      onCode={noop}
      onContinue={noop}
      onScan={noop}
      onRefresh={noop}
      onFindNearby={noop}
      onOpenSettings={noop}
      onSelect={noop}
      onBack={noop}
      {...over}
    />
  ));

const consent = (
  over: Partial<ComponentProps<typeof TogetherJoinConsentPresenter>>,
) =>
  scene(() => (
    <TogetherJoinConsentPresenter
      hostName="Mia Osei"
      workoutName="Lower Body B"
      memberCount={2}
      startedAt={NOW - 600_000}
      now={NOW}
      plan={[
        { name: "Back Squat", sets: 4, reps: 8 },
        { name: "Romanian Deadlift", sets: 3, reps: 10 },
      ]}
      faces={["Mia Osei", "Tom Vance"]}
      connection="online"
      onBack={noop}
      onJoin={noop}
      {...over}
    />
  ));

const MEMBERS = [
  { userId: "me", host: true },
  { userId: "mia", host: false },
  { userId: "tom", host: false },
  { userId: "ines", host: false },
];
const lobby = (
  snapshot: Partial<TogetherLobbySnapshot>,
  over: Partial<ComponentProps<typeof TogetherLobbyPresenter>> = {},
) =>
  scene(() => (
    <TogetherLobbyPresenter
      snapshot={{ phase: "idle", members: [], pending: [], ...snapshot }}
      screen="start"
      code=""
      notice=""
      workoutName="Lower Body B"
      accountId="me"
      athleteNames={{
        me: "Brad Evans",
        mia: "Mia Osei",
        tom: "Tom Vance",
        ines: "Inés Marco",
      }}
      own={{ name: "Brad Evans", avatarUrl: null }}
      audience="invite-only"
      onAudienceChange={noop}
      onBrowse={noop}
      onSelectDiscovered={noop}
      onUseInvitation={noop}
      onCodeChange={noop}
      onHost={noop}
      onSelect={noop}
      onJoin={noop}
      onScan={noop}
      onCopy={noop}
      onReconnect={noop}
      onCancel={noop}
      onApprove={noop}
      onDecline={noop}
      onDiscard={noop}
      onReview={noop}
      onShareDiagnostics={noop}
      {...over}
    />
  ));

const online = (
  mode: ComponentProps<typeof TogetherOnlineSheetPresenter>["mode"],
  over: Partial<ComponentProps<typeof TogetherOnlineSheetPresenter>> = {},
) =>
  scene(() => (
    <TogetherOnlineSheetPresenter
      mode={mode}
      workoutName="Lower Body B"
      hostName="Mia"
      members={[
        { id: "me", name: "You", avatarName: "Brad Evans" },
        { id: "mia", name: "Mia Osei" },
        { id: "tom", name: "Tom Vance" },
        { id: "ines", name: "Inés Marco" },
      ]}
      onShare={noop}
      onCopy={noop}
      onShowQr={noop}
      onEnd={noop}
      onRetry={noop}
      onCancel={noop}
      onLocal={noop}
      {...over}
    />
  ));

const SHARED: TogetherSharedSnapshot = {
  progress: [],
  plan: null,
  planHash: null,
  athletePlans: {
    mia: {
      name: "Lower Body B",
      exercises: [
        { planExerciseId: "squat", exerciseId: "sq", order: 0, targetSets: 4 },
        { planExerciseId: "rdl", exerciseId: "rd", order: 1, targetSets: 3 },
      ],
    },
  },
  profiles: { mia: "Mia Osei", me: "Brad Evans" },
  athletes: [
    {
      userId: "mia",
      revision: 5,
      restEndsAt: null,
      exercises: {
        squat: {
          exerciseId: "sq",
          skipped: false,
          sets: [
            { setId: "s1", reps: 8, weightKg: 60, completed: true },
            { setId: "s2", reps: 8, weightKg: 62.5, completed: true },
          ],
        },
        rdl: { exerciseId: "rd", skipped: false, sets: [] },
      },
    },
  ],
  previous: {
    mia: [
      { exerciseId: "sq", setNumber: 1, reps: 8, weightKg: 60, recordedAt: 1 },
    ],
  },
  grants: [
    {
      ownerId: "mia",
      recipientId: "me",
      version: 2,
      consent: { numbers: true, prev: true, logging: true },
    },
  ],
  closures: [],
  delegated: [],
  deliveries: [],
};
const partner = (
  over: Partial<ComponentProps<typeof TogetherPartnerPresenter>> & {
    failed?: boolean;
  } = {},
) =>
  scene(() => {
    const { failed = false, ...props } = over;
    return page(
      <TogetherPartnerPresenter
        snapshot={SHARED}
        ownerId="mia"
        accountId="me"
        exerciseNames={{ sq: "Back Squat", rd: "Romanian Deadlift" }}
        tone="info"
        editable
        outbox={{
          drafts: { "squat-2": { reps: 8, weightKg: 65, base: "" } },
          delivery: { s1: "saved", s2: "sending", "squat-2": "notsent" },
          failed,
          added: {},
          rowId: (id, i) => `${id}-${i + 2}`,
          minted: () => 0,
          edit: noop,
          commit: noop,
          addRow: noop,
        }}
        {...props}
      />,
    );
  });

const partners = (
  over: Partial<ComponentProps<typeof TogetherPartnersPresenter>>,
) =>
  scene(() => (
    <TogetherPartnersPresenter
      tab="Partners"
      codeReady
      codeOffered
      finding={false}
      code=""
      codeValid={false}
      query=""
      busy={false}
      loading={false}
      available
      error=""
      notice=""
      friends={[mia, tom]}
      requests={[
        { ...person("kemi", "Kemi Obi"), requestId: "in" },
        { ...person("alex", "Alex Morgan"), requestId: "out", outgoing: true },
      ]}
      results={[]}
      offers={[
        {
          id: "offer",
          senderId: "mia",
          recipientId: "me",
          plan: { name: "Push", exercises: [] },
          createdAt: "2026-10-01",
          revoked: false,
        },
      ]}
      reporting={false}
      selected={null}
      selectedOffer={null}
      onTab={noop}
      onCancelScan={noop}
      onRetryCode={noop}
      onCopyLink={noop}
      onShareLink={noop}
      onScan={noop}
      onFinding={noop}
      onCode={noop}
      onResolve={noop}
      onQuery={noop}
      onSearch={noop}
      onReporting={noop}
      onRefresh={noop}
      onBack={noop}
      onSelect={noop}
      onRequest={noop}
      onDecide={noop}
      onRemove={noop}
      onBlock={noop}
      onReport={noop}
      onOffer={noop}
      onCopy={noop}
      {...over}
    />
  ));

const REVIEW = {
  status: "stored_for_review",
  omissions: ["Leg Press"],
  retainedLocalChanges: true,
  execution: {
    exercises: [
      {
        planExerciseId: "squat",
        skipped: false,
        sets: [{ setId: "s1", reps: 8, weightKg: 60, completed: true }],
      },
    ],
  },
  plan: SHARED.athletePlans.mia,
} as unknown as TogetherWorkoutReview;
const recovery = (
  over: Partial<ComponentProps<typeof TogetherRecoveryPresenter>>,
) =>
  scene(() =>
    page(
      <TogetherRecoveryPresenter
        name="Lower Body B"
        review={null}
        busy={false}
        available
        error=""
        exerciseNames={{ sq: "Back Squat" }}
        onReview={noop}
        onSave={noop}
        onDone={noop}
        onDiscard={noop}
        {...over}
      />,
    ),
  );

const SHARING = sharingState(
  { numbers: true, logging: false, previous: { mia: true, ines: true } },
  [
    { userId: "mia", name: "Mia", tone: "info" },
    { userId: "tom", name: "Tom", tone: "success" },
    { userId: "ines", name: "Inés", tone: "gold" },
  ],
);
const sharing = (
  over: Partial<ComponentProps<typeof TogetherSharingPresenter>> = {},
) =>
  scene(() => (
    <TogetherSharingPresenter
      visible
      state={SHARING}
      onChange={noop}
      audience={{ value: "friends", online: true, onChange: noop }}
      removable={[{ userId: "tom", name: "Tom", tone: "success" }]}
      onRemove={noop}
      onDone={noop}
      {...over}
    />
  ));

const settings = (
  over: Partial<ComponentProps<typeof TogetherSettingsPresenter>>,
) =>
  scene(() => (
    <TogetherSettingsPresenter
      audience="friends"
      onAudience={noop}
      sharing={{ numbers: true, previous: true, logging: false }}
      onSharing={noop}
      discoverable={false}
      onDiscoverable={noop}
      partnersCount={3}
      blockedCount={2}
      onPartners={noop}
      onBlocked={noop}
      onBack={noop}
      onePhone={
        <OnePhoneSettingsSection
          partnersCanLogForMe
          numbersShared={1}
          partnersCount={3}
          mutedCount={1}
          busy={false}
          onPartnersCanLog={noop}
          onPreviousNumbers={noop}
          onMuted={noop}
        />
      }
      {...over}
    />
  ));

const startSession = (
  connection: "local" | "online",
  over: { selected?: boolean; notice?: string; busy?: boolean } = {},
) =>
  scene(() => (
    <TogetherStartSessionPresenter
      workoutName="Lower Body B"
      workoutMeta="3 exercises · about 50 min"
      onChangeWorkout={noop}
      choices={{
        connection,
        onConnectionChange: noop,
        onlineAvailable: true,
        audience: "friends",
        onAudienceChange: noop,
        onePhone: { selected: !!over.selected, onSelect: noop },
      }}
      busy={over.busy}
      notice={over.notice}
      onStart={noop}
      onBack={noop}
    />
  ));
const startSheet = (
  over: Partial<ComponentProps<typeof TogetherStartSheet>> = {},
) =>
  scene(() => (
    <TogetherStartSheet
      visible
      onClose={noop}
      connection="local"
      onConnectionChange={noop}
      onlineAvailable
      audience="invite-only"
      onAudienceChange={noop}
      onOpenSettings={noop}
      onRetry={noop}
      onStart={noop}
      {...over}
    />
  ));

const WORKOUTS = [
  { id: "push", name: "Push A", meta: "4 exercises · about 55 min" },
  { id: "pull", name: "Pull B", meta: "4 exercises" },
];

// ── One phone
const CONTACTS = [
  { ...mia, sharesPrevious: true },
  { ...tom, sharesPrevious: false },
  { ...ines, sharesPrevious: true },
  { ...person("kemi", "Kemi Obi"), sharesPrevious: true },
];
const pick = (over: Partial<ComponentProps<typeof PickPartnersPresenter>>) =>
  scene(() => (
    <PickPartnersPresenter
      contacts={CONTACTS}
      invited={[person("alex", "Alex Morgan")]}
      selected={[]}
      empty={false}
      query=""
      toast={null}
      onQuery={noop}
      onToggle={noop}
      onAdd={noop}
      onStart={noop}
      onAlone={noop}
      onBack={noop}
      {...over}
    />
  ));

const handOver = (tone: "info" | "success" | "gold", index: number) =>
  scene(() => (
    <HandOverPresenter
      name={["Mia Osei", "Tom Vance", "Inés Marco"][index - 1]!}
      first={["Mia", "Tom", "Inés"][index - 1]!}
      avatarUrl={null}
      tone={tone}
      index={index}
      total={3}
      onReady={noop}
      onSkip={noop}
    />
  ));

const sent = (
  who: typeof mia,
  over: Partial<OnePhoneSentPartner>,
): OnePhoneSentPartner => ({
  ...who,
  key: "k",
  body: null,
  status: "waiting",
  serverId: "s",
  expiresAt: new Date(NOW + 40 * 3_600_000).toISOString(),
  resolvedAt: null,
  ...over,
});
const savedSummary = (list: readonly OnePhoneSentPartner[], offline = false) =>
  scene(() => (
    <OnePhoneSavedPresenter
      model={{
        name: "Lower Body B",
        startedAt: new Date(NOW - 3_600_000).toISOString(),
        durationSeconds: 3120,
        volumeKg: 3240,
        sets: 7,
        reps: 56,
        distanceMeters: 0,
        exercises: [
          {
            id: "e1",
            exerciseId: "sq",
            name: "Back Squat",
            notes: null,
            volumeKg: 960,
            setsLabel: "2×8",
            sets: [
              {
                id: "1",
                n: 1,
                weightKg: 60,
                reps: 8,
                durationSeconds: null,
                distanceMeters: null,
                oneRepMaxKg: 75,
                volumeKg: 480,
                isRecord: true,
              },
            ],
          },
        ],
        volume: [{ id: "e1", name: "Back Squat", volumeKg: 960 }],
      }}
      rating={7}
      partners={list}
      now={NOW}
      offline={offline}
      onBack={noop}
      onShare={noop}
    />
  ));

/** One object, as the form copies it in again whenever it changes. */
const TOO_MANY = {
  exercises: [{ sets: [{ reps: { type: "max", message: "Too many reps." } }] }],
};
function Review(p: {
  over?: Parameters<typeof waitingDetail>[0];
  effort?: number | null;
  invalid?: boolean;
  notice?: string;
}) {
  const detail = waitingDetail(p.over);
  const values = reviewValues(detail.workout, "kg");
  const form = useForm<ReviewValues>({
    defaultValues: {
      ...values,
      effort: p.effort === undefined ? values.effort : p.effort,
    },
    errors: p.invalid ? TOO_MANY : undefined,
  });
  return (
    <SentWorkoutReviewPresenter
      detail={detail}
      form={form}
      unit="kg"
      now={NOW}
      busy={false}
      notice={p.notice}
      onBack={noop}
      onChangeEffort={noop}
      onSave={noop}
      onSubscribe={noop}
      onDecline={noop}
    />
  );
}
const effort = (value: number) =>
  scene(() => (
    <EffortSheet
      visible
      senderName={bradley.displayName}
      rated={6}
      value={value}
      onUse={noop}
      onClose={noop}
    />
  ));

const WAITING = [
  waitingRow(),
  waitingRow({
    id: "w2",
    sender: mia,
    workoutName: "Push A",
    expiresAt: new Date(NOW + 2 * 3_600_000).toISOString(),
  }),
  waitingRow({ id: "w3", sender: tom, workoutName: "Pull B" }),
];

/** Every state of Train Together, one phone and sent workouts included. */
export const togetherScenes: Record<string, Scene> = {
  "together-hub": hub({ activeWorkout: true }),
  "together-hub-waiting": hub({
    waitingForYou: (
      <HubWaitingWorkouts waiting={WAITING} now={NOW} onOpen={noop} />
    ),
    error: NOTICE,
    partnersError: NOTICE,
  }),
  "together-hub-empty": hub({ partners: [], footnote: <HubNoneWaiting /> }),
  "together-hub-pending": hub({ accessState: "pending" }),
  "together-hub-locked": hub({ accessState: "locked" }),
  "together-hub-unavailable": hub({ accessState: "unavailable" }),

  "together-join": join({
    code: "K7Q2XM",
    rows: [
      {
        id: "1",
        title: "Mia Osei",
        subtitle: "Lower Body B · 2 of 4",
        kind: "online",
      },
      {
        id: "2",
        title: "Tom Vance",
        subtitle: "Push A · 4 of 4",
        kind: "full",
      },
    ],
  }),
  "together-join-searching": join({ search: "searching", elapsedSeconds: 8 }),
  "together-join-found": join({
    search: "found",
    rows: [
      {
        id: "1",
        title: "Mia Osei",
        subtitle: "Lower Body B · 2 of 4",
        kind: "partner-nearby",
        hostName: "Mia",
      },
      {
        id: "2",
        title: "Push A",
        subtitle: "1 of 4",
        kind: "nearby",
        hostName: "Kai",
      },
    ],
  }),
  "together-join-empty": join({ search: "empty", notice: NOTICE }),
  "together-join-failed": join({ search: "failed", failure: NOTICE }),
  "together-join-unavailable": join({ search: "unavailable", busy: true }),
  "together-scanner": scene(() =>
    page(
      <TogetherScannerPresenter
        camera={<View height={280} backgroundColor="$bg" />}
        onCancel={noop}
      />,
    ),
  ),

  "together-consent-online": consent({}),
  "together-consent-nearby": consent({
    connection: "local",
    requiresApproval: true,
    cold: true,
    notice: NOTICE,
  }),
  "together-consent-unknown": consent({
    hostName: undefined,
    faces: undefined,
    plan: undefined,
    busy: true,
  }),
  "together-joining-connect": scene(() => (
    <TogetherJoiningPresenter
      hostName="Mia Osei"
      connection="local"
      step="connect"
      onCancel={noop}
    />
  )),
  "together-joining-ask": scene(() => (
    <TogetherJoiningPresenter
      connection="online"
      step="ask"
      busy
      onCancel={noop}
    />
  )),

  "together-lobby-start": lobby({}, { notice: NOTICE }),
  "together-lobby-join": lobby({}, { screen: "join" }),
  "together-lobby-browsing": lobby({
    phase: "browsing",
    searching: true,
    discovered: [
      {
        sessionId: "s",
        hostUserId: "mia",
        workoutName: "Lower Body B",
        memberCount: 2,
      },
    ],
  }),
  "together-lobby-selected": lobby({
    phase: "selected",
    selection: { hostUserId: "mia", workoutName: "Lower Body B" },
  }),
  "together-lobby-hosting": lobby(
    {
      phase: "hosting",
      role: "host",
      invitation: "K7Q2XM",
      members: MEMBERS,
      pending: [{ peerId: "p", userId: "kemi" }],
    },
    {
      qr,
      onPromote: noop,
      trainingPartners: { selected: true, onSelect: noop },
    },
  ),
  "together-lobby-joined": lobby(
    { phase: "joined", role: "guest", members: MEMBERS },
    {
      workoutStatus: {
        sessionId: "s",
        executionId: "e",
        localSessionId: "l",
        pendingCount: 2,
        receivedCount: 5,
        sharing: "active",
        error: NOTICE,
      },
    },
  ),
  "together-lobby-recovery": lobby(
    { phase: "idle" },
    {
      workoutStatus: {
        sessionId: "s",
        executionId: "e",
        localSessionId: "l",
        pendingCount: 0,
        receivedCount: 5,
        sharing: "local-only",
        recovery: "review",
        recoveryError: NOTICE,
      },
    },
  ),
  "together-lobby-connecting": lobby({ phase: "connecting", role: "guest" }),
  "together-lobby-approval": lobby({
    phase: "pending-approval",
    role: "guest",
  }),
  "together-lobby-reconnecting": lobby({
    phase: "reconnecting",
    role: "guest",
    members: MEMBERS,
  }),
  "together-lobby-unavailable": lobby({
    phase: "unavailable",
    error: "timeout",
  }),
  "together-lobby-full": lobby({ phase: "full" }),
  "together-request": scene(() =>
    page(
      <>
        <TogetherJoinRequestBar name="Kemi Obi" onAdmit={noop} onDeny={noop} />
        <TogetherJoinRequestBar
          name="Alex Morgan"
          busy
          onAdmit={noop}
          onDeny={noop}
        />
        <TogetherAudienceOptions
          audience="friends"
          online
          onAudienceChange={noop}
        />
        <TogetherWorkoutChoice
          name="Lower Body B"
          exerciseCount={3}
          minutes={50}
          exerciseNames={["Back Squat", "Romanian Deadlift", "Leg Press"]}
          onPress={noop}
        />
        <TogetherPreparingPresenter />
      </>,
    ),
  ),

  "together-online-starting": online("starting"),
  "together-online-failed": online("start-failed", {
    failedCopy: NOTICE,
    canRetry: true,
  }),
  "together-online-host": online("host", {
    qr: <TogetherInvitationQr value="K7Q2XM" size={180} />,
    code: "K7Q2XM",
    requests: (
      <TogetherJoinRequestBar name="Kemi Obi" onAdmit={noop} onDeny={noop} />
    ),
  }),
  "together-online-guest": online("guest", { reconnecting: true }),
  "together-online-waiting": scene(() =>
    page(
      <>
        {online("waiting").render()}
        {online("waiting", { busy: true, hostName: undefined }).render()}
      </>,
    ),
  ),

  "together-row": scene(() =>
    page(
      <>
        {(["live", "warn", "muted"] as const).map((tone) => (
          <TogetherWorkoutRow
            key={tone}
            members={[
              { userId: "me", name: "Brad Evans" },
              { userId: "mia", name: "Mia Osei" },
              { userId: "tom", name: "Tom Vance" },
              { userId: "ines", name: "Inés Marco" },
            ]}
            accountId="me"
            selectedId={{ live: "ines", warn: "tom", muted: "mia" }[tone]}
            status={
              { live: "Live", warn: "Reconnecting", muted: "Ended" }[tone]
            }
            tone={tone}
            onSelect={noop}
            onSettings={noop}
            onInvite={noop}
            onEnd={noop}
          />
        ))}
        <OnePhoneRow
          people={[
            {
              userId: "me",
              name: "Brad Evans",
              avatarUrl: null,
              tone: "primary",
              own: true,
            },
            {
              userId: "mia",
              name: "Mia Osei",
              avatarUrl: null,
              tone: "info",
              own: false,
            },
            {
              userId: "tom",
              name: "Tom Vance",
              avatarUrl: null,
              tone: "success",
              own: false,
            },
            {
              userId: "ines",
              name: "Inés Marco",
              avatarUrl: null,
              tone: "gold",
              own: false,
            },
          ]}
          selectedId="me"
          onSelect={noop}
          onPartners={noop}
        />
      </>,
    ),
  ),
  "together-partner": partner(),
  "together-partner-failed": partner({ failed: true, tone: "gold" }),
  "together-partner-private": partner({
    tone: "success",
    editable: false,
    snapshot: {
      ...SHARED,
      grants: [],
      athletes: [],
      previous: {},
      progress: [
        {
          userId: "mia",
          revision: 5,
          exercises: [
            { planExerciseId: "squat", completedSets: 3, skipped: false },
            { planExerciseId: "rdl", completedSets: 0, skipped: true },
          ],
        },
      ],
    },
  }),
  "together-partner-one-phone": partner({
    tone: "gold",
    onePhone: { reps: { squat: "8" }, note: "Mia’s numbers are up to date." },
  }),

  "together-partners": partners({}),
  "together-partners-empty": partners({
    friends: [],
    requests: [],
    offers: [],
    error: NOTICE,
  }),
  "together-partners-loading": partners({
    friends: [],
    requests: [],
    offers: [],
    loading: true,
  }),
  "together-partners-add": partners({ tab: "Add", qr }),
  "together-partners-add-find": partners({
    tab: "Add",
    codeReady: false,
    finding: true,
    code: "K7",
    query: "Mia",
    results: [mia],
    notice: "Request sent.",
  }),
  "together-partners-person": partners({
    selected: mia,
    onePhone: {
      muted: null,
      numbers: {
        person: mia,
        allowed: true,
        allowedSince: "2026-12-01",
        sharesWithMe: true,
      },
      busy: false,
      notice: NOTICE,
      onMute: noop,
      onNumbers: noop,
    },
  }),
  "together-partners-report": partners({ selected: mia, reporting: true }),
  "together-partners-offer": partners({
    selectedOffer: {
      id: "offer",
      senderId: "mia",
      recipientId: "me",
      plan: SHARED.athletePlans.mia as never,
      createdAt: "2026-10-01",
      revoked: false,
    },
  }),

  "together-pick-workout": scene(() => (
    <TogetherPickWorkoutPresenter
      today={[{ id: "l", name: "Lower Body B", meta: "3 exercises" }]}
      others={WORKOUTS}
      selectedId="push"
      onSelect={noop}
      onCreate={noop}
      onBack={noop}
    />
  )),
  "together-pick-workout-loading": scene(() => (
    <TogetherPickWorkoutPresenter
      today={[]}
      others={[]}
      selectedId={null}
      loading
      onSelect={noop}
      onCreate={noop}
      onBack={noop}
    />
  )),
  "together-start": startSession("local"),
  "together-start-online": startSession("online", { notice: NOTICE }),
  "together-start-one-phone": startSession("local", {
    selected: true,
    busy: true,
  }),
  "together-start-sheet": startSheet(),
  "together-start-sheet-wifi": startSheet({ wifiOff: true, notice: NOTICE }),
  "together-start-sheet-picked": startSheet({
    connection: "online",
    picked: {
      workoutName: "Lower Body B",
      nearbyAvailable: true,
      onePhone: { selected: true, onSelect: noop },
      onChoosePartners: noop,
    },
  }),

  "together-settings": settings({
    live: { title: "Mia’s session", state: SHARING, onChange: noop },
  }),
  "together-settings-loading": settings({
    discoverable: null,
    partnersCount: null,
    blockedCount: null,
    notice: NOTICE,
    onePhone: (
      <OnePhoneSettingsSection
        partnersCanLogForMe={null}
        numbersShared={0}
        partnersCount={0}
        mutedCount={0}
        busy
        notice={NOTICE}
        onPartnersCanLog={noop}
        onPreviousNumbers={noop}
        onMuted={noop}
      />
    ),
  }),
  "together-sharing": sharing(),
  "together-sharing-refused": sharing({
    state: { ...SHARING, refused: { key: "logging", wanted: true } },
  }),
  "together-sharing-alone": sharing({
    state: sharingState({ numbers: true, logging: true, previous: {} }, []),
  }),
  "together-blocked": scene(() => (
    <TogetherBlockedPresenter
      people={[{ userId: "x", name: "Alex Morgan" }]}
      notice={NOTICE}
      onUnblock={noop}
      onBack={noop}
    />
  )),
  "together-blocked-empty": scene(() => (
    <TogetherBlockedPresenter people={[]} onUnblock={noop} onBack={noop} />
  )),
  "together-leave-guest": scene(() => (
    <TogetherLeaveSheet
      visible
      role="guest"
      hostName="Mia"
      others={["Tom"]}
      loggedSets={4}
      unsent={{ count: 2, names: ["Tom"] }}
      onStay={noop}
      onConfirm={noop}
    />
  )),
  "together-leave-host": scene(() => (
    <TogetherLeaveSheet
      visible
      role="host"
      others={["Mia", "Tom"]}
      loggedSets={0}
      busy
      onStay={noop}
      onConfirm={noop}
    />
  )),
  "together-finish": scene(() => (
    <TogetherFinishChoicePresenter
      visible
      onCancel={noop}
      onFinishAll={noop}
      onFinishOwn={noop}
    />
  )),
  "together-recovery": recovery({ review: REVIEW, error: NOTICE }),
  "together-recovery-saved": recovery({
    review: { ...REVIEW, status: "saved" } as TogetherWorkoutReview,
  }),
  "together-recovery-unread": recovery({ available: false, busy: true }),
  "together-admission": scene(() =>
    page(
      <TogetherAdmissionRecoveryPresenter
        canContinuePersonally
        busy={false}
        error={NOTICE}
        onContinuePersonally={noop}
        onRetry={noop}
        onBack={noop}
        onDiscard={noop}
      />,
    ),
  ),

  "one-phone-pick": pick({
    selected: CONTACTS.slice(0, 3),
    notice: NOTICE,
    toast: { kind: "sent", message: "Request sent to Alex" },
  }),
  "one-phone-pick-offline": pick({
    offline: true,
    toast: { kind: "accepted", message: "Alex is a training partner now" },
  }),
  "one-phone-pick-empty": pick({ contacts: [], invited: [], empty: true }),
  "one-phone-add": scene(() => (
    <AddPartnerSheet
      visible
      qr={qr}
      notice={NOTICE}
      onScan={noop}
      onShareLink={noop}
      onClose={noop}
    />
  )),
  "one-phone-hand-over-1": handOver("info", 1),
  "one-phone-hand-over-2": handOver("success", 2),
  "one-phone-hand-over-3": handOver("gold", 3),
  "one-phone-rating": scene(() => (
    <WorkoutRatingPresenter
      initialRating={8}
      onSubmit={noop}
      onBack={noop}
      onePhone={{
        badge: (
          <RatingBadge
            name="Inés Marco"
            first="Inés"
            avatarUrl={null}
            tone="gold"
          />
        ),
        hideNotes: true,
        onSkip: noop,
      }}
    />
  )),
  "one-phone-saved": savedSummary([
    sent(mia, {}),
    sent(tom, { status: "saved" }),
    sent(ines, { status: "expired" }),
  ]),
  "one-phone-saved-offline": savedSummary(
    [
      sent(mia, { status: "unsent" }),
      sent(tom, { status: "not_saved", declined: true }),
    ],
    true,
  ),
  "one-phone-numbers": scene(() => (
    <PreviousNumbersPresenter
      busy={false}
      notice={NOTICE}
      rows={[
        {
          person: mia,
          allowed: true,
          allowedSince: "2026-12-01T10:00:00Z",
          sharesWithMe: true,
        },
        {
          person: tom,
          allowed: false,
          allowedSince: null,
          sharesWithMe: false,
        },
      ]}
      onChange={noop}
      onBack={noop}
    />
  )),
  "one-phone-muted": scene(() => (
    <MutedPartnersPresenter
      busy={false}
      rows={[{ person: tom, mutedSince: "2026-12-01T10:00:00Z" }]}
      onUnmute={noop}
      onBack={noop}
    />
  )),
  "one-phone-muted-empty": scene(() => (
    <MutedPartnersPresenter
      busy={false}
      rows={[]}
      onUnmute={noop}
      onBack={noop}
    />
  )),
  "one-phone-request": scene(() => (
    <PartnerRequestSheet
      offer={{
        requestId: "r",
        name: "Mia Osei",
        avatarUrl: null,
        justNow: true,
      }}
      busy={false}
      failed
      onAccept={noop}
      onNotNow={noop}
    />
  )),
  "one-phone-home-waiting": scene(() =>
    page(
      <HomeWaitingWorkouts
        waiting={WAITING}
        now={NOW}
        onOpen={noop}
        onTogether={noop}
      />,
    ),
  ),

  "sent-review": scene(() => <Review invalid notice={NOTICE} />),
  "sent-review-hard": scene(() => <Review effort={9} />),
  "sent-review-ended": scene(() => (
    <Review
      effort={null}
      over={{
        canSave: false,
        expiresAt: new Date(NOW + 3_600_000).toISOString(),
      }}
    />
  )),
  "sent-effort-2": effort(2),
  "sent-effort-4": effort(4),
  "sent-effort-6": effort(6),
  "sent-effort-8": effort(8),
  "sent-effort-10": effort(10),
  "sent-overlap": scene(() => (
    <OverlapSheet
      visible
      overlap={{
        historyId: "h",
        name: "Push A",
        startedAt: new Date(NOW - 7_200_000).toISOString(),
        completedAt: new Date(NOW - 3_600_000).toISOString(),
        exerciseCount: 4,
        volumeKg: 2400,
      }}
      unit="kg"
      busy={false}
      onSave={noop}
      onDecline={noop}
      onClose={noop}
    />
  )),
  "sent-decline": scene(() => (
    <DeclineSheet
      visible
      senderName={bradley.displayName}
      busy={false}
      onDecline={noop}
      onClose={noop}
    />
  )),
  "sent-offer": scene(() => (
    <PreviousNumbersOffer
      senderName={bradley.displayName}
      busy={false}
      notice={NOTICE}
      onShow={noop}
      onNotNow={noop}
    />
  )),
  "sent-saved": scene(() => (
    <SavedResult workoutName="Lower Body B" onDone={noop} />
  )),
  "sent-not-saved": scene(() => (
    <NotSavedResult
      workoutName="Lower Body B"
      senderName={bradley.displayName}
      onDone={noop}
    />
  )),
  "sent-removed": scene(() => (
    <RemovedResult
      workoutName="Lower Body B"
      senderName={bradley.displayName}
      onDone={noop}
    />
  )),
};
