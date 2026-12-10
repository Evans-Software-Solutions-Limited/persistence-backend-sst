import { TextInput } from "@/ui/components/foundation/TextInput";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { Btn, HeaderBar, IconBtn } from "@/ui/components/foundation";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { toneHex } from "@/ui/components/foundation/tones";
import { IconBack } from "@/ui/components/icons";
import { WarnNote } from "./coaching/coachingKit";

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
  const insets = useSafeAreaInsets();
  const submitDisabled = code.trim() === "" || isSubmitting || isOffline;

  return (
    <View flex={1} paddingTop={insets.top}>
      <HeaderBar
        eyebrow="COACHING"
        title="Enter code"
        leading={
          <IconBtn
            icon={<IconBack size={20} />}
            tone="neutral"
            onPress={onBack}
            accessibilityLabel="Back"
          />
        }
      />
      <View paddingHorizontal={20} gap={16}>
        <Text fontFamily="$body" fontSize={13} color="$text2">
          {
            "Enter the code from your coach's email or message, or open their invite notification, to start training together."
          }
        </Text>

        <View gap={6}>
          <TextInput
            value={code}
            onChangeText={(v) => onCodeChange(v.toUpperCase())}
            placeholder="ABCD12"
            placeholderTextColor="#8A8A98"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
            editable={!isSubmitting}
            accessibilityLabel="Coach's invite code"
            testID="accept-invite-code-input"
            style={{
              height: 56,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: errorMessage ? toneHex("error").base : "#232735",
              backgroundColor: "#181B26",
              paddingHorizontal: 14,
              color: "#F4F4F8",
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
              color="$error"
              testID="accept-invite-error"
            >
              {errorMessage}
            </Text>
          ) : null}
        </View>

        {isOffline && (
          <WarnNote testID="accept-invite-offline">
            {"You're offline. Entering a code needs a connection."}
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
                color={toneHex("trainer").ink}
                accessibilityLabel="Checking code"
              />
            ) : undefined
          }
          testID="accept-invite-submit"
        >
          Join
        </Btn>
      </View>
    </View>
  );
}
