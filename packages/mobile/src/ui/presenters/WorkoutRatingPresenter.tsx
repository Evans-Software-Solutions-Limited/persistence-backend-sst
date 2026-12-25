/**
 * WorkoutRatingPresenter — post-Complete rating + workout-notes
 * capture screen.
 *
 * Ported 1:1 from
 * `persistence-mobile/components/workouts/WorkoutRatingScreen/WorkoutRatingScreen.tsx`:
 *   - SemiCircleSlider drives the 1-10 difficulty scale (legacy uses
 *     a bespoke 250-LOC top-semicircle SVG slider; ported verbatim
 *     into `@/ui/components/workouts/SemiCircleSlider`).
 *   - The app header (PER-242) in place of legacy's "← Back" text.
 *   - Difficulty band 3-4 uses `Colors.info.DEFAULT` (V2 was
 *     incorrectly using `Colors.primary.DEFAULT` before).
 *
 * Tap Submit → container fires `completeSessionCommand({ rating,
 * notes })` → routes to `/(app)/session/summary`.
 *
 * Spec: specs/05-active-session/requirements.md STORY-006 AC
 *       "Confirmation to save session"
 */

import { t as translate } from "@persistence/i18n";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import {
  TogetherAthleteAvatar,
  type TogetherAvatarTone,
} from "./TogetherAthleteAvatar";
import React, { useState, type ReactNode } from "react";
import { Keyboard, Platform, Text, TouchableOpacity, View } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { useT } from "@/ui/hooks/useT";
import { darkColours } from "@/ui/theme/colours";
import { themed, themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { SemiCircleSlider } from "@/ui/components/workouts/SemiCircleSlider";

const MIN_RATING = 1;
const MAX_RATING = 10;

export const getDifficultyMessage = (rating: number): string => {
  if (rating <= 2) return translate("train:sessionRating.tooEasy");
  if (rating <= 4) return translate("train:sessionRating.easy");
  if (rating <= 6) return translate("train:sessionRating.moderate");
  if (rating <= 8) return translate("train:sessionRating.hard");
  return translate("train:sessionRating.extremelyHard");
};

// 05.6: RPE band → design-system token mapping (design.md § WorkoutRating
// RPE_BAND_TONES): easy → $success, moderate → $info, hard → $warning,
// veryHard → $ember, maximal → $error. Band boundaries preserved from the
// legacy port (1-2 / 3-4 / 5-6 / 7-8 / 9-10).
const difficultyTone = (rating: number) => {
  if (rating <= 2) return "success";
  if (rating <= 4) return "info";
  if (rating <= 6) return "warning";
  if (rating <= 8) return "ember";
  return "error";
};

/** Dark only, for screens not yet converted (PER-261). */
export const getDifficultyColor = (rating: number): string =>
  darkColours[`$${difficultyTone(rating)}`];

/** A band's colours in the current mode: fill, words, lines and rim. */
export const useDifficultyColours = themed(({ color }) => (rating: number) => {
  const tone = difficultyTone(rating);
  return {
    fill: color[`$${tone}`],
    text: color[`$${tone}Text`],
    line: color[`$${tone}Line`],
    edge: color[`$${tone}Edge`],
  };
});

export type WorkoutRatingPresenterProps = {
  isLoading?: boolean;
  group?: readonly {
    id: string;
    name: string;
    own: boolean;
    /** The name behind the avatar, where `name` says "You". */
    avatarName?: string;
    tone?: TogetherAvatarTone;
    avatarUrl?: string | null;
  }[];
  initialNotes?: string;
  initialRating?: number;
  onSubmit: (rating: number, notes: string) => void;
  onBack: () => void;
  onDiscard?: () => void;
  /** One phone (PER-254, canvas A9 and A11): the same screen in other words. */
  onePhone?: {
    title?: string;
    subtitle?: string;
    backLabel?: string;
    /** Under the subtitle: whose rating this is. */
    badge?: ReactNode;
    /** What a partner's row in the group says, and the line under the group. */
    partnerNote?: string;
    groupNote?: string;
    submitLabel?: string;
    /** A partner's rating carries no notes. */
    hideNotes?: boolean;
    onSkip?: () => void;
  };
};

export function WorkoutRatingPresenter(props: WorkoutRatingPresenterProps) {
  const t = useT();
  const [rating, setRating] = useState(props.initialRating ?? MIN_RATING);
  const [notes, setNotes] = useState(props.initialNotes ?? "");
  const one = props.onePhone;
  const accent = useDifficultyColours()(rating);
  const { color, pick } = usePalette();
  const styles = useStyles();
  const message = getDifficultyMessage(rating);

  const handleSubmit = () => {
    Keyboard.dismiss();
    props.onSubmit(rating, notes.trim());
  };

  // iOS presents this route as a page sheet, already below the status bar.
  // Android presents a "modal" full screen and edge to edge, so the header
  // (Back and a Together athlete's Discard) sat under the status bar.
  return (
    <ScreenShell
      template="pushed"
      topInset={Platform.OS === "android"}
      title={one?.title ?? t("train:sessionRating.title")}
      onBack={props.onBack}
      backLabel={one?.backLabel ?? t("train:sessionRating.back")}
      backTestID="workout-rating-back"
      testID="workout-rating-screen"
      action={
        one?.onSkip ? (
          <HeaderTextButton
            label={t("train:sessionRating.skip")}
            tone="quiet"
            onPress={one.onSkip}
            disabled={props.isLoading}
            testID="workout-rating-skip"
          />
        ) : undefined
      }
    >
      {/* PER-68: this route is an iOS page-sheet modal, so the sheet sits
            below the top of the window. The keyboard-aware scroll measures the
            focused notes field in WINDOW coordinates, so it scrolls it clear
            of the keyboard here as on any screen (a keyboard-avoiding view
            measures its frame relative to its parent and under-padded). */}
      <KeyboardAwareScroll
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        testID="workout-rating-scroll"
      >
        {props.onDiscard && (
          <TouchableOpacity
            onPress={props.onDiscard}
            disabled={props.isLoading}
            accessibilityLabel={t("train:sessionRating.discard")}
            testID="workout-rating-discard"
            style={styles.discard}
          >
            <Text style={{ color: color.$errorText }}>
              {t("train:sessionRating.discard")}
            </Text>
          </TouchableOpacity>
        )}
        <Text style={styles.subtitle}>
          {one?.subtitle ?? t("train:sessionRating.subtitle")}
        </Text>
        {one?.badge}

        {!!props.group?.length && (
          <View
            testID="together-group-rating"
            style={{ alignSelf: "stretch", gap: 10, marginBottom: 20 }}
          >
            <Text
              style={{ color: color.$text, fontSize: 17, fontWeight: "600" }}
            >
              {t("train:sessionRating.finishingTogether")}
            </Text>
            {props.group.map((member) => (
              <View
                key={member.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <TogetherAthleteAvatar
                  name={member.avatarName ?? member.name}
                  selected={member.own}
                  tone={member.tone}
                  avatarUrl={member.avatarUrl}
                />
                <Text style={{ color: color.$text, flex: 1 }}>
                  {member.name}
                </Text>
                <Text style={{ color: color.$text2, fontSize: 12 }}>
                  {member.own
                    ? t("train:sessionRating.yourRating")
                    : (one?.partnerNote ??
                      t("train:sessionRating.ratesOnPhone"))}
                </Text>
              </View>
            ))}
            <Text style={{ color: color.$text2, fontSize: 12 }}>
              {one?.groupNote ?? t("train:sessionRating.groupNote")}
            </Text>
          </View>
        )}
        <Text style={styles.question}>{t("train:sessionRating.question")}</Text>

        <View
          style={styles.sliderContainer}
          onStartShouldSetResponder={() => {
            Keyboard.dismiss();
            return false;
          }}
        >
          <SemiCircleSlider
            minValue={MIN_RATING}
            maxValue={MAX_RATING}
            value={rating}
            onValueChange={(value) => {
              Keyboard.dismiss();
              setRating(value);
            }}
            activeColor={accent.line}
            renderLabel={(val) => (
              <View style={styles.ratingDisplay}>
                <Text style={[styles.ratingValue, { color: accent.text }]}>
                  {val}
                </Text>
                <Text style={styles.ratingMax}>/ {MAX_RATING}</Text>
              </View>
            )}
          />
        </View>

        <View style={styles.difficultyContainer}>
          <Text
            style={[styles.difficultyMessage, { color: accent.text }]}
            testID="workout-rating-message"
          >
            {message}
          </Text>
        </View>

        {!one?.hideNotes && (
          <View style={styles.notesContainer}>
            <Text style={styles.notesLabel}>
              {t("train:sessionRating.notesLabel")}
            </Text>
            <TextInput
              style={styles.notesInput}
              placeholder={t("train:sessionRating.notesPlaceholder")}
              placeholderTextColor={color.$placeholder}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={6}
              textAlignVertical="top"
              editable={!props.isLoading}
              testID="workout-rating-notes"
            />
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.submitButton,
            { backgroundColor: accent.fill },
            pick(null, {
              outlineWidth: 1,
              outlineColor: accent.edge,
              outlineOffset: -1,
            }),
            props.isLoading && styles.submitButtonDisabled,
          ]}
          onPress={handleSubmit}
          disabled={props.isLoading}
          testID="workout-rating-submit"
        >
          <Text style={styles.submitLabel}>
            {props.isLoading
              ? t("train:sessionRating.submitting")
              : (one?.submitLabel ?? t("train:sessionRating.submit"))}
          </Text>
        </TouchableOpacity>
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}

const useStyles = themedStyles(({ color }) => ({
  flex: { flex: 1 },
  content: {
    width: "100%",
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 16,
    paddingBottom: 32,
  },
  discard: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center" },
  subtitle: {
    fontSize: 16,
    fontWeight: "400",
    lineHeight: 24,
    color: color.$text2,
    textAlign: "center",
  },
  question: {
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
    color: color.$text,
    textAlign: "center",
    marginTop: 24,
  },
  sliderContainer: {
    width: "100%",
    alignItems: "center",
    marginVertical: 24,
  },
  ratingDisplay: {
    flexDirection: "row",
    alignItems: "baseline",
    overflow: "visible",
    paddingVertical: 4,
  },
  ratingValue: {
    color: color.$text,
    fontSize: 48,
    fontWeight: "700",
    includeFontPadding: false,
    textAlignVertical: "center",
    lineHeight: 56,
    overflow: "visible",
    paddingTop: 0,
    paddingBottom: 0,
  },
  ratingMax: {
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 28,
    color: color.$text3,
    marginLeft: 4,
  },
  difficultyContainer: {
    // Negative top margin pulls the difficulty caption tight against
    // the slider's label overlay (legacy parity — line 206 of
    // WorkoutRatingScreen).
    marginTop: -20,
  },
  difficultyMessage: {
    fontSize: 20,
    lineHeight: 28,
    color: color.$text,
    fontWeight: "600",
    textAlign: "center",
  },
  notesContainer: {
    width: "100%",
    marginTop: 16,
  },
  notesLabel: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text3,
    marginBottom: 8,
  },
  notesInput: {
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 20,
    color: color.$text,
    backgroundColor: color.$surface2,
    borderRadius: 12,
    padding: 16,
    minHeight: 100,
    borderWidth: 1,
    borderColor: color.$border,
  },
  submitButton: {
    width: "100%",
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 14,
    alignItems: "center",
    marginTop: 24,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitLabel: {
    fontSize: 16,
    lineHeight: 24,
    // Dark ink on the vivid difficulty-accent fill (the new band tokens are
    // lighter than the legacy palette → light text would fail contrast).
    color: color.$ink,
    fontWeight: "700",
  },
}));
