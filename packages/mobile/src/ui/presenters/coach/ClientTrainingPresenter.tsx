import { t } from "@persistence/i18n";
import type { ReactNode } from "react";
import { Text, View } from "@tamagui/core";
import type { ActiveProgramme } from "@/domain/models/progress";
import { FrameSlot } from "@/ui/presenters/coach/FrameSlot";
import { useT } from "@/ui/hooks/useT";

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
  if (!p) return t("coach:clients.noProgramme");
  const week =
    p.totalWeeks != null
      ? t("coach:words.weekOf", { week: p.week, total: p.totalWeeks })
      : t("coach:words.week", { week: p.week });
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
  const t = useT();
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
            {t("coach:clientPage.programmes")}
          </Text>
          <Text fontFamily="$body" fontSize={13} color="$text2">
            {programmeLine(activeProgramme)}
          </Text>
        </View>
      )}
      <FrameSlot
        id="training-last-7-days"
        title={t("coach:you.last7")}
        content={slots.lastSevenDays}
      />
      <FrameSlot
        id="training-muscles"
        title={t("coach:muscles.short")}
        ticket="PER-142"
        content={slots.muscles}
      />
      <FrameSlot
        id="training-records"
        title={t("coach:you.records")}
        content={slots.records}
      />
      <FrameSlot
        id="training-coach-changes"
        title={t("coach:week.changes")}
        content={slots.coachChanges}
      />
    </View>
  );
}
