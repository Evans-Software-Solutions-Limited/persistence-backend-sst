import { VersionPill } from "@/ui/presenters/coach/clientWorkoutParts";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useState } from "react";
import { Pressable } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { Text, View } from "@tamagui/core";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { Btn, Pill } from "@/ui/components/foundation";
import { IconCheck, IconChevronD, IconChevronR } from "@/ui/components/icons";
import type { ComingWorkout } from "@/domain/services/coachClientProgrammes.service";
import type { CompareRow } from "@/domain/services/coachForms.service";
import { REPLY_MAX } from "@/domain/models/coachForms";
import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import { NotTranslatedLine } from "@/ui/components/translation/TranslationLine";
import { FieldInput, OfflineNote } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * Review a response (PER-262, canvas C14h): each answer with the one before it
 * small on the right, the client's next workouts to change, and one pinned
 * reply that also marks it reviewed. With more than one earlier response the
 * coach picks which to compare with (C3.3). Text replies only.
 */
export type AnswerRowVM = CompareRow & {
  /** H9: the client typed it, and hasn't turned translation on. */
  notTranslated?: boolean;
};

export type FormResponsePresenterProps = {
  found: boolean;
  /** The client's name, the screen's title; null when it isn't known. */
  clientName: string | null;
  /** "Change Sam's training" and "Reply to Sam". */
  changeLabel: string;
  replyLabel: string;
  /** The client's Next and the one after; empty hides the section. */
  workouts: ComingWorkout[];
  /** "Sam's version". */
  versionLabel: string;
  onOpenWorkout: (workout: ComingWorkout) => void;
  title: string;
  dateLabel: string;
  late: boolean;
  reviewedLabel: string | null;
  rows: AnswerRowVM[];
  compareOptions: { id: string; label: string }[];
  compareId: string | null;
  onCompare: (id: string | null) => void;
  compareLabel: string | null;
  reply: string;
  onReply: (v: string) => void;
  existingReply: string | null;
  canMarkReviewed: boolean;
  onMarkReviewed: () => void;
  onSendReply: () => void;
  offline: boolean;
  onBack: () => void;
};

/**
 * One question, the latest answer and the earlier one. While either is
 * translated (PER-246), one line under the row stands for both.
 */
function AnswerRow({
  row: r,
  comparing,
}: {
  row: AnswerRowVM;
  comparing: boolean;
}) {
  const text = useCoachText();
  const shown = text(
    { original: r.latest, translation: r.latestTranslation },
    ...(comparing
      ? [{ original: r.previous ?? "", translation: r.previousTranslation }]
      : []),
  );
  const [latest, previous] = shown.texts;
  const testID = `form-response-row-${r.id}`;
  const cells = (
    <View flexDirection="row" alignItems="flex-end" gap={12}>
      <View flex={1} minWidth={0}>
        <Text fontFamily="$body" fontSize={12} lineHeight={16} color="$text3">
          {r.prompt}
        </Text>
        <Text
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color="$text"
        >
          {r.arrow ? `${latest} ${r.arrow}` : latest}
        </Text>
      </View>
      {comparing && previous ? (
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={18}
          color="$text3"
          maxWidth="40%"
          textAlign="right"
        >
          {previous}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View
      gap={r.notTranslated ? 6 : 0}
      paddingVertical={10}
      borderBottomWidth={1}
      borderBottomColor="$border"
      testID={testID}
    >
      {r.notTranslated ? (
        <>
          {cells}
          <NotTranslatedLine testID={`${testID}-not-translated`} />
        </>
      ) : (
        <CoachText shown={shown} authorName={null}>
          {cells}
        </CoachText>
      )}
    </View>
  );
}

/** C14h: from the answers to a workout in one tap. */
function WorkoutRow(p: {
  workout: ComingWorkout;
  versionLabel: string | null;
  onOpen: () => void;
}) {
  const { color } = usePalette();
  const { workout: w } = p;
  return (
    <Pressable
      onPress={p.onOpen}
      accessibilityRole="button"
      accessibilityLabel={[w.name, p.versionLabel, w.when?.text]
        .filter(Boolean)
        .join(", ")}
      testID={`form-response-workout-${w.workoutId}`}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={10}
        minHeight={56}
        paddingVertical={8}
        borderBottomWidth={1}
        borderBottomColor="$border"
      >
        <View flex={1} minWidth={0} gap={2}>
          <View flexDirection="row" flexWrap="wrap" alignItems="center" gap={8}>
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={15}
              lineHeight={20}
              color="$text"
              flexShrink={1}
            >
              {w.name}
            </Text>
            {p.versionLabel ? (
              <VersionPill>{p.versionLabel}</VersionPill>
            ) : null}
          </View>
          {w.when ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              color={w.when.tone === "next" ? "$accentTrainerBright" : "$text3"}
            >
              {w.when.text}
            </Text>
          ) : null}
        </View>
        <IconChevronR size={16} color={color.$text3} />
      </View>
    </Pressable>
  );
}

export function FormResponsePresenter(p: FormResponsePresenterProps) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [choosing, setChoosing] = useState(false);
  const typed = p.reply.trim().length > 0;
  const date = p.late
    ? t("coachTools:response.late", { date: p.dateLabel })
    : p.dateLabel;
  return (
    <ScreenShell
      template="pushed"
      title={t("coachTools:checkIns.title")}
      onBack={p.onBack}
      backLabel={t("coachTools:response.back")}
      backTestID="form-response-back"
      testID="form-response"
    >
      <KeyboardAvoider style={{ flex: 1 }}>
        <KeyboardAwareScroll
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 32,
          }}
          keyboardShouldPersistTaps="handled"
        >
          {!p.found ? (
            <Text
              fontFamily="$body"
              fontSize={14}
              color="$text3"
              testID="form-response-missing"
            >
              {t("coachTools:response.missing")}
            </Text>
          ) : (
            <>
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={11}
                lineHeight={14}
                letterSpacing={2.6}
                textTransform="uppercase"
                color="$accentTrainerText"
                testID="form-response-eyebrow"
              >
                {p.clientName ? `${p.title} · ${date}` : date}
              </Text>
              <Text
                fontFamily="$display"
                fontWeight="800"
                fontSize={28}
                lineHeight={34}
                letterSpacing={-1}
                color="$text"
                marginTop={4}
                accessibilityRole="header"
              >
                {p.clientName ?? p.title}
              </Text>
              {p.reviewedLabel ? (
                <Text
                  fontFamily="$body"
                  fontSize={12.5}
                  color="$successText"
                  marginTop={4}
                  testID="form-response-reviewed"
                >
                  {p.reviewedLabel}
                </Text>
              ) : null}
              {p.offline ? (
                <OfflineNote testID="form-response-offline" />
              ) : null}

              {p.compareOptions.length > 1 ? (
                <Pressable
                  style={{ alignSelf: "flex-end" }}
                  onPress={() => setChoosing((v) => !v)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: choosing }}
                  accessibilityLabel={t("coachTools:response.compareWith", {
                    date:
                      p.compareLabel ?? t("coachTools:response.compareNothing"),
                  })}
                  testID="form-response-compare"
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={4}
                    minHeight={44}
                  >
                    <Text
                      fontFamily="$body"
                      fontWeight="600"
                      fontSize={12}
                      color="$accentTrainerText"
                    >
                      {p.compareLabel
                        ? t("coachTools:response.versus", {
                            date: p.compareLabel,
                          })
                        : t("coachTools:response.compare")}
                    </Text>
                    <IconChevronD size={14} color={color.$accentTrainerText} />
                  </View>
                </Pressable>
              ) : null}
              {choosing ? (
                <View
                  paddingVertical={4}
                  testID="form-response-compare-options"
                >
                  {[
                    { id: "", label: t("coachTools:response.noComparison") },
                    ...p.compareOptions,
                  ].map((o) => {
                    const on = (p.compareId ?? "") === o.id;
                    return (
                      <Pressable
                        key={o.id || "none"}
                        onPress={() => {
                          p.onCompare(o.id || null);
                          setChoosing(false);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        testID={`form-response-compare-${o.id || "none"}`}
                      >
                        <View
                          flexDirection="row"
                          alignItems="center"
                          minHeight={44}
                          gap={8}
                        >
                          <Text
                            flex={1}
                            fontFamily="$body"
                            fontSize={14}
                            color={on ? "$accentTrainerBright" : "$text"}
                          >
                            {o.label}
                          </Text>
                          {on ? (
                            <IconCheck
                              size={14}
                              color={color.$accentTrainerText}
                            />
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              {p.rows.map((r) => (
                <AnswerRow
                  key={r.id}
                  row={r}
                  comparing={p.compareId !== null}
                />
              ))}

              {p.existingReply ? (
                <View
                  marginTop={16}
                  padding={12}
                  borderRadius={12}
                  backgroundColor="$surface2"
                  testID="form-response-existing-reply"
                >
                  <Text
                    fontFamily="$body"
                    fontWeight="600"
                    fontSize={12}
                    color="$text3"
                  >
                    {t("coachTools:response.youReplied")}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize={14}
                    color="$text"
                    marginTop={4}
                  >
                    {p.existingReply}
                  </Text>
                </View>
              ) : null}
              {p.workouts.length > 0 ? (
                <View marginTop={20} testID="form-response-workouts">
                  <Text
                    fontFamily="$body"
                    fontWeight="700"
                    fontSize={15}
                    lineHeight={20}
                    color="$text"
                    accessibilityRole="header"
                  >
                    {p.changeLabel}
                  </Text>
                  {p.workouts.map((w) => (
                    <WorkoutRow
                      key={w.workoutId}
                      workout={w}
                      versionLabel={w.ownVersion ? p.versionLabel : null}
                      onOpen={() => p.onOpenWorkout(w)}
                    />
                  ))}
                </View>
              ) : null}
            </>
          )}
        </KeyboardAwareScroll>
        {p.found ? (
          <View
            gap={10}
            paddingHorizontal={20}
            paddingTop={14}
            paddingBottom={14 + insets.bottom}
            borderTopWidth={1}
            borderColor="$border"
          >
            <FieldInput
              value={p.reply}
              onChangeText={p.onReply}
              placeholder={p.replyLabel}
              accessibilityLabel={p.replyLabel}
              multiline
              pill
              maxLength={REPLY_MAX}
              testID="form-response-reply"
            />
            {p.canMarkReviewed && !typed ? (
              <Btn
                tone="trainer"
                size="lg"
                full
                onPress={p.onMarkReviewed}
                testID="form-response-mark"
              >
                {t("coachTools:response.markReviewed")}
              </Btn>
            ) : (
              <Btn
                tone="trainer"
                size="lg"
                full
                disabled={!typed}
                onPress={p.onSendReply}
                testID="form-response-send"
              >
                {p.canMarkReviewed
                  ? t("coach:clientWorkout.checkIn.send")
                  : t("coachTools:response.sendReply")}
              </Btn>
            )}
          </View>
        ) : null}
      </KeyboardAvoider>
    </ScreenShell>
  );
}
