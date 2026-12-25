import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import type { ReactNode } from "react";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { translator } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";

import { Btn } from "@/ui/components/foundation/Btn";
import { IconCamera } from "@/ui/components/icons";
import { PhotoImage } from "@/ui/presenters/progressPhotos/PhotoTile";
import type {
  PastAnswer,
  PastResponseView,
} from "@/domain/services/athleteFormHistory.service";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * PER-154 — a past response, opened from the Coach tab's "Done and missed"
 * chevron (C10p). The canvas has no board for this page, so it reuses C4f's
 * pieces: "‹ Coach", the uppercase eyebrow, the display title, then the
 * coach's reply card and each question with its answer.
 */

export type PastPhoto = { uri: string; cacheKey: string };

export type PastFormResponsePresenterProps = {
  state: "loading" | "ready" | "missing";
  view: PastResponseView | null;
  /** View links by media id, once fetched; "failed" when the link wasn't given. */
  photos: Record<string, PastPhoto | "failed">;
  online: boolean;
  onClose(): void;
};

const english = translator("en");

/** New copy (PER-154). The English; the screen gets its own language. */
export const PHOTO_NEEDS_CONNECTION = english(
  "train:forms.past.photoNeedsConnection",
);
export const RESPONSE_GONE = english("train:forms.past.responseGone");
export const PHOTO_FAILED = english("train:forms.past.photoFailed");

function Photo(p: {
  photo: PastPhoto | "failed" | undefined;
  online: boolean;
}) {
  const t = useT();
  const { color } = usePalette();
  if (p.photo && p.photo !== "failed") {
    return (
      <View
        width={160}
        height={213}
        borderRadius={12}
        overflow="hidden"
        backgroundColor="$surface2"
      >
        <PhotoImage
          uri={p.photo.uri}
          cacheKey={p.photo.cacheKey}
          testID="past-response-photo"
        />
      </View>
    );
  }
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      testID="past-response-photo-pending"
    >
      <IconCamera size={16} color={color.$text3} />
      <Text fontFamily="$body" fontSize={13.5} color="$text3">
        {!p.online
          ? t("train:forms.past.photoNeedsConnection")
          : p.photo === "failed"
            ? t("train:forms.past.photoFailed")
            : t("train:forms.past.loadingPhoto")}
      </Text>
    </View>
  );
}

function Answer(p: {
  answer: PastAnswer;
  coachName: string | null;
  photo: ReactNode;
  first: boolean;
  testID: string;
}) {
  const { translated } = p.answer;
  const shown = useCoachText()(
    translated?.prompt ?? { original: p.answer.prompt },
    ...(translated?.picked ?? []),
  );
  const [prompt, ...picked] = shown.texts;
  return (
    <View
      paddingVertical={14}
      borderTopWidth={p.first ? 1 : 0}
      borderBottomWidth={1}
      borderColor="$border"
      gap={6}
      testID={p.testID}
    >
      <CoachText shown={shown} authorName={p.coachName}>
        <Text fontFamily="$body" fontSize={12.5} lineHeight={17} color="$text3">
          {prompt}
        </Text>
      </CoachText>
      {p.photo ?? (
        <Text
          fontFamily="$body"
          fontWeight="500"
          fontSize={15}
          lineHeight={21}
          color="$text"
        >
          {picked.length > 0 ? picked.join(", ") : p.answer.text}
        </Text>
      )}
    </View>
  );
}

export function PastFormResponsePresenter(p: PastFormResponsePresenterProps) {
  const t = useT();
  const { edge, wash } = usePalette();
  const insets = useSafeAreaInsets();
  const view = p.view;
  return (
    <ScreenShell
      template="pushed"
      title={t("train:forms.fill.title")}
      onBack={p.onClose}
      backLabel={t("train:forms.fill.backToCoach")}
      backTestID="past-close"
    >
      {p.state === "loading" ? (
        <View flex={1} testID="past-response-loading" />
      ) : p.state === "missing" || !view ? (
        <View
          flex={1}
          paddingHorizontal={20}
          paddingTop={24}
          gap={18}
          testID="past-response-missing"
        >
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={26}
            lineHeight={32}
            letterSpacing={-0.6}
            color="$text"
            accessibilityRole="header"
          >
            {t("train:forms.past.responseGone")}
          </Text>
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            onPress={p.onClose}
          >
            {t("train:forms.fill.backToCoach")}
          </Btn>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 12) + 24,
          }}
          testID="past-response"
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={11}
            lineHeight={14}
            letterSpacing={2.6}
            textTransform="uppercase"
            color="$accentTrainerText"
            testID="past-response-sent"
          >
            {view.sentLine}
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={26}
            lineHeight={32}
            letterSpacing={-0.6}
            color="$text"
            marginTop={8}
            accessibilityRole="header"
          >
            {view.title}
          </Text>
          {view.reply ? (
            <View
              marginTop={16}
              padding={14}
              borderRadius={14}
              backgroundColor={wash("accentTrainer", 0.08)}
              borderWidth={1}
              borderColor={edge("accentTrainer", 0.24)}
              gap={4}
              testID="past-response-reply"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={12.5}
                color="$accentTrainerText"
              >
                {view.reply.heading}
              </Text>
              <Text
                fontFamily="$body"
                fontSize={15}
                lineHeight={21}
                color="$text"
              >
                {view.reply.text}
              </Text>
            </View>
          ) : null}
          <View marginTop={18}>
            {view.answers.map((a, i) => (
              <Answer
                key={a.questionId}
                answer={a}
                coachName={view.coachName}
                photo={
                  a.photoMediaId ? (
                    <Photo photo={p.photos[a.photoMediaId]} online={p.online} />
                  ) : null
                }
                first={i === 0}
                testID={`past-answer-${i}`}
              />
            ))}
          </View>
        </ScrollView>
      )}
    </ScreenShell>
  );
}
