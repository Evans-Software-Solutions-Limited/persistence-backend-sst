import { CoachText, useCoachText } from "@/ui/components/translation/CoachText";
import type { ShownCoachText } from "@/domain/services/coachText.service";
import { TranslationPrompt } from "@/ui/components/translation/TranslationPrompt";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, type ScrollViewInstance } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { Text, View } from "@tamagui/core";

import { Btn } from "@/ui/components/foundation/Btn";
import { Note } from "@/ui/presenters/coachForms/kit";
import { type AnswerValue } from "@/domain/models/athleteForms";
import type { Question } from "@/domain/models/coachForms";
import type { ProgressPhotoPose } from "@/domain/models/progressPhotos";
import type { FilledRow } from "@/domain/services/formPrefill.service";
import { QuestionInput } from "./QuestionInput";
import { useT } from "@/ui/hooks/useT";

/**
 * PER-130 — canvas C4f: filling in a form from the Coach tab. The whole
 * form is one scrolling page, so questions can be answered in any order
 * (Brad, Dec 2026; was one question per screen). "‹ Coach" and "Saved" on
 * top, a progress bar and "Weekly check-in · 3 of 8 answered", "Filled for
 * you", every question with its answer, then Send pinned at the bottom.
 * Also the 409 state: "This check-in is no longer needed".
 */

export type FormFillQuestion = {
  question: Question;
  value: AnswerValue;
  error: string | null;
  /** "Filled for you · from Train" while a filled-in answer is unchanged. */
  prefillNote: string | null;
};

export type FormFillPresenterProps = {
  state: "loading" | "form" | "closed" | "waiting" | "missing";
  formTitle: string;
  /** The coach's name, for the options of a translated question. */
  coachName?: string | null;
  questions: readonly FormFillQuestion[];
  /** How many questions have an answer ("3 of 8 answered"). */
  answered: number;
  /** "Saved" once the draft is on the phone. */
  saved: boolean;
  busy: boolean;
  banner: string | null;
  /** PER-154 C4f "Filled for you": filled-in answers; a tap scrolls to one. */
  filled: readonly FilledRow[];
  /** Scroll to this question (the first with an error); a new object asks again. */
  scrollTo: { index: number } | null;
  onChange(index: number, value: AnswerValue): void;
  /** A pose for a progress-photos question; none for a plain photo. */
  onAddPhoto(index: number, pose?: ProgressPhotoPose): void;
  onSend(): void;
  onClose(): void;
  /** PER-246 (H6): offer translation above Send. Send never waits for it. */
  translationOffer?: { title: string; body: string; onTurnOn(): void } | null;
};

/** Space kept above a question scrolled to. */
const SCROLL_MARGIN = 16;

/**
 * C4f "Filled for you": an eyebrow, then one hairline key/value row per
 * filled-in answer, from Train or Body. The prompt sits on the left in
 * grey; the answer and its source ("4 sessions · from Train") on the right
 * in Geist Mono 600, cyan. No card (PER-181). Tapping a row scrolls to that
 * question to change it.
 */
function FilledForYou(p: {
  rows: readonly FilledRow[];
  onOpen(index: number): void;
}) {
  const t = useT();
  return (
    <View marginTop={16} testID="form-fill-filled">
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={11}
        lineHeight={14}
        letterSpacing={2.6}
        textTransform="uppercase"
        color="$text3"
        marginBottom={8}
      >
        {t("train:forms.fill.filledForYou")}
      </Text>
      {p.rows.map((r) => (
        <Pressable
          key={r.index}
          onPress={() => p.onOpen(r.index)}
          accessibilityRole="button"
          accessibilityLabel={t("train:forms.fill.filledRowLabel", {
            prompt: r.prompt,
            detail: r.detail,
          })}
          testID={`form-fill-filled-${r.index}`}
        >
          <View
            flexDirection="row"
            justifyContent="space-between"
            gap={12}
            paddingVertical={8}
            borderBottomWidth={1}
            borderBottomColor="$border"
            testID={`form-fill-filled-row-${r.index}`}
          >
            <Text
              flexShrink={1}
              fontFamily="$body"
              fontSize={13}
              lineHeight={18}
              color="$text3"
            >
              {r.prompt}
            </Text>
            <Text
              flexShrink={1}
              fontFamily="$mono"
              fontWeight="600"
              fontSize={13}
              lineHeight={18}
              color="$primaryBright"
              textAlign="right"
              testID={`form-fill-filled-value-${r.index}`}
            >
              {r.detail}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** One question: its prompt, help, answer, and any note or error under it. */
function QuestionBlock(p: {
  index: number;
  item: FormFillQuestion;
  /** Its prompt, help and options as shown, in that order. */
  shown: ShownCoachText;
  coachName: string | null;
  onChange(index: number, value: AnswerValue): void;
  onAddPhoto(index: number, pose?: ProgressPhotoPose): void;
  onLayout(index: number, y: number): void;
}) {
  const { index, item } = p;
  const [prompt = "", help = "", ...optionLabels] = p.shown.texts;
  return (
    <View
      marginTop={28}
      onLayout={(e) => p.onLayout(index, e.nativeEvent.layout.y)}
      testID={`form-fill-q${index}`}
    >
      <CoachText shown={p.shown} authorName={p.coachName}>
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={20}
          lineHeight={26}
          letterSpacing={-0.4}
          color="$text"
          marginBottom={4}
          accessibilityRole="header"
        >
          {prompt}
        </Text>
        {help ? (
          <Text
            fontFamily="$body"
            fontSize={13.5}
            lineHeight={19}
            color="$text2"
          >
            {help}
          </Text>
        ) : null}
      </CoachText>
      <View marginTop={14}>
        <QuestionInput
          // Its options stay the coach's own: they are what an answer sends.
          question={{ ...item.question, prompt }}
          optionLabels={optionLabels}
          value={item.value}
          onChange={(v) => p.onChange(index, v)}
          onAddPhoto={(pose) => p.onAddPhoto(index, pose)}
          testID={`form-fill-answer-${index}`}
        />
      </View>
      {item.prefillNote ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={17}
          color="$text3"
          marginTop={8}
          testID={`form-fill-prefill-note-${index}`}
        >
          {item.prefillNote}
        </Text>
      ) : null}
      {item.error ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          lineHeight={17}
          color="$errorText"
          marginTop={8}
          accessibilityRole="alert"
          testID={`form-fill-error-${index}`}
        >
          {item.error}
        </Text>
      ) : null}
    </View>
  );
}

function Message(p: { title: string; onClose(): void; testID: string }) {
  const t = useT();
  return (
    <View
      flex={1}
      paddingHorizontal={20}
      paddingTop={24}
      gap={18}
      testID={p.testID}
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
        {p.title}
      </Text>
      <Btn variant="filled" tone="trainer" size="lg" full onPress={p.onClose}>
        {t("train:forms.fill.backToCoach")}
      </Btn>
    </View>
  );
}

function FormPage(p: FormFillPresenterProps) {
  const t = useT();
  const read = useCoachText();
  const shown = p.questions.map(({ question: q }) =>
    read(
      { original: q.prompt, translation: q.translations?.prompt },
      { original: q.help ?? "", translation: q.translations?.help },
      ...(q.options ?? []).map((original, i) => ({
        original,
        translation: q.translations?.options?.[i],
      })),
    ),
  );
  const total = p.questions.length;
  const progress = total > 0 ? p.answered / total : 0;
  const insets = useSafeAreaInsets();
  const footerPad = Math.max(insets.bottom, 12) + 22;
  const [footerHeight, setFooterHeight] = useState(8 + 52 + footerPad);

  // Scrolling to a question: its top in the scroll's content, once laid
  // out. A scroll asked for before then waits for that question's layout.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const tops = useRef(new Map<number, number>());
  const pending = useRef<number | null>(null);
  const scrollToQuestion = useCallback((index: number) => {
    const y = tops.current.get(index);
    if (y === undefined) {
      pending.current = index;
      return;
    }
    pending.current = null;
    scrollRef.current?.scrollTo({
      y: Math.max(y - SCROLL_MARGIN, 0),
      animated: true,
    });
  }, []);
  const onQuestionLayout = useCallback(
    (index: number, y: number) => {
      tops.current.set(index, y);
      if (pending.current === index) scrollToQuestion(index);
    },
    [scrollToQuestion],
  );
  useEffect(() => {
    if (p.scrollTo) scrollToQuestion(p.scrollTo.index);
  }, [p.scrollTo, scrollToQuestion]);

  return (
    <KeyboardAvoider style={{ flex: 1 }}>
      <KeyboardAwareScroll
        ref={scrollRef}
        bottomOffset={clearFooter(footerHeight)}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 24,
        }}
        keyboardShouldPersistTaps="handled"
        testID="form-fill"
      >
        <View
          height={4}
          borderRadius={9999}
          backgroundColor="$surface3"
          marginBottom={18}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: total, now: p.answered }}
        >
          <View
            height={4}
            borderRadius={9999}
            backgroundColor="$accentTrainerLine"
            width={`${Math.round(progress * 100)}%`}
            testID="form-fill-progress"
          />
        </View>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$accentTrainerText"
          testID="form-fill-eyebrow"
        >
          {t("train:forms.fill.progress", {
            title: p.formTitle,
            answered: p.answered,
            total,
          })}
        </Text>
        {p.filled.length > 0 ? (
          <FilledForYou
            rows={p.filled.map((r) => ({
              ...r,
              prompt: shown[r.index]?.texts[0] ?? r.prompt,
            }))}
            onOpen={scrollToQuestion}
          />
        ) : null}
        {p.questions.map((item, index) => (
          <QuestionBlock
            key={item.question.id}
            index={index}
            item={item}
            shown={shown[index]!}
            coachName={p.coachName ?? null}
            onChange={p.onChange}
            onAddPhoto={p.onAddPhoto}
            onLayout={onQuestionLayout}
          />
        ))}
      </KeyboardAwareScroll>
      <View onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}>
        {p.translationOffer ? (
          <TranslationPrompt {...p.translationOffer} />
        ) : null}
        <View paddingHorizontal={20} paddingTop={8} paddingBottom={footerPad}>
          {p.banner ? (
            <View marginBottom={10}>
              <Note testID="form-fill-banner">{p.banner}</Note>
            </View>
          ) : null}
          <Btn
            variant="filled"
            tone="trainer"
            size="lg"
            full
            onPress={p.onSend}
            disabled={p.busy}
            accessibilityState={{ disabled: p.busy, busy: p.busy }}
            testID="form-fill-send"
          >
            {p.busy
              ? t("train:forms.fill.sending")
              : t("train:forms.fill.send")}
          </Btn>
        </View>
      </View>
    </KeyboardAvoider>
  );
}

export function FormFillPresenter(p: FormFillPresenterProps) {
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={t("train:forms.fill.title")}
      onBack={p.onClose}
      backLabel={t("train:forms.fill.backToCoach")}
      backTestID="form-fill-close"
      action={
        p.state === "form" && p.saved ? (
          <Text
            fontFamily="$body"
            fontWeight="500"
            fontSize={12}
            color="$text3"
            paddingRight={10}
            testID="form-fill-saved"
          >
            {t("train:forms.fill.saved")}
          </Text>
        ) : undefined
      }
    >
      {p.state === "loading" ? (
        <View flex={1} testID="form-fill-loading" />
      ) : p.state === "waiting" ? (
        <Message
          title={t("train:forms.fill.waiting")}
          onClose={p.onClose}
          testID="form-fill-waiting"
        />
      ) : p.state === "closed" ? (
        <Message
          title={t("train:forms.noLongerNeeded")}
          onClose={p.onClose}
          testID="form-fill-closed"
        />
      ) : p.state === "missing" || p.questions.length === 0 ? (
        <Message
          title={t("train:forms.noLongerNeeded")}
          onClose={p.onClose}
          testID="form-fill-missing"
        />
      ) : (
        <FormPage {...p} />
      )}
    </ScreenShell>
  );
}
