import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import type { SessionAnswer } from "@/domain/models/coachCalendar";
import { AgendaPillView, type PillKind } from "./calendarKit";

/**
 * <CoachSessionsSection> — the athlete's upcoming sessions with a coach, in
 * the Coach tab and on Home (PER-144 part 2). Each row: when, what and
 * where in the kind's colour, the athlete's answer, and Accept / Decline
 * until the session starts. Answers show at once and send when online.
 *
 * The canvas has no board for this section; it follows the C4b agenda rows
 * and the Coach tab's sections.
 *
 * Pure.
 */

export type MySessionRowVM = {
  id: string;
  /** "Tomorrow · 07:00". */
  when: string;
  /** "In person · Studio A · 1 h". */
  detail: string;
  /** "With Ellie" (Home lists every coach), or null. */
  coach: string | null;
  tone: string;
  answer: "invited" | "accepted" | "declined";
  cancelled: boolean;
  canAnswer: boolean;
  /** The session a push opened (PER-144): picked out in violet. */
  highlighted?: boolean;
};

export type CoachSessionsSectionProps = {
  title: string;
  rows: MySessionRowVM[];
  /** Rows beyond the first few: "+2 more". */
  more: number;
  /** Offline line, or null. */
  note: string | null;
  onAnswer(id: string, answer: SessionAnswer): void;
  /** Space above (the Coach tab's sections sit 22 apart; Home uses its gap). */
  top?: number;
  testID: string;
};

function pillFor(row: MySessionRowVM): Exclude<PillKind, null> {
  if (row.cancelled) return "cancelled";
  return row.answer;
}

export function CoachSessionsSection(p: CoachSessionsSectionProps) {
  if (p.rows.length === 0) return null;
  return (
    <View marginTop={p.top ?? 22} testID={p.testID}>
      <Text
        fontFamily="$display"
        fontSize={10.5}
        fontWeight="600"
        letterSpacing={1.7}
        textTransform="uppercase"
        color="$text3"
        marginBottom={4}
      >
        {p.title}
      </Text>
      {p.note ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$text3"
          marginBottom={4}
          testID={`${p.testID}-note`}
        >
          {p.note}
        </Text>
      ) : null}
      {p.rows.map((row) => (
        <View
          key={row.id}
          paddingVertical={10}
          borderBottomWidth={1}
          borderBottomColor="$border"
          opacity={row.cancelled ? 0.55 : 1}
          {...(row.highlighted
            ? {
                paddingHorizontal: 10,
                marginHorizontal: -10,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: "$accentTrainer",
                backgroundColor: "$accentTrainerDim",
              }
            : {})}
          accessibilityState={row.highlighted ? { selected: true } : undefined}
          testID={`${p.testID}-row-${row.id}`}
        >
          <View flexDirection="row" gap={12}>
            <View width={3} borderRadius={2} backgroundColor={row.tone} />
            <View flex={1} minWidth={0}>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={14.5}
                color="$text"
                numberOfLines={1}
              >
                {row.when}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={12}
                color="$text3"
                numberOfLines={2}
              >
                {row.coach ? `${row.coach} · ${row.detail}` : row.detail}
              </Text>
            </View>
            <View alignSelf="center">
              <AgendaPillView
                kind={pillFor(row)}
                testID={`${p.testID}-pill-${row.id}`}
              />
            </View>
          </View>
          {row.canAnswer && !row.cancelled ? (
            <View flexDirection="row" gap={8} marginTop={10} paddingLeft={15}>
              {row.answer !== "accepted" ? (
                <Btn
                  variant={row.answer === "invited" ? "filled" : "outline"}
                  tone="trainer"
                  size="sm"
                  onPress={() => p.onAnswer(row.id, "accepted")}
                  accessibilityLabel={`Accept ${row.when}`}
                  testID={`${p.testID}-accept-${row.id}`}
                >
                  Accept
                </Btn>
              ) : null}
              {row.answer !== "declined" ? (
                <Btn
                  variant="outline"
                  tone="trainer"
                  size="sm"
                  onPress={() => p.onAnswer(row.id, "declined")}
                  accessibilityLabel={`Decline ${row.when}`}
                  testID={`${p.testID}-decline-${row.id}`}
                >
                  {row.answer === "accepted" ? "Can't make it" : "Decline"}
                </Btn>
              ) : null}
            </View>
          ) : null}
        </View>
      ))}
      {p.more > 0 ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          color="$text3"
          paddingTop={10}
          testID={`${p.testID}-more`}
        >
          {`+${p.more} more`}
        </Text>
      ) : null}
    </View>
  );
}
