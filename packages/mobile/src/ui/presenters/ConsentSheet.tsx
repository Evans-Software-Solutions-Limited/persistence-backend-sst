import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Linking, Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn } from "@/ui/components/foundation";
import { useToneColours } from "@/ui/components/foundation/tones";
import { usePalette } from "@/ui/theme/ColourMode";
import { IconCheck } from "@/ui/components/icons";
import { PRIVACY_POLICY_URL } from "@/domain/models/consent";
import { useT } from "@/ui/hooks/useT";

export type ConsentSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Fires only when the checkbox is ticked: the button is disabled until then. */
  onConfirm: () => void;
  isSubmitting: boolean;
  eyebrow: string;
  title: string;
  /** What they are agreeing to, above the tick. */
  children: ReactNode;
  agree: string;
  confirmLabel: string;
  /** A second button that closes the sheet. Absent: closing it is enough. */
  dismissLabel?: string;
  /** Why it couldn't be saved. The tick stays. */
  error?: string | null;
  testIDPrefix: string;
};

/**
 * An explicit agreement about health data (UK GDPR Art 9(2)(a)): what it
 * covers, a tick, the Privacy Policy and a button. The tick is NEVER
 * pre-ticked, and is reset every time the sheet opens, so a dismiss and reopen
 * always starts from no.
 *
 * Used by <DataSharingConsentSheet> and <TranslationConsentSheet>.
 */
export function ConsentSheet(p: ConsentSheetProps) {
  const t = useT();
  const trainer = useToneColours().trainer;
  const { pick } = usePalette();
  const { visible, testIDPrefix } = p;
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (visible) setChecked(false);
  }, [visible]);

  const toggleChecked = useCallback(() => setChecked((v) => !v), []);

  const openPrivacyPolicy = useCallback(() => {
    // Best-effort: a Linking failure must not block the consent flow itself.
    Linking.openURL(PRIVACY_POLICY_URL).catch(() => {});
  }, []);

  return (
    <BottomSheet
      visible={visible}
      onClose={p.onClose}
      eyebrow={p.eyebrow}
      title={p.title}
      accent="trainer"
      testID={`${testIDPrefix}-consent-sheet`}
    >
      <View gap={14}>
        {p.children}

        <Pressable
          onPress={toggleChecked}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={p.agree}
          testID={`${testIDPrefix}-consent-checkbox`}
        >
          <View flexDirection="row" alignItems="center" gap={10}>
            <View
              width={22}
              height={22}
              borderRadius={6}
              borderWidth={1.5}
              borderColor={
                checked ? trainer.line : pick("$border", "$controlLine")
              }
              backgroundColor={checked ? trainer.base : "transparent"}
              alignItems="center"
              justifyContent="center"
            >
              {checked ? <IconCheck size={14} color={trainer.ink} /> : null}
            </View>
            <Text
              flex={1}
              fontFamily="$body"
              fontSize={13.5}
              fontWeight="600"
              color="$text"
            >
              {p.agree}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={openPrivacyPolicy}
          testID={`${testIDPrefix}-privacy-link`}
          accessibilityRole="link"
        >
          <Text
            fontFamily="$body"
            fontSize={13}
            fontWeight="600"
            color={trainer.text}
            textDecorationLine="underline"
          >
            {t("account:consent.policy")}
          </Text>
        </Pressable>

        <View>
          {p.error ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={19}
              color="$errorText"
              marginBottom={10}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID={`${testIDPrefix}-consent-error`}
            >
              {p.error}
            </Text>
          ) : null}
          <Btn
            variant="filled"
            tone="trainer"
            full
            size={p.dismissLabel ? "lg" : undefined}
            disabled={!checked || p.isSubmitting}
            onPress={p.onConfirm}
            testID={`${testIDPrefix}-consent-confirm`}
          >
            {p.confirmLabel}
          </Btn>
          {p.dismissLabel ? (
            <QuietButton
              onPress={p.onClose}
              disabled={p.isSubmitting}
              testID={`${testIDPrefix}-consent-dismiss`}
            >
              {p.dismissLabel}
            </QuietButton>
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}

/** The canvas's `.gh`: a full-width button with no fill, under the main one. */
export function QuietButton(p: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={p.disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      testID={p.testID}
    >
      <View height={44} alignItems="center" justifyContent="center">
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={14}
          lineHeight={18}
          color="$text2"
        >
          {p.children}
        </Text>
      </View>
    </Pressable>
  );
}
