import { Text, View } from "@tamagui/core";

import {
  FlatRow,
  PillButton,
  RowChevron,
  RowIcon,
  SectionHeading,
} from "@/ui/components/composite";
import {
  IconCheck,
  IconClock,
  IconList,
  IconPause,
  IconWifiOff,
  IconX,
} from "@/ui/components/icons";
import type { DoneRow, FormCard } from "@/domain/services/athleteForms.service";
import { useT } from "@/ui/hooks/useT";

/**
 * "Check-ins" in Train › Plan (PER-247, canvas T1): the forms to fill in, then
 * the ones done. The states of C10p and C10r stay: late forms in amber, the
 * offline note, forms waiting to send, and missed and paused forms (PER-154).
 * A past response with a chevron opens it. Answers from before this week are
 * behind "Past check-ins".
 */

export type CoachFormsSectionProps = {
  toFill: readonly FormCard[];
  done: readonly DoneRow[];
  /** PER-247: answered ones from before this week exist. */
  hasPast: boolean;
  /** C10r offline note, or null when online. */
  offlineNote: string | null;
  onOpen(requestId: string): void;
  /** PER-154: open a past response (the chevron). */
  onOpenPast(requestId: string): void;
  onOpenPastList(): void;
};

/** A done or missed row, here and on the "Past check-ins" page. */
export function DoneFormRow(p: {
  row: DoneRow;
  first: boolean;
  onOpenPast(requestId: string): void;
}) {
  const { row } = p;
  return (
    <FlatRow
      first={p.first}
      title={row.title}
      detail={row.subtitle}
      leading={doneIcon(row)}
      badge={row.waiting ? <WaitingPill /> : null}
      trailing={row.opens ? <RowChevron /> : null}
      onPress={row.opens ? () => p.onOpenPast(row.requestId) : undefined}
      testID={`coach-form-${row.opens ? "open" : "done"}-${row.requestId}`}
    />
  );
}

function doneIcon(row: DoneRow) {
  if (row.waiting) return <RowIcon icon={IconClock} tone="neutral" />;
  if (row.missed) return <RowIcon icon={IconX} tone="gold" />;
  if (row.paused) return <RowIcon icon={IconPause} tone="neutral" />;
  return <RowIcon icon={IconCheck} tone={row.closed ? "neutral" : "success"} />;
}

function WaitingPill() {
  const t = useT();
  return (
    <View
      height={22}
      paddingHorizontal={8}
      borderRadius={9999}
      backgroundColor="rgba(255,255,255,0.06)"
      alignItems="center"
      justifyContent="center"
    >
      <Text fontFamily="$body" fontWeight="600" fontSize={11} color="$text2">
        {t("coachTools:checkIns.waiting")}
      </Text>
    </View>
  );
}

export function CoachFormsSection(p: CoachFormsSectionProps) {
  const t = useT();
  const rows = p.toFill.length + p.done.length + (p.hasPast ? 1 : 0);
  if (rows === 0 && !p.offlineNote) return null;
  return (
    <View gap={6} testID="coach-forms">
      {rows > 0 ? (
        <SectionHeading
          title={t("coachTools:checkIns.section")}
          meta={
            p.toFill.length > 0
              ? t("coachTools:checkIns.toFill", { number: p.toFill.length })
              : null
          }
        />
      ) : null}
      {p.offlineNote ? (
        <View
          flexDirection="row"
          alignItems="center"
          gap={8}
          paddingVertical={4}
          accessibilityRole="alert"
          testID="coach-forms-offline"
        >
          <IconWifiOff size={16} color="#C2C2CE" />
          <Text
            flex={1}
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text2"
          >
            {p.offlineNote}
          </Text>
        </View>
      ) : null}
      <View>
        {p.toFill.map((card, i) => {
          const late = card.due.tone === "late";
          return (
            <FlatRow
              key={card.requestId}
              first={i === 0}
              title={card.title}
              detail={`${card.due.text} · ${card.detail}`}
              detailTone={late ? "warning" : "muted"}
              leading={
                <RowIcon
                  icon={late ? IconClock : IconList}
                  tone={late ? "gold" : "trainer"}
                />
              }
              trailing={
                <PillButton
                  onPress={() => p.onOpen(card.requestId)}
                  accessibilityLabel={t("coachTools:checkIns.fillTitle", {
                    title: card.title,
                  })}
                  testID={`coach-form-fill-${card.requestId}`}
                >
                  {t("coachTools:checkIns.fill")}
                </PillButton>
              }
              testID={`coach-form-card-${card.requestId}`}
            />
          );
        })}
        {p.done.map((row, i) => (
          <DoneFormRow
            key={row.requestId}
            row={row}
            first={i === 0 && p.toFill.length === 0}
            onOpenPast={p.onOpenPast}
          />
        ))}
        {p.hasPast ? (
          <FlatRow
            first={p.toFill.length + p.done.length === 0}
            title={t("coachTools:checkIns.past")}
            trailing={<RowChevron />}
            onPress={p.onOpenPastList}
            testID="coach-forms-past"
          />
        ) : null}
      </View>
    </View>
  );
}
