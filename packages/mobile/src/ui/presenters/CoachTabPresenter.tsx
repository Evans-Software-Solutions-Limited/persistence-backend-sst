import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import {
  IconApple,
  IconChevronR,
  IconDumbbell,
  IconMessage,
} from "@/ui/components/icons";
import { CoachAvatar, Eyebrow } from "./coaching/coachingKit";
import { coachLabel, coachMention } from "@/domain/models/myCoaching";
import type { AthleteResource } from "@/domain/models/coachResources";
import { CoachTabResources } from "./coachResources/CoachTabResources";
import type {
  CoachPlanRow,
  CoachTabPlanVM,
} from "@/domain/services/coachTabPlan.service";

/**
 * <CoachTabPresenter> — the athlete's Coach tab (PER-126): canvas C2e, and
 * C11k straight after accepting. The tab exists only while someone coaches
 * the athlete (the tab layout hides it otherwise).
 *
 * Several coaches (PER-101): one chip per coach above the header, only when
 * there are two or more (Brad, 23 Nov — one coach looks exactly like C2e).
 * Tapping a chip shows that coach.
 *
 * Order (PER-180, C2e and C10p): header → "To fill in" (`forms`, PER-130)
 * → the latest message (`messages`, PER-136) → "Done" (`formsDone`,
 * PER-154) → "Your plan from <coach>" (PER-170: the programme row opens
 * Train, the meal-plan row opens Fuel's plan) → Resources (PER-143).
 *
 * Two sections have no canvas frame and follow the canvas ones: upcoming
 * sessions (`sessions`, PER-144) straight after "Done", so a session a push
 * opens is near the top; and last, PER-212's "<coach> can see" (`sharing`),
 * where the athlete changes what this coach sees (Brad's default, 5 Dec).
 *
 * The Message button beside the coach's name is C2e's neutral `.ibtn`.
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
  /** C10p/r: the selected coach's forms to fill in (PER-130). */
  forms?: ReactNode;
  /** PER-143: the selected coach's resources (null while none is cached). */
  resources?: AthleteResource[] | null;
  onOpenResource?(assignmentId: string): void;
  /** C2e: the Message button opens the thread (PER-136); null hides it. */
  onMessage?: (() => void) | null;
  /** C2e: the latest message from the coach (PER-136). */
  messages?: ReactNode;
  /** PER-144: upcoming sessions with this coach, with accept and decline. */
  sessions?: ReactNode;
  /** PER-170: "Your plan from <coach>"; absent hides the section. */
  plan?: CoachTabPlanVM | null;
  onOpenProgramme?(): void;
  onOpenMealPlan?(): void;
  /** PER-212: "<coach> can see", the C11j rows; absent hides it. */
  sharing?: ReactNode;
  /** PER-180: C10p "Done" / C10r "Done and missed", after the message. */
  formsDone?: ReactNode;
};

export function CoachTabPresenter(p: CoachTabPresenterProps) {
  const insets = useSafeAreaInsets();

  if (!p.selected) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="coach-tab-loading"
      >
        {p.isLoading ? (
          <LoadingSpinner accessibilityLabel="Loading your coach" />
        ) : null}
      </View>
    );
  }

  const coach = p.selected;
  return (
    <View flex={1} paddingTop={insets.top}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 120,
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
            contentContainerStyle={{ gap: 8, paddingBottom: 16 }}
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

        <Eyebrow>Your coach</Eyebrow>
        <View
          flexDirection="row"
          alignItems="center"
          gap={12}
          marginTop={8}
          testID="coach-tab-header"
        >
          <CoachAvatar initials={coach.initials} size={52} fontSize={17} />
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={24}
              lineHeight={30}
              letterSpacing={-0.5}
              color="$text"
              accessibilityRole="header"
            >
              {coach.name}
            </Text>
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {coach.subtitle}
            </Text>
          </View>
          {p.onMessage ? (
            <Pressable
              onPress={p.onMessage}
              accessibilityRole="button"
              accessibilityLabel={`Message ${coachMention(coach.firstName)}`}
              testID="coach-tab-message"
            >
              <View
                width={44}
                height={44}
                borderRadius={9999}
                borderWidth={1}
                borderColor="rgba(255,255,255,0.08)"
                backgroundColor="rgba(255,255,255,0.06)"
                alignItems="center"
                justifyContent="center"
                testID="coach-tab-message-button"
              >
                <IconMessage size={18} color="#C4B5FD" />
              </View>
            </Pressable>
          ) : null}
        </View>

        {p.forms}

        {p.messages}

        {p.formsDone}

        {p.sessions}

        {p.plan ? (
          <CoachTabPlanSection
            firstName={coachMention(coach.firstName)}
            plan={p.plan}
            onOpenProgramme={p.onOpenProgramme}
            onOpenMealPlan={p.onOpenMealPlan}
          />
        ) : null}

        {p.resources !== undefined && (
          <CoachTabResources
            firstName={coachMention(coach.firstName)}
            rows={p.resources}
            onOpen={p.onOpenResource ?? (() => {})}
          />
        )}

        {p.sharing}
      </ScrollView>
    </View>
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
        borderColor={p.selected ? "$accentTrainer" : "$border2"}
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
          borderColor="$accentTrainer"
          backgroundColor="$surface"
          alignItems="center"
          justifyContent="center"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={10}
            color="$accentTrainer"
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

/**
 * C2e / C11k "Your plan from Ellie": the programme row (violet glyph, name,
 * "Week 6 of 12 · Next: Upper B", "Train ›") and the meal-plan row
 * ("Training day meals", "2,500 kcal · 180 g protein", "Fuel ›"). A row
 * that isn't there is left out, as C11k leaves out the meal plan.
 */
function CoachTabPlanSection(p: {
  firstName: string;
  plan: CoachTabPlanVM;
  onOpenProgramme?(): void;
  onOpenMealPlan?(): void;
}) {
  return (
    <View marginTop={22} testID="coach-tab-plan">
      <View marginBottom={6}>
        <Eyebrow>{`Your plan from ${p.firstName}`}</Eyebrow>
      </View>
      {p.plan.programme ? (
        <PlanRow
          row={p.plan.programme}
          kind="programme"
          onPress={p.onOpenProgramme}
        />
      ) : null}
      {p.plan.mealPlan ? (
        <PlanRow
          row={p.plan.mealPlan}
          kind="mealPlan"
          onPress={p.onOpenMealPlan}
        />
      ) : null}
      {p.plan.note ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          paddingVertical={12}
          testID="coach-tab-plan-note"
        >
          {p.plan.note}
        </Text>
      ) : null}
    </View>
  );
}

/** Canvas `.row` with a violet glyph and a grey destination ("Train ›"). */
function PlanRow(p: {
  row: CoachPlanRow;
  kind: "programme" | "mealPlan";
  onPress?(): void;
}) {
  const where = p.kind === "programme" ? "Train" : "Fuel";
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={`${p.row.title}, ${p.row.meta}. Open in ${where}`}
      testID={`coach-tab-plan-${p.kind}`}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={14}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        {p.kind === "programme" ? (
          <IconDumbbell size={20} color="#A78BFA" />
        ) : (
          <IconApple size={20} color="#A78BFA" />
        )}
        <View flex={1} minWidth={0} gap={2}>
          <Text
            fontFamily="$body"
            fontWeight="500"
            fontSize={15}
            lineHeight={20}
            color="$text"
            numberOfLines={1}
          >
            {p.row.title}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            color="$text3"
            numberOfLines={1}
          >
            {p.row.meta}
          </Text>
        </View>
        <Text fontFamily="$body" fontSize={13} color="$text3">
          {where}
        </Text>
        <IconChevronR size={16} color="#5C5C68" />
      </View>
    </Pressable>
  );
}
