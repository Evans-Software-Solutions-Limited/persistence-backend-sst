import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useGetClientBodyTrend } from "@/ui/hooks/useGetClientBodyTrend";
import { useGetClientDetail } from "@/ui/hooks/useGetClientDetail";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useAssignProgramSheet } from "@/state/assign-program-sheet";
import { useAssignWorkoutSheet } from "@/state/assign-workout-sheet";
import { useAssignGoalSheet } from "@/state/assign-goal-sheet";
import { useCoachNoteSheet } from "@/state/coach-note-sheet";
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { useSwapWorkoutSheet } from "@/state/swap-workout-sheet";
import {
  initialFromCalorieHit,
  useEditNutritionTargetsSheet,
} from "@/state/edit-nutrition-targets-sheet";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import {
  ClientDetailPresenter,
  initialsOf,
} from "@/ui/presenters/coach/ClientDetailPresenter";
import type { ActiveProgramme, BodyTrendPoint } from "@/domain/models/progress";
import type { TrendData } from "@/ui/presenters/BodyTrendPresenter";
import {
  preferredVolumeUnit,
  weightInUnit,
  type WeightUnit,
} from "@/shared/utils";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import { View } from "@tamagui/core";
import {
  CLIENT_TAB_LABELS,
  ClientTabStrip,
  isClientTab,
  type ClientTab,
} from "@/ui/presenters/coachForms/ClientTabStrip";
import { InDevelopment } from "@/ui/presenters/coachForms/kit";
import { ClientCheckInsContainer } from "@/ui/containers/ClientCheckInsContainer";
import { ClientResourcesContainer } from "@/ui/containers/coachResources/ClientResourcesContainer";
import { ClientSettingsContainer } from "@/ui/containers/coachClients/ClientSettingsContainer";
import { firstName } from "@/domain/services/coachClientProfiles.service";
import { ClientNutritionContainer } from "@/ui/containers/coachMealPlans/ClientNutritionContainer";
import { ThisWeekBandPresenter } from "@/ui/presenters/coach/AdherencePresenters";
import { ClientPhotosContainer } from "@/ui/containers/coachPhotos/ClientPhotosContainer";
import { CLIENT_THREAD_PREFIX } from "@/application/notifications/chatPushRoute";
import { ClientMusclesContainer } from "@/ui/containers/coachTraining/ClientMusclesContainer";
import { ScheduleSheetContainer } from "@/ui/containers/coachCalendar/ScheduleSheetContainer";
import { ClientProgrammesContainer } from "@/ui/containers/coachClients/ClientProgrammesContainer";
import {
  ClientTrainingContainer,
  useOverviewSectionSlots,
} from "@/ui/containers/coachClients/ClientSectionsContainers";

/** PER-129: placeholder tabs whose feature has its own ticket. */
const TAB_TICKETS: Partial<Record<ClientTab, string>> = {};

/**
 * Build the <BodyTrendPresenter> props from a trend series — the same
 * series/delta shaping YouContainer does for the athlete's own trend, minus
 * the HealthKit merge (the coach reads the client's SERVER data only; the
 * client's device is what pushes HealthKit readings up).
 */
export function buildClientBodyTrend(
  pts: BodyTrendPoint[],
  /** The viewing coach's display preference (PER-98) — values are stored in
   * kg and converted here, exactly as YouContainer does for the athlete. */
  weightUnit: WeightUnit = "kg",
): {
  weight: TrendData & { unit: "kg" | "lb" };
  bodyFat: TrendData;
} {
  const weightSeries = pts
    .map((p) => p.weightKg)
    .filter((w): w is number => w != null);
  const fatSeries = pts
    .map((p) => p.bodyFat)
    .filter((f): f is number => f != null);
  const delta = (s: number[]) => (s.length > 1 ? s[s.length - 1] - s[0] : 0);
  const lastWeightKg = weightSeries[weightSeries.length - 1];
  return {
    weight: {
      current:
        lastWeightKg != null ? weightInUnit(lastWeightKg, weightUnit) : null,
      delta: weightInUnit(delta(weightSeries), weightUnit),
      // The sparkline only needs the series' shape, so it stays in kg.
      series: weightSeries,
      unit: weightUnit,
    },
    bodyFat: {
      current: fatSeries[fatSeries.length - 1] ?? null,
      delta: delta(fatSeries),
      series: fatSeries,
    },
  };
}

/**
 * <ClientDetailContainer> — the full Client Detail screen (M8 Coach Phase 5).
 * Fetches THREE things and composes them into the single-scroll presenter:
 *   1. the aggregate (`useGetClientDetail`, cache-first),
 *   2. the client's body trend (`useGetClientBodyTrend`, #146),
 *   3. the client's active programme (`getClientActiveProgramme`, #166).
 * The aggregate deliberately does NOT fold in the programme (avoid churn); the
 * container fetches it directly, refreshing all three on re-focus + after an
 * assign / weight-log / sheet submit.
 */
/** "09:14" for an ISO time, on the phone's clock. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function ClientDetailContainer() {
  const router = useRouter();
  const {
    id,
    name,
    tab: tabParam,
  } = useLocalSearchParams<{ id: string; name?: string; tab?: string }>();
  // PER-129: the C3 tab strip. Overview is the single-scroll content below.
  const [tab, setTab] = useState<ClientTab>(
    // Messages opens its own screen (PER-136), so it's never the open tab.
    isClientTab(tabParam) && tabParam !== "messages" ? tabParam : "overview",
  );
  const [tabRefreshKey, setTabRefreshKey] = useState(0);
  // PER-144 part 2: the C4c schedule sheet, from the header button.
  const [scheduling, setScheduling] = useState(false);
  // PER-159: bumped by every refresh path (pull, re-focus, a sheet's save)
  // so the Overview / Training sections read again.
  const [sectionsRefreshKey, setSectionsRefreshKey] = useState(0);
  const detail = useGetClientDetail(id);
  const trend = useGetClientBodyTrend(id);
  const { api, netInfo, storage } = useAdapters();
  const { session } = useAuth();
  const online = useOnlineStatus();
  const openAssignProgram = useAssignProgramSheet((s) => s.openForClient);
  const openAssignWorkout = useAssignWorkoutSheet((s) => s.openSheet);
  const openAssignGoalCreate = useAssignGoalSheet((s) => s.openForCreate);
  const openAssignGoalEdit = useAssignGoalSheet((s) => s.openForEdit);
  const openEditTargets = useEditNutritionTargetsSheet((s) => s.openSheet);
  const openNoteCreate = useCoachNoteSheet((s) => s.openForCreate);
  const openNoteEdit = useCoachNoteSheet((s) => s.openForEdit);
  const openSendBrief = useSendBriefSheet((s) => s.openSheet);
  const openSwap = useSwapWorkoutSheet((s) => s.openSheet);

  // The client's live programme for the ProgrammeCard + LiveSessionCTA
  // (specs/19-programs AC 4.5). Fetched directly (no cached-resource hook — a
  // single derived read per screen visit); refreshed on re-focus + after an
  // assign.
  const [activeProgramme, setActiveProgramme] =
    useState<ActiveProgramme | null>(null);
  const loadProgramme = useCallback(async () => {
    if (!id) return;
    const result = await api.getClientActiveProgramme(id);
    if (result.ok) setActiveProgramme(result.value);
  }, [api, id]);
  useEffect(() => {
    void loadProgramme();
  }, [loadProgramme]);

  // The client's OPEN assignments for the M18 Upcoming-sessions surface. Same
  // direct-read-per-visit posture as the programme above; refreshed on focus +
  // after a swap.
  const [assignments, setAssignments] = useState<CoachClientAssignment[]>([]);
  const loadAssignments = useCallback(async () => {
    if (!id) return;
    const result = await api.getClientWorkoutAssignments(id);
    if (result.ok) setAssignments(result.value);
  }, [api, id]);
  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  // Refresh on re-focus (returning from Log weight / Manage habits) — skip the
  // initial focus, which coincides with the hooks' own mount fetches.
  const firstFocus = useRef(true);
  const refreshDetail = detail.refresh;
  const refreshTrend = trend.refresh;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refreshDetail();
      void refreshTrend();
      void loadProgramme();
      void loadAssignments();
      setSectionsRefreshKey((k) => k + 1);
    }, [refreshDetail, refreshTrend, loadProgramme, loadAssignments]),
  );

  const refreshAll = useCallback(() => {
    void refreshDetail();
    void refreshTrend();
    void loadProgramme();
    void loadAssignments();
    setSectionsRefreshKey((k) => k + 1);
  }, [refreshDetail, refreshTrend, loadProgramme, loadAssignments]);

  // The coach's own weight-display preference (PER-98): the client's weights
  // are shown in the unit the viewer chose, like every athlete surface.
  const weightUnit: WeightUnit =
    useProfilePage().payload?.profile.weightUnit ?? "kg";
  const bodyTrend = useMemo(
    () => buildClientBodyTrend(trend.data ?? [], weightUnit),
    [trend.data, weightUnit],
  );

  // PER-159: Last 7 days, Latest check-in and Photos on the Overview.
  const overviewSlots = useOverviewSectionSlots({
    clientId: id ?? "",
    clientName: detail.data?.client.name ?? name ?? null,
    weightUnit,
    onOpenTab: setTab,
    refreshKey: sectionsRefreshKey,
  });

  // AI Client Summary (M8 Coach Phase 6, design.md § Module g). ONLINE-ONLY —
  // a direct adapter call, never the sync queue (mirrors Snap AI). The server
  // caps it at one auto-gen + one manual refresh per client per day; after
  // either, we refresh the aggregate so the card renders the cached row.
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const generateSummary = useCallback(
    async (manual: boolean) => {
      if (!id) return;
      setIsGeneratingSummary(true);
      try {
        // Ownership/entitlement/ceiling are all server-enforced; a 402/429/503
        // just leaves the card on its modules-a–f fallback (design.md §
        // Failure fallback), so we don't branch on the result here.
        await api.generateClientAiSummary(id, manual);
      } finally {
        setIsGeneratingSummary(false);
        void refreshDetail();
      }
    },
    [api, id, refreshDetail],
  );

  // Lazy trigger — fire ONCE per screen visit when the concluded day has no
  // cached summary and we're online (design.md: "generated the first time the
  // coach opens that client on/after the day rolls over"). The ref guards
  // against a re-fire when a failed generation leaves summary still null.
  const autoFiredSummary = useRef(false);
  useEffect(() => {
    autoFiredSummary.current = false;
  }, [id]);
  useEffect(() => {
    if (autoFiredSummary.current) return;
    if (!detail.data || detail.data.aiSummary.summary != null || !online)
      return;
    // `online` starts optimistically true and settles from netInfo within a
    // tick, so confirm connectivity authoritatively before spending — a
    // truly-offline open must never fire (design.md: offline shows cached, no
    // generation). On a confirmed-offline read we release the guard so a later
    // reconnect (online flips true → effect re-runs) can still fire once.
    autoFiredSummary.current = true;
    void (async () => {
      if (!(await netInfo.isConnected())) {
        autoFiredSummary.current = false;
        return;
      }
      await generateSummary(false);
    })();
  }, [detail.data, online, generateSummary, netInfo]);

  const onRegenerateSummary = useCallback(() => {
    void generateSummary(true);
  }, [generateSummary]);

  const onLogWeight = useCallback(() => {
    if (!id) return;
    router.push({
      pathname: "/(app)/clients/[id]/log-weight",
      params: { id, ...(name ? { name } : {}) },
    } as never);
  }, [router, id, name]);

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  // Remove client (spec 25 coach↔client offboarding AC-4.1). The header kebab
  // is the only item on the menu today, so it goes straight to the
  // destructive confirm rather than an intermediate action-sheet step —
  // mirrors ExerciseListContainer's long-press-delete pattern (this app has
  // no dedicated action-sheet primitive). A ref guards against a double-tap
  // opening two Alerts (and firing two DELETEs) — Alert presentation is
  // async, so a state-based guard would still race the second tap in.
  const isRemovingClientRef = useRef(false);
  const onRemoveClient = useCallback(() => {
    if (!id || isRemovingClientRef.current) return;
    const clientLabel = detail.data?.client.name ?? name ?? "this client";
    isRemovingClientRef.current = true;
    Alert.alert(
      `Remove ${clientLabel}?`,
      "Their assigned workouts and programmes will be removed and you'll no longer see their data. Any habits and goals you set stay with them. This frees a client seat.",
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () => {
            isRemovingClientRef.current = false;
          },
        },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              const result = await api.removeClient(id);
              if (!result.ok) {
                Alert.alert("Couldn't remove client", result.error.message, [
                  { text: "OK" },
                ]);
                return;
              }
              // Force the roster + this client's detail cache stale so they
              // don't resurface from a stale read (the Clients screen
              // re-fetches on its next focus).
              const userId = session?.userId;
              if (userId) {
                storage.invalidateTrainerClients(userId);
                storage.invalidateClientDetail(userId, id);
              }
              onBack();
            } finally {
              isRemovingClientRef.current = false;
            }
          },
        },
      ],
      // Android tap-outside / hardware-back fires neither button's onPress;
      // reset the guard here too or the kebab stays dead until remount.
      {
        cancelable: true,
        onDismiss: () => {
          isRemovingClientRef.current = false;
        },
      },
    );
  }, [id, api, storage, session, detail.data, name, onBack]);

  const onManageHabits = useCallback(() => {
    if (!id) return;
    router.push({
      pathname: "/(app)/clients/[id]/habits",
      params: { id, ...(name ? { name } : {}) },
    } as never);
  }, [router, id, name]);

  const onOpenProgramme = useCallback(() => {
    if (!activeProgramme) return;
    router.push(`/(app)/programs/${activeProgramme.programId}` as never);
  }, [router, activeProgramme]);

  const onAssignProgramme = useCallback(() => {
    if (!id) return;
    openAssignProgram(id, () => void loadProgramme());
  }, [id, openAssignProgram, loadProgramme]);

  const onAssignWorkout = useCallback(() => {
    if (!id) return;
    openAssignWorkout(id, refreshAll);
  }, [id, openAssignWorkout, refreshAll]);

  const onEditTargets = useCallback(() => {
    if (!id) return;
    const client = detail.data?.client;
    openEditTargets(
      id,
      initialFromCalorieHit(
        detail.data?.calorieHit ?? null,
        client
          ? { ageYears: client.ageYears, heightCm: client.heightCm }
          : null,
      ),
      refreshAll,
      // Device-QA follow-up: the water field follows the CLIENT's own
      // preferred unit (default litres; imperial → cups), not the coach's.
      preferredVolumeUnit(client?.preferredUnits),
      // PER-98: the calculator's weight field is typed in the coach's unit.
      weightUnit,
    );
  }, [id, openEditTargets, detail.data, refreshAll, weightUnit]);

  const onAssignGoal = useCallback(() => {
    if (!id) return;
    openAssignGoalCreate(id, refreshAll);
  }, [id, openAssignGoalCreate, refreshAll]);

  const onEditGoal = useCallback(() => {
    const goal = detail.data?.goal;
    if (!id || !goal) return;
    openAssignGoalEdit(
      id,
      {
        goalId: goal.id,
        title: goal.title,
        targetDate: goal.targetDate,
      },
      refreshAll,
    );
  }, [id, detail.data, openAssignGoalEdit, refreshAll]);

  const onSendBrief = useCallback(() => {
    if (!id) return;
    openSendBrief(id, name);
  }, [id, openSendBrief, name]);

  const onSwapWorkout = useCallback(
    (assignment: CoachClientAssignment) => {
      if (!id) return;
      openSwap(id, assignment.assignmentId, assignment.name, refreshAll);
    },
    [id, openSwap, refreshAll],
  );

  // M18 Start-live: open the athlete active-session UI on the COACH's device in
  // withClient mode, seeded from the assignment's workout. The client ref is
  // carried as route params → ActiveSessionContainer promotes it onto the
  // useActiveWorkout pointer on start (banner + on-behalf record routing).
  const onStartSession = useCallback(
    (assignment: Pick<CoachClientAssignment, "workoutId">) => {
      if (!id) return;
      const clientInitials =
        detail.data?.client.initials ?? (name ? initialsOf(name) : "?");
      router.push({
        pathname: "/(app)/session",
        params: {
          workoutId: assignment.workoutId,
          clientId: id,
          clientName: name ?? "",
          clientInitials,
        },
      } as never);
    },
    [id, name, detail.data, router],
  );

  // PER-136 (C3.6b): the header message button and the Messages tab open
  // the conversation with this client, back to the client.
  const onMessage = useCallback(() => {
    if (!id) return;
    router.push({
      pathname: "/(app)/chat/[channelId]",
      params: {
        channelId: `${CLIENT_THREAD_PREFIX}${id}`,
        back: detail.data?.client.name ?? name ?? "Client",
        from: "client",
      },
    } as never);
  }, [id, name, detail.data, router]);

  const onAddNote = useCallback(() => {
    if (!id) return;
    openNoteCreate(id, refreshAll);
  }, [id, openNoteCreate, refreshAll]);

  const onEditNote = useCallback(
    (note: ClientDetail["notes"][number]) => {
      if (!id) return;
      openNoteEdit(id, { noteId: note.id, content: note.content }, refreshAll);
    },
    [id, openNoteEdit, refreshAll],
  );

  // PER-127: offline, the This week band says when its figures were read.
  const syncedAt =
    !online && id && session?.userId
      ? storage.getClientDetailAge(session.userId, id)
      : null;
  const thisWeekOffline = syncedAt
    ? `Offline · as of ${clockOf(syncedAt)}`
    : null;

  const page = (
    <ClientDetailPresenter
      detail={detail.data}
      clientName={name ?? null}
      bodyTrend={bodyTrend}
      weightUnit={weightUnit}
      activeProgramme={activeProgramme}
      assignments={assignments}
      isLoading={
        detail.data === null && (detail.isRefreshing || trend.isLoading)
      }
      isRefreshing={detail.isRefreshing}
      error={detail.error}
      onRefresh={() => {
        refreshAll();
        setTabRefreshKey((k) => k + 1);
      }}
      onBack={onBack}
      onLogWeight={onLogWeight}
      onManageHabits={onManageHabits}
      onAssignWorkout={onAssignWorkout}
      onEditTargets={onEditTargets}
      onAssignGoal={onAssignGoal}
      onSendBrief={onSendBrief}
      onSwapWorkout={onSwapWorkout}
      onStartSession={onStartSession}
      onEditGoal={onEditGoal}
      onOpenProgramme={onOpenProgramme}
      onAssignProgramme={onAssignProgramme}
      onAddNote={onAddNote}
      onEditNote={onEditNote}
      isGeneratingSummary={isGeneratingSummary}
      online={online}
      onRegenerateSummary={onRegenerateSummary}
      onRemoveClient={onRemoveClient}
      onMessage={onMessage}
      onOpenTab={setTab}
      overviewSlots={{
        ...(id
          ? {
              // PER-142: Worked map, muscles hit, "+N more", PRs carousel.
              muscles: (
                <ClientMusclesContainer
                  clientId={id}
                  clientName={detail.data?.client.name ?? name ?? null}
                  place="overview"
                  refreshKey={tabRefreshKey}
                  onOpenTraining={() => setTab("training")}
                />
              ),
              // PER-127 (C10m): per tracked area, from the cached detail.
              thisWeek: detail.data ? (
                <ThisWeekBandPresenter
                  last7Days={detail.data.last7Days}
                  offlineLine={thisWeekOffline}
                  onOpenSettings={() => setTab("settings")}
                />
              ) : undefined,
            }
          : {}),
        // PER-159: Last 7 days, Latest check-in and Photos.
        ...overviewSlots,
      }}
      tabStrip={
        <ClientTabStrip
          active={tab}
          onChange={(next) => {
            // Habits already has its own screen (18-habit-setup).
            if (next === "habits") onManageHabits();
            else if (next === "messages") onMessage();
            else setTab(next);
          }}
        />
      }
      tabBody={
        tab === "overview" || !id ? null : tab === "check-ins" ? (
          <ClientCheckInsContainer
            clientId={id}
            clientName={detail.data?.client.name ?? name ?? null}
            refreshKey={tabRefreshKey}
          />
        ) : tab === "resources" ? (
          <ClientResourcesContainer
            clientId={id}
            clientName={detail.data?.client.name ?? name ?? null}
            refreshKey={tabRefreshKey}
          />
        ) : tab === "settings" ? (
          <ClientSettingsContainer
            clientId={id}
            clientFirst={firstName(detail.data?.client.name ?? name ?? "")}
            refreshKey={tabRefreshKey}
            ending={false}
            onEndCoaching={onRemoveClient}
          />
        ) : tab === "nutrition" ? (
          <ClientNutritionContainer
            key={`${id}-${tabRefreshKey}`}
            clientId={id}
            clientName={detail.data?.client.name ?? name ?? null}
          />
        ) : tab === "photos" ? (
          <ClientPhotosContainer
            clientId={id}
            clientName={detail.data?.client.name ?? name ?? null}
            refreshKey={tabRefreshKey}
          />
        ) : tab === "training" ? (
          // PER-151: the C3.1 frame; PER-159 fills Last 7 days, Records and
          // Coach changes; PER-142 fills muscles; PER-140 programmes.
          <ClientTrainingContainer
            clientId={id}
            clientName={detail.data?.client.name ?? name ?? null}
            activeProgramme={activeProgramme}
            prs={detail.data?.prs ?? null}
            prsError={detail.error}
            onRetryRecords={() => void refreshDetail()}
            weightUnit={weightUnit}
            refreshKey={sectionsRefreshKey}
            muscles={
              // PER-142: Worked / Strength · 4 weeks, muscles hit, PRs.
              <ClientMusclesContainer
                clientId={id}
                clientName={detail.data?.client.name ?? name ?? null}
                place="training"
                refreshKey={tabRefreshKey}
              />
            }
            programmes={
              // PER-140: programmes in order with Next, single workouts.
              <ClientProgrammesContainer
                clientId={id}
                activeProgramme={activeProgramme}
                refreshKey={tabRefreshKey}
                onAssignProgramme={() =>
                  openAssignProgram(id, () => {
                    refreshAll();
                    setTabRefreshKey((k) => k + 1);
                  })
                }
                onAssignWorkout={() =>
                  openAssignWorkout(id, () => {
                    refreshAll();
                    setTabRefreshKey((k) => k + 1);
                  })
                }
                onStartSession={(workoutId) => onStartSession({ workoutId })}
              />
            }
          />
        ) : (
          <View paddingHorizontal={20}>
            <InDevelopment
              title={CLIENT_TAB_LABELS[tab]}
              ticket={TAB_TICKETS[tab]}
              testID={`client-tab-placeholder-${tab}`}
            />
          </View>
        )
      }
      onSchedule={id ? () => setScheduling(true) : undefined}
    />
  );
  if (!scheduling || !id) return page;
  // PER-144 part 2 (C4c): book a session with this client only.
  return (
    <>
      {page}
      <ScheduleSheetContainer
        target={{
          mode: "create",
          client: { id, name: detail.data?.client.name ?? name ?? "Client" },
        }}
        onClose={() => setScheduling(false)}
        onSaved={(message) => {
          setScheduling(false);
          Alert.alert(message);
        }}
      />
    </>
  );
}
