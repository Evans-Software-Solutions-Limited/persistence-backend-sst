import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import type { SessionAnswer } from "@/domain/models/coachCalendar";
import type {
  HomeCoachForm,
  HomeCoachSection,
  HomeCoachSession,
} from "@/domain/services/homeCoach.service";
import { initialsOf } from "@/shared/utils";
import {
  FlatRow,
  InitialsDisc,
  RowIcon,
  SectionHeading,
  TextAction,
} from "@/ui/components/composite";
import { IconCalendar, IconList } from "@/ui/components/icons";

/**
 * <HomeCoachSections> — "From <coach>" on Home (PER-247, canvas H1 and H3):
 * what's due today with its action, or one row that opens the plan when
 * nothing is. Someone with several coaches gets a section for each. Pure.
 */
export type HomeCoachSectionsProps = {
  sections: readonly HomeCoachSection[];
  onOpenPlan(relationshipId: string): void;
  onFillIn(requestId: string): void;
  onAnswer(sessionId: string, answer: SessionAnswer): void;
};

function FormRow(p: { item: HomeCoachForm; first: boolean; onFillIn(): void }) {
  const { item } = p;
  return (
    <FlatRow
      first={p.first}
      leading={<RowIcon icon={IconList} tone="trainer" />}
      title={item.title}
      detail={item.detail}
      detailTone={item.late ? "warning" : "muted"}
      testID={`home-coach-form-${item.id}`}
      trailing={
        <Pressable
          onPress={p.onFillIn}
          accessibilityRole="button"
          accessibilityLabel={`Fill in ${item.title}`}
          hitSlop={6}
          testID={`home-coach-fill-${item.id}`}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <View
            height={32}
            paddingHorizontal={14}
            borderRadius={10}
            justifyContent="center"
            style={{ backgroundColor: "rgba(167,139,250,0.14)" }}
          >
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={13}
              color="$accentTrainer"
            >
              Fill in
            </Text>
          </View>
        </Pressable>
      }
    />
  );
}

/** The answer already given, or that the coach called it off. */
function sessionNote(item: HomeCoachSession): string | null {
  if (item.cancelled) return "Cancelled";
  if (item.answer === "accepted") return "Accepted";
  if (item.answer === "declined") return "Declined";
  return null;
}

function SessionRow(p: {
  item: HomeCoachSession;
  first: boolean;
  onAnswer(answer: SessionAnswer): void;
}) {
  const { item } = p;
  const note = sessionNote(item);
  const open = item.canAnswer && !item.cancelled;
  return (
    <FlatRow
      first={p.first}
      leading={<RowIcon icon={IconCalendar} tone="trainer" />}
      title={item.title}
      detail={note ? `${note} · ${item.detail}` : item.detail}
      testID={`home-coach-session-${item.id}`}
      trailing={
        open ? (
          <View flexDirection="row" gap={4}>
            {item.answer !== "declined" ? (
              <TextAction
                tone="muted"
                onPress={() => p.onAnswer("declined")}
                accessibilityLabel={
                  item.answer === "accepted"
                    ? `Can't make it: ${item.title}`
                    : `Decline ${item.title}`
                }
                testID={`home-coach-decline-${item.id}`}
              >
                {item.answer === "accepted" ? "Can't make it" : "Decline"}
              </TextAction>
            ) : null}
            {item.answer !== "accepted" ? (
              <TextAction
                onPress={() => p.onAnswer("accepted")}
                accessibilityLabel={`Accept ${item.title}`}
                testID={`home-coach-accept-${item.id}`}
              >
                Accept
              </TextAction>
            ) : null}
          </View>
        ) : null
      }
    />
  );
}

export function HomeCoachSections(p: HomeCoachSectionsProps) {
  return (
    <>
      {p.sections.map((section) => {
        const id = section.relationshipId;
        const openPlan = () => p.onOpenPlan(id);
        return (
          <View key={id} gap={6} testID={`home-coach-${id}`}>
            <SectionHeading
              title={section.title}
              meta={section.due}
              link={
                section.items.length > 0
                  ? {
                      label: "Your plan ›",
                      accessibilityLabel: "Your plan",
                      tone: "trainer",
                      onPress: openPlan,
                      testID: `home-coach-plan-${id}`,
                    }
                  : null
              }
            />
            {section.items.length > 0 ? (
              <View>
                {section.items.map((item, i) =>
                  item.kind === "form" ? (
                    <FormRow
                      key={item.id}
                      item={item}
                      first={i === 0}
                      onFillIn={() => p.onFillIn(item.id)}
                    />
                  ) : (
                    <SessionRow
                      key={item.id}
                      item={item}
                      first={i === 0}
                      onAnswer={(answer) => p.onAnswer(item.id, answer)}
                    />
                  ),
                )}
              </View>
            ) : (
              <FlatRow
                first
                leading={
                  <InitialsDisc initials={initialsOf(section.coachName)} />
                }
                title="Nothing due today"
                detail={section.next}
                testID={`home-coach-clear-${id}`}
                trailing={
                  <TextAction
                    tone="trainer"
                    onPress={openPlan}
                    accessibilityLabel="Your plan"
                    testID={`home-coach-plan-${id}`}
                  >
                    Your plan ›
                  </TextAction>
                }
              />
            )}
          </View>
        );
      })}
    </>
  );
}
