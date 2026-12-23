import { View } from "@tamagui/core";
import type { CoachPlanRow } from "@/domain/services/coachTabPlan.service";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import { IconApple } from "@/ui/components/icons";

/** The coach's meal plan in Train › Plan (PER-247, canvas T3); opens Fuel. */
export function PlanMealPlan(p: { plan: CoachPlanRow; onOpen(): void }) {
  return (
    <View gap={6} testID="coach-tab-plan">
      <SectionHeading title="Meal plan" />
      <FlatRow
        first
        title={p.plan.title}
        detail={`${p.plan.meta} · opens Fuel`}
        leading={<RowIcon icon={IconApple} tone="gold" />}
        onPress={p.onOpen}
        testID="coach-tab-plan-mealPlan"
      />
    </View>
  );
}
