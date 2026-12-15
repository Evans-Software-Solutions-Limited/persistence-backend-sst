import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import type {
  MacroVsTarget,
  TargetComparison,
} from "@/domain/services/nutritionPlans.service";
import { Btn } from "@/ui/components/foundation";
import {
  BackLink,
  EditedElsewhere,
  EyebrowHead,
  Note,
} from "@/ui/presenters/coachForms/kit";
import { PlanTargetSummaryPresenter } from "@/ui/presenters/fuel/plans/PlanTargetSummaryPresenter";
import { MoreButton } from "./CoachMealPlansLibraryPresenter";

export type PlanViewItem = {
  id: string;
  name: string;
  /** "80 g × 1.5", "1 portion". */
  amount: string;
  kcal: string;
};

export type PlanViewMeal = {
  id: string;
  name: string;
  kcal: string;
  items: readonly PlanViewItem[];
};

export type CoachPlanViewProps = {
  name: string;
  /** "5 meals · 186P 294C 63F". */
  subline: string;
  /** "With 3 clients" / "Not sent yet". */
  clients: string;
  comparison: TargetComparison;
  planned: { proteinG: number; carbsG: number; fatG: number };
  macros: readonly MacroVsTarget[];
  meals: readonly PlanViewMeal[];
  canAssign: boolean;
  /** Why Assign is off ("Needs a connection"), or null. */
  assignNote: string | null;
  conflict: boolean;
  /** "Sent to Sam", "Added to your plans", or null. */
  toast: string | null;
  onDismissToast: () => void;
  onBack: () => void;
  onEdit: () => void;
  onAssign: () => void;
  onMore: () => void;
  onDismissConflict: () => void;
};

/**
 * A library plan, read-only (Brad, 15 Dec 2026: "it should not be editable
 * straight from clicking into it"). Header: Back, Edit and the ⋯ menu; the
 * planned kcal and macros; each meal with its foods and their amounts;
 * "Assign to a client" pinned above the home indicator. Pure, apart from
 * reading the safe-area insets.
 */
export function CoachPlanViewPresenter(p: CoachPlanViewProps) {
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID="coach-plan-view">
      <View
        flexDirection="row"
        alignItems="center"
        paddingHorizontal={20}
        gap={8}
      >
        <View flex={1}>
          <BackLink
            label="Library"
            onPress={p.onBack}
            testID="coach-plan-view-back"
          />
        </View>
        <Pressable
          onPress={p.onEdit}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${p.name}`}
          hitSlop={6}
          testID="coach-plan-view-edit"
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={15}
            color="#A78BFA"
          >
            Edit
          </Text>
        </Pressable>
        <MoreButton
          label={`More actions for ${p.name}`}
          onPress={p.onMore}
          testID="coach-plan-view-more"
        />
      </View>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
        testID="coach-plan-view-scroll"
      >
        <Text
          fontFamily="$heading"
          fontWeight="700"
          fontSize={24}
          color="$text"
          marginTop={8}
        >
          {p.name}
        </Text>
        <Text fontFamily="$body" fontSize={12.5} color="$text3" marginTop={2}>
          {`${p.subline} · ${p.clients}`}
        </Text>
        {p.conflict ? (
          <EditedElsewhere
            onDismiss={p.onDismissConflict}
            testID="coach-plan-view-conflict"
          />
        ) : null}
        <View marginTop={16}>
          <PlanTargetSummaryPresenter
            comparison={p.comparison}
            planned={p.planned}
            macros={p.macros}
            testID="coach-plan-view-summary"
          />
        </View>
        <View marginTop={16}>
          <EyebrowHead title={`Meals · ${p.meals.length}`} />
        </View>
        <View marginTop={8} gap={10}>
          {p.meals.map((m) => (
            <View
              key={m.id}
              padding={12}
              borderRadius={14}
              backgroundColor="$surface"
              borderWidth={1}
              borderColor="$border2"
              testID={`coach-plan-view-meal-${m.id}`}
            >
              <View flexDirection="row" alignItems="center" gap={10}>
                <Text
                  flex={1}
                  fontFamily="$body"
                  fontWeight="600"
                  fontSize={15}
                  color="$text"
                >
                  {m.name}
                </Text>
                <Text fontFamily="$mono" fontSize={12.5} color="$text2">
                  {m.kcal}
                </Text>
              </View>
              {m.items.length === 0 ? (
                <Text
                  fontFamily="$body"
                  fontSize={12.5}
                  color="$text3"
                  marginTop={6}
                >
                  Nothing yet
                </Text>
              ) : (
                m.items.map((it) => (
                  <View
                    key={it.id}
                    flexDirection="row"
                    alignItems="center"
                    gap={10}
                    paddingTop={8}
                    testID={`coach-plan-view-item-${it.id}`}
                  >
                    <View flex={1} minWidth={0} gap={1}>
                      <Text
                        fontFamily="$body"
                        fontSize={14}
                        color="$text"
                        numberOfLines={1}
                      >
                        {it.name}
                      </Text>
                      <Text fontFamily="$body" fontSize={12} color="$text3">
                        {it.amount}
                      </Text>
                    </View>
                    <Text fontFamily="$mono" fontSize={12.5} color="$text2">
                      {it.kcal}
                    </Text>
                  </View>
                ))
              )}
            </View>
          ))}
        </View>
      </ScrollView>
      <View
        paddingHorizontal={20}
        paddingTop={10}
        paddingBottom={insets.bottom + 10}
        testID="coach-plan-view-footer"
      >
        {p.toast ? (
          <View marginBottom={10}>
            <Note onDismiss={p.onDismissToast} testID="coach-plan-view-toast">
              {p.toast}
            </Note>
          </View>
        ) : null}
        <Btn
          variant="filled"
          tone="trainer"
          size="lg"
          full
          disabled={!p.canAssign}
          onPress={p.onAssign}
          testID="coach-plan-view-assign"
        >
          Assign to a client
        </Btn>
        {p.assignNote ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            textAlign="center"
            marginTop={6}
            testID="coach-plan-view-assign-note"
          >
            {p.assignNote}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
