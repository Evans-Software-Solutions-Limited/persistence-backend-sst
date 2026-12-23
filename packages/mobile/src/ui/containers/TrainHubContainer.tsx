import { View } from "@tamagui/core";
import { QrCode, Settings } from "lucide-react-native";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";

import { coachLabel } from "@/domain/models/myCoaching";
import { LIBRARY_SEGMENTS, useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { useTogetherGate } from "@/ui/hooks/useTogetherGate";
import { useTrainCounts } from "@/ui/hooks/useTrainCounts";
import {
  HeaderIconButton,
  SubTabs,
  type HeaderTab,
} from "@/ui/components/foundation";
import { IconMessage } from "@/ui/components/icons";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { CoachTabContainer } from "@/ui/containers/CoachTabContainer";
import { ExerciseListContainer } from "@/ui/containers/ExerciseListContainer";
import { WorkoutsListContainer } from "@/ui/containers/WorkoutsListContainer";
import { TrainOverviewContainer } from "@/ui/containers/TrainOverviewContainer";
import { TogetherHubContainer } from "./TogetherHubContainer";
import { GymsSegmentContainer } from "@/ui/containers/GymsSegmentContainer";
import { usePlanCoach } from "./coachTab/usePlanCoach";

const LIBRARY_TABS: readonly HeaderTab[] = LIBRARY_SEGMENTS.map((segment) => ({
  id: segment,
  label: segment,
  testID: `train-library-${segment}`,
}));

/**
 * <TrainHubContainer> — the Train tab (PER-242, canvas FINAL · Train D1–D7).
 *
 * Spec: specs/14-navigation/design.md § <TrainHubContainer>
 *       specs/14-navigation/requirements.md STORY-005 (AC 5.1, 5.3–5.6)
 *       specs/04-workout-management/requirements.md (revised 2026-06-01)
 *
 * Header tabs Plan · Library · Together, or Library · Together for an athlete
 * with no coach and no programme of their own. Library has a second level:
 * Workouts · Exercises · Gyms. Plan is the coach hub (it replaced the athlete
 * Coach tab), so its header has the Messages button for the coach it shows.
 *
 * The hub owns the header and which page is open (`useTrainSegment`); every
 * page's content belongs to its own container.
 */
export function TrainHubContainer() {
  const segment = useTrainSegment((s) => s.segment);
  const setSegment = useTrainSegment((s) => s.setSegment);
  const librarySegment = useTrainSegment((s) => s.librarySegment);
  const consumePendingSegment = useTrainSegment((s) => s.consumePendingSegment);

  const planCoach = usePlanCoach();
  const counts = useTrainCounts(planCoach.my.coaches);

  // Plan needs something to show: a coach, or a programme the athlete set
  // themselves ("Me", PER-140). The cached coach list answers offline; the
  // relationship read is network-only (`data` starts [] with `isLoading`
  // true), so treating "still loading" as "no coach" would move a coached
  // athlete off Plan AND save that guess (see the effect below). While it
  // loads, Plan stays only if the athlete is already on it, so an athlete
  // with no coach sees no flash of it on Library.
  const { data: activeCoaches, isLoading: coachLoading } =
    useClientRelationships("active");
  const isCoached = planCoach.coaches.length > 0;
  const hasOwnProgramme = useGetHome().data?.activeProgramme != null;
  const showPlan =
    isCoached ||
    activeCoaches.length > 0 ||
    hasOwnProgramme ||
    (coachLoading && segment === "Training");

  // A saved or default Plan becomes Library › Workouts once there's known to
  // be no Plan. Done in render, so nothing flashes, then saved below.
  const page = !showPlan && segment === "Training" ? "Workouts" : segment;
  useEffect(() => {
    if (page !== segment) setSegment(page);
  }, [page, segment, setSegment]);

  // Apply a one-shot pending segment on focus (e.g. Home "View all" → always
  // Workouts). Re-asserts intent even when react-native-screens froze this hub
  // on its last-rendered frame while it was backgrounded. Returns null on an
  // ordinary re-focus, so the page the athlete chose still sticks.
  useFocusEffect(
    useCallback(() => {
      const pending = consumePendingSegment();
      if (pending) setSegment(pending);
    }, [consumePendingSegment, setSegment]),
  );

  const tabs: HeaderTab[] = [
    ...(showPlan
      ? [
          {
            id: "plan",
            label: "Plan",
            badge: { count: counts.plan, label: `${counts.plan} unread` },
            testID: "train-tab-plan",
          },
        ]
      : []),
    { id: "library", label: "Library", testID: "train-tab-library" },
    {
      id: "together",
      label: "Together",
      badge: { count: counts.together, label: `${counts.together} waiting` },
      testID: "train-tab-together",
    },
  ];
  const openTab =
    page === "Training" ? "plan" : page === "Together" ? "together" : "library";
  const onTab = (id: string) => {
    if (id === openTab) return;
    setSegment(
      id === "plan"
        ? "Training"
        : id === "together"
          ? "Together"
          : librarySegment,
    );
  };

  // Together lists its own Add a partner and Together settings rows, but only
  // with access. Without it, these buttons are the one way to them.
  const togetherAccess = useTogetherGate().state;
  const showTogetherActions =
    page === "Together" &&
    (togetherAccess === "locked" || togetherAccess === "unavailable");

  const { selected, thread, openThread } = planCoach;
  const unread = thread?.unread ?? 0;
  const messages =
    page === "Training" && selected && openThread ? (
      <HeaderIconButton
        icon={IconMessage}
        label={`Messages from ${coachLabel(selected.firstName)}${unread > 0 ? `, ${unread} unread` : ""}`}
        badge={unread}
        onPress={openThread}
        testID="train-messages"
      />
    ) : null;

  return (
    <ScreenShell
      template="tab"
      tabs={{
        tabs,
        value: openTab,
        onChange: onTab,
        accessibilityLabel: "Train",
        testID: "train-tabs",
      }}
      actions={messages}
      testID="train-hub"
      headerTestID="train-header"
    >
      {openTab === "library" ? (
        <SubTabs
          // Gyms is shown to EVERYONE, entitled or not — AC-7.2b makes the
          // page an advertising surface, and its own body renders the pitch.
          tabs={LIBRARY_TABS}
          value={page}
          onChange={(id) => {
            const next = LIBRARY_SEGMENTS.find((s) => s === id);
            if (next) setSegment(next);
          }}
          accessibilityLabel="Library"
          testID="train-library-tabs"
        />
      ) : null}
      {showTogetherActions ? <TogetherActions /> : null}
      <View
        flex={1} // The coach's page and the Together buttons bring their own.
        paddingTop={
          (isCoached && page === "Training") || showTogetherActions ? 0 : 12
        }
      >
        {page === "Training" ? (
          isCoached ? (
            <CoachTabContainer planCoach={planCoach} />
          ) : (
            <TrainOverviewContainer />
          )
        ) : page === "Workouts" ? (
          <WorkoutsListContainer />
        ) : page === "Together" ? (
          <TogetherHubContainer />
        ) : page === "Gyms" ? (
          <GymsSegmentContainer />
        ) : (
          <ExerciseListContainer />
        )}
      </View>
    </ScreenShell>
  );
}

/**
 * My code and Together settings, for an athlete whose Together page shows only
 * its access message: who can find them, what they share and who they've
 * blocked must stay within reach. Three header tabs leave no room for them
 * there.
 */
function TogetherActions() {
  return (
    <View flexDirection="row" justifyContent="flex-end" paddingHorizontal={10}>
      <HeaderIconButton
        icon={QrCode}
        label="My code"
        onPress={() =>
          router.push({
            pathname: "/(app)/together/partners",
            params: { code: "1" },
          } as never)
        }
      />
      <HeaderIconButton
        icon={Settings}
        label="Together settings"
        onPress={() => router.push("/(app)/together/settings" as never)}
      />
    </View>
  );
}
