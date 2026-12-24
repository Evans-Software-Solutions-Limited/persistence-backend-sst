import { ScreenShell } from "@/ui/components/ScreenShell";
import { useState } from "react";
import { Pressable } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { Text, View } from "@tamagui/core";

import { Btn } from "@/ui/components/foundation";
import { IconCheck, IconChevronD } from "@/ui/components/icons";
import type { CompareRow } from "@/domain/services/coachForms.service";
import { REPLY_MAX } from "@/domain/models/coachForms";
import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import { NotTranslatedLine } from "@/ui/components/translation/TranslationLine";
import { FieldInput, FieldLabel, OfflineNote, StatusPill } from "./kit";
import { useT } from "@/ui/hooks/useT";

/**
 * Review a response (C3.3 on iPhone): each answer against any earlier
 * response of the same form ("vs {date} ▾"), Mark reviewed, and a reply.
 * Text replies only (no voice replies; BRIEF).
 */
export type AnswerRowVM = CompareRow & {
  /** H9: the client typed it, and hasn't turned translation on. */
  notTranslated?: boolean;
};

export type FormResponsePresenterProps = {
  found: boolean;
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
 * translated (PER-246), one line under the row stands for both, so the columns
 * keep their widths.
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
    <>
      <Text flex={1.2} fontFamily="$body" fontSize={13} color="$text2">
        {r.prompt}
      </Text>
      <Text
        flex={1}
        fontFamily="$body"
        fontWeight="600"
        fontSize={13}
        color="$text"
      >
        {r.arrow ? `${latest} ${r.arrow}` : latest}
      </Text>
      {comparing ? (
        <Text flex={1} fontFamily="$body" fontSize={13} color="$text3">
          {previous}
        </Text>
      ) : null}
    </>
  );
  if (r.notTranslated) {
    return (
      <View
        gap={6}
        paddingVertical={10}
        borderBottomWidth={1}
        borderBottomColor="$border"
        testID={testID}
      >
        <View flexDirection="row" alignItems="flex-start" gap={8}>
          {cells}
        </View>
        <NotTranslatedLine testID={`${testID}-not-translated`} />
      </View>
    );
  }
  if (!shown.line) {
    return (
      <View
        flexDirection="row"
        alignItems="flex-start"
        gap={8}
        paddingVertical={10}
        borderBottomWidth={1}
        borderBottomColor="$border"
        testID={testID}
      >
        {cells}
      </View>
    );
  }
  return (
    <View
      paddingVertical={10}
      borderBottomWidth={1}
      borderBottomColor="$border"
      testID={testID}
    >
      <CoachText shown={shown} authorName={null}>
        <View flexDirection="row" alignItems="flex-start" gap={8}>
          {cells}
        </View>
      </CoachText>
    </View>
  );
}

export function FormResponsePresenter(p: FormResponsePresenterProps) {
  const t = useT();
  const [choosing, setChoosing] = useState(false);
  return (
    <ScreenShell
      template="pushed"
      title={t("coachTools:checkIns.title")}
      onBack={p.onBack}
      backLabel={t("coachTools:response.back")}
      backTestID="form-response-back"
      testID="form-response"
    >
      <KeyboardAwareScroll
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 140,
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
            <View flexDirection="row" alignItems="center" gap={8}>
              <Text
                flex={1}
                fontFamily="$display"
                fontWeight="800"
                fontSize={24}
                lineHeight={30}
                letterSpacing={-0.5}
                color="$text"
                accessibilityRole="header"
              >
                {p.title}
              </Text>
              {p.reviewedLabel === null ? (
                <StatusPill
                  tone="review"
                  text={t("coachTools:checkIns.toReview")}
                  testID="form-response-to-review"
                />
              ) : null}
            </View>
            <Text fontFamily="$body" fontSize={13} color="$text3">
              {p.late
                ? t("coachTools:response.late", { date: p.dateLabel })
                : p.dateLabel}
            </Text>
            {p.reviewedLabel ? (
              <Text
                fontFamily="$body"
                fontSize={12.5}
                color="$success"
                marginTop={4}
                testID="form-response-reviewed"
              >
                {p.reviewedLabel}
              </Text>
            ) : null}
            {p.offline ? <OfflineNote testID="form-response-offline" /> : null}

            <View
              flexDirection="row"
              alignItems="center"
              marginTop={16}
              paddingBottom={8}
              borderBottomWidth={1}
              borderBottomColor="$border2"
            >
              <Text
                flex={1.2}
                fontFamily="$body"
                fontWeight="600"
                fontSize={11}
                letterSpacing={1.4}
                textTransform="uppercase"
                color="$text3"
              >
                {t("coachTools:editor.question")}
              </Text>
              <Text
                flex={1}
                fontFamily="$body"
                fontWeight="600"
                fontSize={11}
                letterSpacing={1.4}
                textTransform="uppercase"
                color="$text3"
              >
                {t("coachTools:response.latest")}
              </Text>
              {p.compareOptions.length > 0 ? (
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() => setChoosing((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={t("coachTools:response.compareWith", {
                    date:
                      p.compareLabel ?? t("coachTools:response.compareNothing"),
                  })}
                  testID="form-response-compare"
                >
                  <View flexDirection="row" alignItems="center" gap={4}>
                    <Text
                      fontFamily="$body"
                      fontWeight="600"
                      fontSize={12}
                      color="$accentTrainer"
                      numberOfLines={1}
                    >
                      {p.compareLabel
                        ? t("coachTools:response.versus", {
                            date: p.compareLabel,
                          })
                        : t("coachTools:response.compare")}
                    </Text>
                    <IconChevronD size={14} color="#A78BFA" />
                  </View>
                </Pressable>
              ) : null}
            </View>
            {choosing ? (
              <View paddingVertical={4} testID="form-response-compare-options">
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
                        paddingVertical={9}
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
                        {on ? <IconCheck size={14} color="#A78BFA" /> : null}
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
                comparing={p.compareOptions.length > 0}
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
            <FieldLabel>{t("coachTools:response.reviewAndReply")}</FieldLabel>
            <FieldInput
              value={p.reply}
              onChangeText={p.onReply}
              placeholder={t("coachTools:response.replyPlaceholder")}
              accessibilityLabel={t("coachTools:response.reply")}
              multiline
              maxLength={REPLY_MAX}
              testID="form-response-reply"
            />
            <View flexDirection="row" gap={8} marginTop={12}>
              <View flex={1}>
                <Btn
                  variant="outline"
                  tone="trainer"
                  full
                  disabled={!p.canMarkReviewed}
                  onPress={p.onMarkReviewed}
                  testID="form-response-mark"
                >
                  {t("coachTools:response.markReviewed")}
                </Btn>
              </View>
              <View flex={1}>
                <Btn
                  variant="filled"
                  tone="trainer"
                  full
                  disabled={p.reply.trim().length === 0}
                  onPress={p.onSendReply}
                  testID="form-response-send"
                >
                  {t("coachTools:response.sendReply")}
                </Btn>
              </View>
            </View>
          </>
        )}
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
