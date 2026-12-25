import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { coachLabel, coachMention } from "@/domain/models/myCoaching";
import type { AthleteResource } from "@/domain/models/coachResources";
import { CoachTabResources } from "./coachResources/CoachTabResources";
import {
  CoachPlanHeader,
  type CoachPlanHeaderProps,
} from "./plan/CoachPlanHeader";
import { useT } from "@/ui/hooks/useT";

/**
 * <CoachTabPresenter> — the body of Train › Plan while someone coaches the
 * athlete (PER-242; the Coach tab before, PER-126), flat since PER-247
 * (canvas T1 to T3). The Train hub draws the header.
 *
 * Order: Chat with the coach (or who they are, with Messages off) → Check-ins → Sessions → the
 * training this coach set (`training`: programme, habits, nutrition target,
 * goal, meal plan, notes) → Resources → "<coach> can see" → Leave coach.
 *
 * Several coaches (PER-101): one chip per coach on top, only when there are
 * two or more (Brad, 23 Nov). Tapping a chip shows that coach.
 */

export type CoachTabCoach = {
  id: string;
  /** The coach's user id (form requests name their coach by it). */
  trainerId: string;
  name: string;
  firstName: string;
  initials: string;
  /** "Coaching you since August" / "Your coach from today". */
  subtitle: string;
  /** PER-136: the coach left Messages on for this client (C3.9). */
  messages?: boolean;
};

export type CoachTabPresenterProps = {
  coaches: readonly CoachTabCoach[];
  /** The coach shown; null only while nothing is cached yet. */
  selected: CoachTabCoach | null;
  isLoading: boolean;
  isRefreshing: boolean;
  onSelect(id: string): void;
  onRefresh(): void;
  /** The latest message and its thread (PER-136); null hides them. */
  messages?: CoachPlanHeaderProps["messages"];
  /** Check-ins: the selected coach's forms (PER-130, PER-154). */
  forms?: ReactNode;
  /** PER-144: upcoming sessions with this coach, with accept and decline. */
  sessions?: ReactNode;
  /** A line in place of a programme that couldn't be shown (PER-170). */
  planNote?: ReactNode;
  /** PER-242: programme, habits, targets, goal, meal plan and notes. */
  training?: ReactNode;
  /** PER-143: the selected coach's resources (null while none is cached). */
  resources?: AthleteResource[] | null;
  onOpenResource?(assignmentId: string): void;
  /** PER-212: "<coach> can see"; absent hides it. */
  sharing?: ReactNode;
  /** Leave the coach shown (spec 25, AC-4.2); the container asks first. */
  onLeave(): void;
  /** Leaving is on its way to the server. */
  isLeaving: boolean;
};

export function CoachTabPresenter(p: CoachTabPresenterProps) {
  const t = useT();
  if (!p.selected) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="coach-tab-loading"
      >
        {p.isLoading ? (
          <LoadingSpinner accessibilityLabel={t("coach:coachTab.loading")} />
        ) : null}
      </View>
    );
  }

  const coach = p.selected;
  return (
    <ScrollView
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 4,
        paddingBottom: 140,
        gap: 14,
      }}
      refreshControl={
        <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
      }
      testID="coach-tab"
    >
      {p.coaches.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
          testID="coach-tab-chips"
        >
          {p.coaches.map((c) => (
            <CoachChip
              key={c.id}
              coach={c}
              selected={c.id === coach.id}
              onPress={() => p.onSelect(c.id)}
            />
          ))}
        </ScrollView>
      )}

      <CoachPlanHeader coach={coach} messages={p.messages ?? null} />

      {p.forms}

      {p.sessions}

      {p.planNote}

      {p.training}

      {p.resources !== undefined && p.onOpenResource && (
        <CoachTabResources
          firstName={coachMention(coach.firstName)}
          rows={p.resources}
          onOpen={p.onOpenResource}
        />
      )}

      {p.sharing}

      <Pressable
        onPress={p.onLeave}
        disabled={p.isLeaving}
        accessibilityRole="button"
        accessibilityLabel={t("coach:coachTab.leave")}
        accessibilityState={{ disabled: p.isLeaving, busy: p.isLeaving }}
        style={({ pressed }) => ({
          minHeight: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed || p.isLeaving ? 0.5 : 1,
        })}
        testID="coach-tab-leave"
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13.5}
          color="$errorText"
        >
          {t("coach:coachTab.leave")}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

/** Canvas `.chip` (34pt) with the coach's initials; violet when selected. */
function CoachChip(p: {
  coach: CoachTabCoach;
  selected: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: p.selected }}
      accessibilityLabel={p.coach.name}
      hitSlop={{ top: 5, bottom: 5 }}
      testID={`coach-tab-chip-${p.coach.id}`}
    >
      <View
        height={34}
        paddingLeft={5}
        paddingRight={13}
        borderRadius={9999}
        borderWidth={1}
        borderColor={p.selected ? "$accentTrainerLine" : "$border2"}
        backgroundColor={p.selected ? "$accentTrainerDim" : "$surface"}
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        <View
          width={24}
          height={24}
          borderRadius={9999}
          borderWidth={1.5}
          borderColor="$accentTrainerLine"
          backgroundColor="$surface"
          alignItems="center"
          justifyContent="center"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={10}
            color="$accentTrainerText"
          >
            {p.coach.initials}
          </Text>
        </View>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color={p.selected ? "$text" : "$text2"}
        >
          {coachLabel(p.coach.firstName)}
        </Text>
      </View>
    </Pressable>
  );
}

/** A quiet line in place of what couldn't be shown. */
export function PlanNote(p: { note: string | null }) {
  return p.note ? (
    <Text
      fontFamily="$body"
      fontSize={13}
      lineHeight={18}
      color="$text3"
      testID="coach-tab-plan-note"
    >
      {p.note}
    </Text>
  ) : null;
}
