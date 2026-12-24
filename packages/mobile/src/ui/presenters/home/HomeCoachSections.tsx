import { t } from "@persistence/i18n";
import { View } from "@tamagui/core";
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
  PillButton,
  RowIcon,
  SectionHeading,
  TextAction,
} from "@/ui/components/composite";
import { IconCalendar, IconList } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";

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
  const t = useT();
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
        <PillButton
          onPress={p.onFillIn}
          accessibilityLabel={t("coach:homeCoach.fillInNamed", {
            title: item.title,
          })}
          testID={`home-coach-fill-${item.id}`}
        >
          {t("coach:homeCoach.fillIn")}
        </PillButton>
      }
    />
  );
}

/** The answer already given, or that the coach called it off. */
function sessionNote(item: HomeCoachSession): string | null {
  if (item.cancelled) return t("coach:calendar.status.cancelled");
  if (item.answer === "accepted") return t("coach:calendar.status.accepted");
  if (item.answer === "declined") return t("coach:calendar.status.declined");
  return null;
}

function SessionRow(p: {
  item: HomeCoachSession;
  first: boolean;
  onAnswer(answer: SessionAnswer): void;
}) {
  const t = useT();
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
                    ? t("coach:answers.cantNamed", { title: item.title })
                    : t("coach:answers.declineNamed", { title: item.title })
                }
                testID={`home-coach-decline-${item.id}`}
              >
                {item.answer === "accepted"
                  ? t("coach:answers.cant")
                  : t("coach:answers.decline")}
              </TextAction>
            ) : null}
            {item.answer !== "accepted" ? (
              <TextAction
                onPress={() => p.onAnswer("accepted")}
                accessibilityLabel={t("coach:answers.acceptNamed", {
                  title: item.title,
                })}
                testID={`home-coach-accept-${item.id}`}
              >
                {t("coach:answers.accept")}
              </TextAction>
            ) : null}
          </View>
        ) : null
      }
    />
  );
}

export function HomeCoachSections(p: HomeCoachSectionsProps) {
  const t = useT();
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
                      label: t("coach:homeCoach.planLink"),
                      accessibilityLabel: t("coach:homeCoach.plan"),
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
                title={t("coach:homeCoach.nothingDue")}
                detail={section.next}
                testID={`home-coach-clear-${id}`}
                trailing={
                  <TextAction
                    tone="trainer"
                    onPress={openPlan}
                    accessibilityLabel={t("coach:homeCoach.plan")}
                    testID={`home-coach-plan-${id}`}
                  >
                    {t("coach:homeCoach.planLink")}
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
