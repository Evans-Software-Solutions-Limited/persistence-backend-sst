import { ScreenShell } from "@/ui/components/ScreenShell";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { usePalette } from "@/ui/theme/ColourMode";
import { WarnNote } from "./coaching/coachingKit";
import { useT } from "@/ui/hooks/useT";

/**
 * <AcceptInvitePresenter> — the athlete's invite-code redeem screen (Coach
 * Mode Phase 8 — invite/QR, 10-trainer-features). V2-new surface (no
 * legacy/prototype) — mirrors `RequestsPresenter`'s HeaderBar + layout shape
 * within the existing design system (`Btn tone="trainer"`, `$text`/`$text2`
 * tokens). Reached either from the "Have a coach's code?" entry on the You
 * screen, or from a `persistencemobile://accept-invite?code=…` deep link
 * (the code arrives pre-filled via the container's `useLocalSearchParams`).
 *
 * PER-126: "Join" now previews the code (C11j, `InvitePreviewPresenter`),
 * where consent is given — no consent sheet here. Looking a code up needs a
 * connection, so offline shows a note and Join is disabled.
 */

export type AcceptInvitePresenterProps = {
  code: string;
  onCodeChange: (value: string) => void;
  isSubmitting: boolean;
  /** Inline domain-error copy (empty string = no error shown). */
  errorMessage: string;
  /** Looks the code up (preview) — never accepts it. */
  onSubmit: () => void;
  onBack: () => void;
  /** PER-126: no connection, so the code can't be looked up. */
  isOffline: boolean;
};

export function AcceptInvitePresenter({
  code,
  onCodeChange,
  isSubmitting,
  errorMessage,
  onSubmit,
  onBack,
  isOffline,
}: AcceptInvitePresenterProps) {
  const t = useT();
  const { color, pick } = usePalette();
  const submitDisabled = code.trim() === "" || isSubmitting || isOffline;

  return (
    <ScreenShell
      template="pushed"
      title={t("coach:trainer.enterCode")}
      onBack={onBack}
    >
      <View paddingHorizontal={20} gap={16}>
        <Text fontFamily="$body" fontSize={13} color="$text2">
          {t("coach:join.intro")}
        </Text>

        <View gap={6}>
          <TextInput
            value={code}
            onChangeText={(v) => onCodeChange(v.toUpperCase())}
            placeholder={t("coach:join.codeExample")}
            placeholderTextColor={color.$text3}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            editable={!isSubmitting}
            accessibilityLabel={t("coach:join.codeLabel")}
            testID="accept-invite-code-input"
            style={{
              height: 56,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: errorMessage
                ? color.$errorLine
                : pick(color.$surface3, color.$border2),
              backgroundColor: pick("#181B26", color.$surface2),
              paddingHorizontal: 14,
              color: color.$text,
              fontFamily: "Geist Mono",
              fontSize: 22,
              fontWeight: "700",
              letterSpacing: 4,
              textAlign: "center",
            }}
          />
          {errorMessage ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$errorText"
              testID="accept-invite-error"
            >
              {errorMessage}
            </Text>
          ) : null}
        </View>

        {isOffline && (
          <WarnNote testID="accept-invite-offline">
            {t("coach:join.offline")}
          </WarnNote>
        )}

        <Btn
          variant="filled"
          tone="trainer"
          full
          onPress={onSubmit}
          disabled={submitDisabled}
          icon={
            isSubmitting ? (
              <LoadingSpinner
                size="sm"
                color={color.$accentTrainerInk}
                accessibilityLabel={t("coach:join.checking")}
              />
            ) : undefined
          }
          testID="accept-invite-submit"
        >
          {t("coach:join.join")}
        </Btn>
      </View>
    </ScreenShell>
  );
}
