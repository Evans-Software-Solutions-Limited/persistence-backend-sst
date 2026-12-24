import { View } from "@tamagui/core";
import type { CoachPlanRow } from "@/domain/services/coachTabPlan.service";
import { FlatRow, RowIcon, SectionHeading } from "@/ui/components/composite";
import { IconApple } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

/** The coach's meal plan in Train › Plan (PER-247, canvas T3); opens Fuel. */
export function PlanMealPlan(p: { plan: CoachPlanRow; onOpen(): void }) {
  const t = useT();
  return (
    <View gap={6} testID="coach-tab-plan">
      <SectionHeading title={t("fuel:planCoach.heading")} />
      <FlatRow
        first
        title={p.plan.title}
        detail={t("fuel:planCoach.detail", { meta: p.plan.meta })}
        leading={<RowIcon icon={IconApple} tone="gold" />}
        onPress={p.onOpen}
        testID="coach-tab-plan-mealPlan"
      />
    </View>
  );
}
