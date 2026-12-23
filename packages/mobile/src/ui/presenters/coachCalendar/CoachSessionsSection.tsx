import { Text, View } from "@tamagui/core";
import type { SessionAnswer } from "@/domain/models/coachCalendar";
import {
  FlatRow,
  RowIcon,
  SectionHeading,
  TextAction,
} from "@/ui/components/composite";
import { IconCalendar } from "@/ui/components/icons";
import { AgendaPillView } from "./calendarKit";
import { useT } from "@/ui/hooks/useT";

/**
 * "Sessions" in Train › Plan (PER-247, canvas T1): the athlete's upcoming
 * sessions with this coach (PER-144 part 2), with Accept and Decline until
 * each one starts. A session already answered or called off says so, as before.
 *
 * Pure.
 */

export type MySessionRowVM = {
  id: string;
  /** "Thu 17:30 · in person". */
  title: string;
  /** "Lower Body B · 1 hour". */
  detail: string;
  answer: "invited" | "accepted" | "declined";
  cancelled: boolean;
  canAnswer: boolean;
  /** The session a push opened (PER-144): picked out in violet. */
  highlighted?: boolean;
};

export type CoachSessionsSectionProps = {
  rows: MySessionRowVM[];
  /** Rows beyond the first few: "+2 more". */
  more: number;
  /** Offline line, or null. */
  note: string | null;
  onAnswer(id: string, answer: SessionAnswer): void;
  testID: string;
};

export function CoachSessionsSection(p: CoachSessionsSectionProps) {
  const t = useT();
  if (p.rows.length === 0) return null;
  return (
    <View gap={6} testID={p.testID}>
      <SectionHeading title={t("coach:today.sessions")} />
      {p.note ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          testID={`${p.testID}-note`}
        >
          {p.note}
        </Text>
      ) : null}
      <View>
        {p.rows.map((row, i) => (
          <SessionRow
            key={row.id}
            row={row}
            first={i === 0}
            onAnswer={(answer) => p.onAnswer(row.id, answer)}
            testID={p.testID}
          />
        ))}
      </View>
      {p.more > 0 ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$text3"
          testID={`${p.testID}-more`}
        >
          {t("coach:today.moreCount", { number: p.more })}
        </Text>
      ) : null}
    </View>
  );
}

function SessionRow(p: {
  row: MySessionRowVM;
  first: boolean;
  onAnswer(answer: SessionAnswer): void;
  testID: string;
}) {
  const t = useT();
  const { row } = p;
  const pill = row.cancelled
    ? "cancelled"
    : row.answer === "invited"
      ? null
      : row.answer;
  const open = row.canAnswer && !row.cancelled;
  return (
    <View
      opacity={row.cancelled ? 0.55 : 1}
      {...(row.highlighted
        ? {
            paddingHorizontal: 10,
            marginHorizontal: -10,
            borderRadius: 12,
            backgroundColor: "$accentTrainerDim",
          }
        : {})}
      accessibilityState={row.highlighted ? { selected: true } : undefined}
      testID={`${p.testID}-row-${row.id}`}
    >
      <FlatRow
        first={p.first}
        title={row.title}
        detail={row.detail}
        leading={<RowIcon icon={IconCalendar} tone="trainer" />}
        badge={
          pill ? (
            <AgendaPillView kind={pill} testID={`${p.testID}-pill-${row.id}`} />
          ) : null
        }
        trailing={
          open ? (
            <View flexDirection="row" gap={4}>
              {row.answer !== "declined" ? (
                <TextAction
                  tone="muted"
                  onPress={() => p.onAnswer("declined")}
                  accessibilityLabel={
                    row.answer === "accepted"
                      ? t("coach:answers.cantNamed", { title: row.title })
                      : t("coach:answers.declineNamed", { title: row.title })
                  }
                  testID={`${p.testID}-decline-${row.id}`}
                >
                  {row.answer === "accepted"
                    ? t("coach:answers.cant")
                    : t("coach:answers.decline")}
                </TextAction>
              ) : null}
              {row.answer !== "accepted" ? (
                <TextAction
                  onPress={() => p.onAnswer("accepted")}
                  accessibilityLabel={t("coach:answers.acceptNamed", {
                    title: row.title,
                  })}
                  testID={`${p.testID}-accept-${row.id}`}
                >
                  {t("coach:answers.accept")}
                </TextAction>
              ) : null}
            </View>
          ) : null
        }
      />
    </View>
  );
}
