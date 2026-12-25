import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import { useSendBriefSheet } from "@/state/send-brief-sheet";
import { useCoachNoteSheet } from "@/state/coach-note-sheet";
import { useSwapWorkoutSheet } from "@/state/swap-workout-sheet";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import {
  initialFromCalorieHit,
  useEditNutritionTargetsSheet,
} from "@/state/edit-nutrition-targets-sheet";
import {
  ClientDetailPresenter,
  initialsOf,
} from "@/ui/presenters/coach/ClientDetailPresenter";
import type { ActiveProgramme } from "@/domain/models/progress";
import { preferredVolumeUnit, type WeightUnit } from "@/shared/utils";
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
import { useOpenClientWorkout } from "@/ui/hooks/useOpenClientWorkout";
import { ClientProgrammesContainer } from "@/ui/containers/coachClients/ClientProgrammesContainer";
import { useWeeklySummaryView } from "@/ui/containers/coachClients/ClientWeeklySummaryContainer";
import { ClientWeeklySummaryPresenter } from "@/ui/presenters/coach/ClientWeeklySummaryPresenter";
import { firstNameOf } from "@/ui/containers/coachPhotos/coachPhotoViews";
import {
  planLine,
  weightView,
} from "@/domain/services/coachClientOverview.service";
import { useCoachClientPlans } from "@/ui/hooks/useCoachClientPlans";
import {
  ClientTrainingContainer,
  useOverviewSectionSlots,
} from "@/ui/containers/coachClients/ClientSectionsContainers";
import {
  ClientBodyContainer,
  ClientNotesContainer,
} from "@/ui/containers/coachClients/ClientBodyNotesContainers";
import { ClientNotesActions } from "@/ui/presenters/coach/ClientNotesTabPresenter";
import type { CoachNoteEntry } from "@/domain/models/coachClientNotes";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useCoachFormResponses } from "@/ui/hooks/useCoachForms";
import {
  checkInsToReview,
  clientHeaderView,
} from "@/domain/services/coachClientHeader.service";
import { ClientHabitsContainer } from "@/ui/containers/coachClients/ClientHabitsContainer";
import { useClientSettings } from "@/ui/hooks/useCoachClientProfiles";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { useT } from "@/ui/hooks/useT";

/** PER-129: placeholder tabs whose feature has its own ticket. */
const TAB_TICKETS: Partial<Record<ClientTab, string>> = {};

/** "09:14" for an ISO time, on the phone's clock. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * <ClientDetailContainer> — the full Client Detail screen (M8 Coach Phase 5).
 * Composes the aggregate (`useGetClientDetail`, cache-first), the client's
 * body trend (the Overview's Weight row), the active programme
 * (`getClientActiveProgramme`), the client's programmes (the plan line's
 * "2 plans", PER-190) and the AI weekly summary into the single-scroll
 * presenter, refreshing them on re-focus and after a sheet's save.
 */
export function ClientDetailContainer({
  bottomBar,
}: {
  /** PER-185: the coach tab bar, drawn under any sheet this screen opens. */
  bottomBar?: ReactNode;
} = {}) {
  const t = useT();
  const router = useRouter();
  const leaveAfterSave = useLeaveAfterSave();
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
  // PER-213: a refused notes read (coaching ended) hides the pinned buttons.
  const [notesRefused, setNotesRefused] = useState(false);
  // PER-144 part 2: the C4c schedule sheet, from the header button.
  const [scheduling, setScheduling] = useState(false);
  // PER-159: bumped by every refresh path (pull, re-focus, a sheet's save)
  // so the Overview / Training sections read again.
  const [sectionsRefreshKey, setSectionsRefreshKey] = useState(0);
  const detail = useGetClientDetail(id);
  // The aggregate's name, else the route's, before the aggregate lands.
  const clientName = detail.data?.client.name ?? name ?? null;
  const trend = useGetClientBodyTrend(id);
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const online = useOnlineStatus();
  const openAssignProgram = useAssignProgramSheet((s) => s.openForClient);
  const openAssignWorkout = useAssignWorkoutSheet((s) => s.openSheet);
  const openAssignGoalCreate = useAssignGoalSheet((s) => s.openForCreate);
  const openAssignGoalEdit = useAssignGoalSheet((s) => s.openForEdit);
  const openNoteCreate = useCoachNoteSheet((s) => s.openForCreate);
  const openNoteEdit = useCoachNoteSheet((s) => s.openForEdit);
  const { openWorkout, openFinished } = useOpenClientWorkout();
  const openSwap = useSwapWorkoutSheet((s) => s.openSheet);
  const openEditTargets = useEditNutritionTargetsSheet((s) => s.openSheet);
  const openSendBrief = useSendBriefSheet((s) => s.openSheet);

  // The client's live programme for the plan line and the Training tab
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
      setSectionsRefreshKey((k) => k + 1);
    }, [refreshDetail, refreshTrend, loadProgramme]),
  );

  const refreshAll = useCallback(() => {
    void refreshDetail();
    void refreshTrend();
    void loadProgramme();
    setSectionsRefreshKey((k) => k + 1);
  }, [refreshDetail, refreshTrend, loadProgramme]);

  // The coach's own weight-display preference (PER-98): the client's weights
  // are shown in the unit the viewer chose, like every athlete surface.
  const weightUnit: WeightUnit =
    useProfilePage().payload?.profile.weightUnit ?? "kg";
  // PER-190 (C3c): the Weight row, in the coach's unit, against the goal.
  const goalTargetKg = detail.data?.goal?.weight.targetKg ?? null;
  const weight = useMemo(() => {
    void t; // Here and below: the text is in the language on screen.
    return weightView(trend.data ?? [], goalTargetKg, weightUnit);
  }, [trend.data, goalTargetKg, weightUnit, t]);
  // PER-190 (C3b): the plan line and its "2 plans".
  const plans = useCoachClientPlans(id ?? "", sectionsRefreshKey);
  const plan = useMemo(() => {
    void t;
    return planLine(activeProgramme, plans);
  }, [activeProgramme, plans, t]);
  // PER-128 / PER-190: the AI summary, read once for the section and to
  // tell the client's first week (C10n).
  const summary = useWeeklySummaryView(id ?? "", sectionsRefreshKey);

  // PER-189 (C3b): "active 2h ago" and "In person" come from this client's
  // roster row (cache-first, the Clients tab's read).
  const roster = useGetTrainerClients();
  const rosterRow = roster.data?.find((c) => c.id === id) ?? null;
  // PER-189 (C3b "Check-ins 1"): check-ins this coach hasn't reviewed. Read
  // from the cache only: the Overview's check-in section (and the Check-ins
  // tab) fetch it, and a review written to the cache clears the count.
  // No badge once the coach switches Check-ins off, whatever is cached
  // (the Overview's settings read fills the settings cache).
  const responses = useCoachFormResponses(id ?? "", { enabled: false });
  const settings = useClientSettings(id ?? "", { enabled: false });
  const toReview =
    settings.data?.features?.checkIns === false
      ? 0
      : checkInsToReview(responses.data);
  const header = useMemo(() => {
    void t;
    return clientHeaderView({
      ageYears: detail.data?.client.ageYears ?? null,
      heightCm: detail.data?.client.heightCm ?? null,
      trend: trend.data ?? [],
      fallbackWeightKg: detail.data?.goal?.weight.nowKg ?? null,
      unit: weightUnit,
      lastSeenAt: rosterRow?.lastSeenAt,
      thisWeek: detail.data?.thisWeek ?? null,
      programme: activeProgramme,
      delivery: rosterRow?.delivery,
      sharing: detail.data?.sharing,
      now: new Date(),
    });
  }, [detail.data, trend.data, weightUnit, rosterRow, activeProgramme, t]);

  // PER-159: Last 7 days, Latest check-in and Photos on the Overview.
  const overviewSlots = useOverviewSectionSlots({
    clientId: id ?? "",
    clientName,
    weightUnit,
    onOpenTab: setTab,
    refreshKey: sectionsRefreshKey,
    sharing: detail.data?.sharing ?? null,
  });

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  // Remove client (spec 25 coach↔client offboarding AC-4.1). The header More
  // is the only item on the menu today, so it goes straight to the
  // destructive confirm rather than an intermediate action-sheet step —
  // mirrors ExerciseListContainer's long-press-delete pattern (this app has
  // no dedicated action-sheet primitive). A ref guards against a double-tap
  // opening two Alerts (and firing two DELETEs) — Alert presentation is
  // async, so a state-based guard would still race the second tap in.
  const isRemovingClientRef = useRef(false);
  const onRemoveClient = useCallback(() => {
    if (!id || isRemovingClientRef.current) return;
    const clientLabel = clientName ?? t("coach:words.thisClient");
    isRemovingClientRef.current = true;
    Alert.alert(
      t("coach:remove.title", { name: clientLabel }),
      t("coach:remove.body"),
      [
        {
          text: t("cancel"),
          style: "cancel",
          onPress: () => {
            isRemovingClientRef.current = false;
          },
        },
        {
          text: t("coach:plans.removeConfirm"),
          style: "destructive",
          onPress: async () => {
            try {
              const result = await api.removeClient(id);
              if (!result.ok) {
                Alert.alert(t("coach:remove.failed"), result.error.message, [
                  { text: t("coach:words.ok") },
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
              leaveAfterSave(onBack);
            } finally {
              isRemovingClientRef.current = false;
            }
          },
        },
      ],
      // Android tap-outside / hardware-back fires neither button's onPress;
      // reset the guard here too or the More button stays dead until remount.
      {
        cancelable: true,
        onDismiss: () => {
          isRemovingClientRef.current = false;
        },
      },
    );
  }, [id, api, storage, session, clientName, onBack, leaveAfterSave, t]);

  const onManageHabits = useCallback(() => {
    if (!id) return;
    router.push({
      pathname: "/(app)/clients/[id]/habits",
      params: { id, ...(name ? { name } : {}) },
    } as never);
  }, [router, id, name]);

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

  // PER-190: Goals opens the client's goal to edit when this coach set it
  // (the server only lets the assigner edit: 403 `not_assigner`). A goal
  // the client set themselves, or none, opens a new one.
  const onAssignGoal = useCallback(() => {
    if (!id) return;
    const goal = detail.data?.goal;
    if (goal?.assignedByCoach) {
      openAssignGoalEdit(
        id,
        { goalId: goal.id, title: goal.title, targetDate: goal.targetDate },
        refreshAll,
      );
    } else openAssignGoalCreate(id, refreshAll);
  }, [id, detail.data, openAssignGoalEdit, openAssignGoalCreate, refreshAll]);

  // PER-190: the Weight row's "Log" opens Log weight for the client.
  const onLogWeight = useCallback(() => {
    if (!id) return;
    router.push({
      pathname: "/(app)/clients/[id]/log-weight",
      params: { id, ...(name ? { name } : {}) },
    } as never);
  }, [router, id, name]);

  // PER-214 (K3b → C5d): Quick edit of the client's Next workout.
  const onQuickEdit = useCallback(
    (next: { workoutId: string; workoutName: string }) => {
      if (id)
        openWorkout({
          clientId: id,
          clientName,
          workoutId: next.workoutId,
          workoutName: next.workoutName,
        });
    },
    [openWorkout, id, clientName],
  );
  // PER-262 (C14a): a programme's workout, a single one or a finished one.
  const onOpenWorkout = useCallback(
    (w: { workoutId: string; name: string }) => {
      if (id)
        openWorkout({
          clientId: id,
          clientName,
          workoutId: w.workoutId,
          workoutName: w.name,
        });
    },
    [openWorkout, id, clientName],
  );
  const onOpenSession = useCallback(
    (sessionId: string) => {
      if (id) openFinished({ clientId: id, clientName, sessionId });
    },
    [openFinished, id, clientName],
  );

  // PER-190: the Notes row (until the C3.8 Notes tab).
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

  const onSendBrief = useCallback(() => {
    if (!id) return;
    openSendBrief(id, name);
  }, [id, openSendBrief, name]);

  // PER-213 (C3.8b): the Notes tab. A private note opens the note sheet;
  // "Send brief" reads the timeline again once the brief is sent.
  const onEditPrivateNote = useCallback(
    (entry: CoachNoteEntry) => {
      if (!id) return;
      openNoteEdit(id, { noteId: entry.id, content: entry.text }, refreshAll);
    },
    [id, openNoteEdit, refreshAll],
  );
  const onNotesSendBrief = useCallback(() => {
    if (!id) return;
    openSendBrief(id, name, refreshAll);
  }, [id, openSendBrief, name, refreshAll]);

  // M18 Start-live: open the athlete active-session UI on the COACH's device in
  // withClient mode, seeded from the assignment's workout. The client ref is
  // carried as route params → ActiveSessionContainer promotes it onto the
  // useActiveWorkout pointer on start (banner + on-behalf record routing).
  const onStartSession = useCallback(
    (assignment: { workoutId: string }) => {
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
        back: clientName ?? t("coach:calendar.client"),
        from: "client",
      },
    } as never);
  }, [id, clientName, router, t]);

  // PER-127: offline, the This week band says when its figures were read.
  const syncedAt =
    !online && id && session?.userId
      ? storage.getClientDetailAge(session.userId, id)
      : null;
  const thisWeekOffline = syncedAt
    ? t("coach:clientPage.offlineAsOf", { time: clockOf(syncedAt) })
    : null;

  const page = (
    <ClientDetailPresenter
      detail={detail.data}
      clientName={name ?? null}
      activeProgramme={activeProgramme}
      planLine={plan}
      weight={weight}
      firstWeek={summary.view.kind === "firstWeek"}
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
      onAssignWorkout={onAssignWorkout}
      onEditTargets={onEditTargets}
      onAssignGoal={onAssignGoal}
      onLogWeight={onLogWeight}
      onAddNote={onAddNote}
      onEditNote={onEditNote}
      onSendBrief={onSendBrief}
      onAssignProgramme={onAssignProgramme}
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
                  clientName={clientName}
                  place="overview"
                  refreshKey={tabRefreshKey}
                  notShared={detail.data?.sharing?.workouts === false}
                  onOpenTraining={() => setTab("training")}
                />
              ),
              // PER-128: the AI weekly summary, made and cached on read.
              // PER-190: "Ask Sam" opens the message thread.
              aiSummary: (
                <ClientWeeklySummaryPresenter
                  place="overview"
                  view={summary.view}
                  clientFirst={firstNameOf(clientName)}
                  onRetry={summary.retry}
                  onAsk={onMessage}
                />
              ),
              // PER-127 (C10m): per tracked area, from the cached detail.
              thisWeek: detail.data ? (
                <ThisWeekBandPresenter
                  last7Days={detail.data.last7Days}
                  sharing={detail.data.sharing}
                  offlineLine={thisWeekOffline}
                  onOpenSettings={() => setTab("settings")}
                />
              ) : undefined,
            }
          : {}),
        // PER-159: Last 7 days, Latest check-in and Photos; PER-190 So far.
        ...overviewSlots,
      }}
      header={header}
      tabStrip={
        <ClientTabStrip
          active={tab}
          compact={tab !== "overview"}
          counts={{ "check-ins": toReview }}
          onChange={(next) => {
            // Messages opens the conversation (PER-136). PER-189: Habits is
            // a tab inside the client (C3.5d).
            if (next === "messages") onMessage();
            else setTab(next);
          }}
        />
      }
      tabBody={
        tab === "overview" || !id ? null : tab === "check-ins" ? (
          <ClientCheckInsContainer
            clientId={id}
            clientName={clientName}
            refreshKey={tabRefreshKey}
          />
        ) : tab === "resources" ? (
          <ClientResourcesContainer
            clientId={id}
            clientName={clientName}
            refreshKey={tabRefreshKey}
          />
        ) : tab === "settings" ? (
          <ClientSettingsContainer
            clientId={id}
            clientFirst={firstName(clientName ?? "")}
            // PER-193 (C3.9b): from this page's Client Detail read.
            sharing={detail.data?.sharing ?? null}
            refreshKey={tabRefreshKey}
            ending={false}
            onEndCoaching={onRemoveClient}
          />
        ) : tab === "nutrition" ? (
          <ClientNutritionContainer
            key={`${id}-${tabRefreshKey}`}
            clientId={id}
            clientName={clientName}
            foodNotShared={detail.data?.sharing?.food === false}
          />
        ) : tab === "body" ? (
          // PER-213 (C3.5b): hero weight, line, measurements, Log weight.
          <ClientBodyContainer
            clientId={id}
            clientFirst={firstNameOf(clientName)}
            weightUnit={weightUnit}
            goal={{
              targetKg: goalTargetKg,
              targetDate: detail.data?.goal?.targetDate ?? null,
            }}
            refreshKey={sectionsRefreshKey + tabRefreshKey}
            onLogWeight={onLogWeight}
            // PER-193: Weight and body not shared reads "Not shared".
            notShared={detail.data?.sharing?.body === false}
          />
        ) : tab === "notes" ? (
          // PER-213 (C3.8b): the notes timeline with its chips.
          <ClientNotesContainer
            clientId={id}
            clientFirst={firstNameOf(clientName)}
            privateNotes={detail.data?.notes ?? null}
            refreshKey={sectionsRefreshKey + tabRefreshKey}
            onEditPrivate={onEditPrivateNote}
            onRefusedChange={setNotesRefused}
          />
        ) : tab === "habits" ? (
          // PER-189 (C3.5d): Habits inside the client; Edit habits and Add
          // habit open the habit setup screen.
          <ClientHabitsContainer
            clientId={id}
            clientFirst={firstNameOf(clientName)}
            refreshKey={sectionsRefreshKey + tabRefreshKey}
            notShared={detail.data?.sharing?.habits === false}
            onManageHabits={onManageHabits}
          />
        ) : tab === "photos" ? (
          <ClientPhotosContainer
            clientId={id}
            clientName={clientName}
            refreshKey={tabRefreshKey}
          />
        ) : tab === "training" ? (
          // PER-151: the C3.1 frame; PER-159 fills Last 7 days, Records and
          // Coach changes; PER-142 fills muscles; PER-140 programmes.
          <ClientTrainingContainer
            onOpenSession={onOpenSession}
            clientId={id}
            clientName={clientName}
            activeProgramme={activeProgramme}
            prs={detail.data?.prs ?? null}
            prsError={detail.error}
            onRetryRecords={() => void refreshDetail()}
            weightUnit={weightUnit}
            refreshKey={sectionsRefreshKey}
            sharing={detail.data?.sharing ?? null}
            muscles={
              // PER-142: Worked / Strength · 4 weeks, muscles hit, PRs.
              <ClientMusclesContainer
                clientId={id}
                clientName={clientName}
                place="training"
                refreshKey={tabRefreshKey}
                notShared={detail.data?.sharing?.workouts === false}
              />
            }
            programmes={
              // PER-140: programmes in order with Next, single workouts.
              <ClientProgrammesContainer
                clientId={id}
                clientName={clientName}
                onOpenWorkout={onOpenWorkout}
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
                // PER-190: Swap on a single workout (the swap sheet).
                onSwap={(a: CoachClientAssignment) =>
                  openSwap(id, a.assignmentId, a.name, () => {
                    refreshAll();
                    setTabRefreshKey((k) => k + 1);
                  })
                }
                // PER-214: the Next hero's Quick edit.
                onQuickEdit={onQuickEdit}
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
      bottomBar={bottomBar}
      tabFooter={
        tab === "notes" && id && !notesRefused ? (
          <ClientNotesActions
            onAddNote={onAddNote}
            onSendBrief={onNotesSendBrief}
          />
        ) : undefined
      }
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
          client: { id, name: clientName ?? t("coach:calendar.client") },
        }}
        onClose={() => setScheduling(false)}
        onSaved={(message) => Alert.alert(message)}
      />
    </>
  );
}
