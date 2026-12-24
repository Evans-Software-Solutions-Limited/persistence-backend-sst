import { View } from "@tamagui/core";
import { QrCode, Settings } from "lucide-react-native";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";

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
import { useT } from "@/ui/hooks/useT";

/** What each library page's tab says; the segment itself stays as it is. */
const LIBRARY_LABELS = {
  Workouts: "train:trainHub.tabs.workouts",
  Exercises: "train:trainHub.tabs.exercises",
  Gyms: "train:trainHub.tabs.gyms",
} as const;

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
  const t = useT();
  const libraryTabs: readonly HeaderTab[] = LIBRARY_SEGMENTS.map((segment) => ({
    id: segment,
    label: t(LIBRARY_LABELS[segment]),
    testID: `train-library-${segment}`,
  }));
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
            label: t("train:trainHub.tabs.plan"),
            badge: counts.plan,
            testID: "train-tab-plan",
          },
        ]
      : []),
    { id: "library", label: t("tabs.library"), testID: "train-tab-library" },
    {
      id: "together",
      label: t("train:trainHub.tabs.together"),
      badge: counts.together,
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
  const coachName = selected?.firstName.trim() || t("train:trainHub.yourCoach");
  const messages =
    page === "Training" && selected && openThread ? (
      <HeaderIconButton
        icon={IconMessage}
        label={
          unread > 0
            ? t("train:trainHub.messagesFromUnread", {
                name: coachName,
                number: unread,
              })
            : t("train:trainHub.messagesFrom", { name: coachName })
        }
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
        accessibilityLabel: t("tabs.train"),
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
          tabs={libraryTabs}
          value={page}
          onChange={(id) => {
            const next = LIBRARY_SEGMENTS.find((s) => s === id);
            if (next) setSegment(next);
          }}
          accessibilityLabel={t("tabs.library")}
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
  const t = useT();
  return (
    <View flexDirection="row" justifyContent="flex-end" paddingHorizontal={10}>
      <HeaderIconButton
        icon={QrCode}
        label={t("train:trainHub.myCode")}
        onPress={() =>
          router.push({
            pathname: "/(app)/together/partners",
            params: { code: "1" },
          } as never)
        }
      />
      <HeaderIconButton
        icon={Settings}
        label={t("train:trainHub.togetherSettings")}
        onPress={() => router.push("/(app)/together/settings" as never)}
      />
    </View>
  );
}
