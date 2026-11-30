import type { ReactNode } from "react";
import { Text, View } from "@tamagui/core";
import type { ActiveProgramme } from "@/domain/models/progress";
import { FrameSlot } from "@/ui/presenters/coach/FrameSlot";

/**
 * PER-151: what other tickets put on the client's Training tab (C3.1, K3b,
 * C3.1b–c). Every slot is optional; an empty one shows a dashed placeholder
 * naming its ticket. A filled slot replaces the placeholder, heading included.
 */
export type ClientTrainingSlots = {
  /** PER-140: programmes in order with Next, single workouts, Start session. */
  programmes?: ReactNode;
  /** Last 7 days: the week strip, sessions and totals. */
  lastSevenDays?: ReactNode;
  /** PER-142: Worked / Strength · 4 weeks map, muscles hit, PRs carousel. */
  muscles?: ReactNode;
  /** Records. */
  records?: ReactNode;
  /** Coach changes to the programme. */
  coachChanges?: ReactNode;
};

/** "Lean bulk · week 6 of 12" (or "week 6" with no end), else "No programme". */
export function programmeLine(p: ActiveProgramme | null): string {
  if (!p) return "No programme";
  const week =
    p.totalWeeks != null
      ? `week ${p.week} of ${p.totalWeeks}`
      : `week ${p.week}`;
  return `${p.name} · ${week}`;
}

/**
 * C3.1 Training on iPhone: one column in the canvas order. Programmes,
 * last 7 days, muscles, records, coach changes. Until PER-140 fills it,
 * Programmes shows the client's live programme from the Overview's read.
 */
export function ClientTrainingPresenter({
  activeProgramme,
  slots = {},
}: {
  activeProgramme: ActiveProgramme | null;
  slots?: ClientTrainingSlots;
}) {
  return (
    <View
      paddingHorizontal={16}
      gap={16}
      marginTop={16}
      testID="client-training"
    >
      {slots.programmes ?? (
        <View gap={4} testID="client-training-programmes">
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={15}
            color="$text"
            accessibilityRole="header"
          >
            Programmes
          </Text>
          <Text fontFamily="$body" fontSize={13} color="$text2">
            {programmeLine(activeProgramme)}
          </Text>
        </View>
      )}
      <FrameSlot
        id="training-last-7-days"
        title="Last 7 days"
        content={slots.lastSevenDays}
      />
      <FrameSlot
        id="training-muscles"
        title="Muscles"
        ticket="PER-142"
        content={slots.muscles}
      />
      <FrameSlot
        id="training-records"
        title="Records"
        content={slots.records}
      />
      <FrameSlot
        id="training-coach-changes"
        title="Coach changes"
        content={slots.coachChanges}
      />
    </View>
  );
}
