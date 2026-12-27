import { ScreenShell } from "@/ui/components/ScreenShell";
import React from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Btn } from "@/ui/components/foundation";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

// [08-profile-settings shell refresh 2026]
// Header chrome moved to <HeaderBar> + <IconBtn> and the Send Message CTA to
// the <Btn> foundation primitive (filled/primary). Top safe-area inset is
// applied to a plain container (replacing the SafeAreaView top edge). The
// mailto form body is kept on its StyleSheet per the cosmetic-refresh scope.
// Behaviour, props + testIDs unchanged.
// [01-design-system adoption sweep 2026-05-29]
// Foundation primitive shells swapped in: <Icon*> (Ionicons -> Lucide).

/**
 * Contact Support — pure presenter. Mailto form ported verbatim from
 * `persistence-mobile/app/contact-support.tsx`. Same field set (email
 * readonly + subject + message), same button label, same direct-email
 * footer line.
 */

export const SUPPORT_EMAIL = "admin@evans-software-solutions.com";

export type ContactSupportPresenterProps = {
  email: string;
  subject: string;
  message: string;
  onSubjectChange: (value: string) => void;
  onMessageChange: (value: string) => void;
  onSend: () => void;
  onOpenDirectEmail: () => void;
  onBack: () => void;
};

export function ContactSupportPresenter({
  email,
  subject,
  message,
  onSubjectChange,
  onMessageChange,
  onSend,
  onOpenDirectEmail,
  onBack,
}: ContactSupportPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <ScreenShell
      template="pushed"
      title={t("account:support.title")}
      onBack={onBack}
      backLabel={t("account:goBack")}
      backTestID="contact-support-back"
    >
      {/* PER-68: the multiline message and Send sit low in this scroller and
          nothing avoided the keyboard; Send also took two taps while it was
          up (the first only dismissed it). */}
      <KeyboardAwareScroll
        style={styles.content}
        testID="contact-support-scroll"
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section}>
          <Text style={styles.sectionDescription}>
            {t("account:support.intro")}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t("account:support.yourEmail")}</Text>
          <TextInput
            style={styles.input}
            value={email}
            editable={false}
            placeholderTextColor={color.$text3}
            testID="contact-support-email"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t("account:support.subject")}</Text>
          <TextInput
            style={styles.input}
            value={subject}
            onChangeText={onSubjectChange}
            placeholder={t("account:support.subjectExample")}
            placeholderTextColor={color.$text3}
            testID="contact-support-subject"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{t("account:support.message")}</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={message}
            onChangeText={onMessageChange}
            placeholder={t("account:support.messageExample")}
            placeholderTextColor={color.$text3}
            multiline
            numberOfLines={6}
            textAlignVertical="top"
            testID="contact-support-message"
          />
        </View>

        <View style={styles.sendButton}>
          <Btn
            variant="filled"
            tone="primary"
            full
            onPress={onSend}
            testID="contact-support-send"
          >
            {t("account:support.send")}
          </Btn>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionDescription}>
            {t("account:support.direct")}{" "}
            <Text
              style={styles.link}
              onPress={onOpenDirectEmail}
              testID="contact-support-direct-email"
            >
              {SUPPORT_EMAIL}
            </Text>
          </Text>
        </View>
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}

const useStyles = themedStyles(({ pick, color }) => ({
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionDescription: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 20,
    color: color.$text2,
  },
  label: {
    fontSize: 16,
    fontWeight: "400" as const,
    lineHeight: 24,
    color: color.$text,
    marginBottom: 8,
  },
  input: {
    backgroundColor: pick(color.$surface3, color.$surface2),
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    fontWeight: "400" as const,
    lineHeight: 24,
    color: color.$text,
    borderWidth: 1,
    borderColor: pick(color.$surface3, color.$border2),
  },
  textArea: {
    minHeight: 120,
  },
  sendButton: {
    marginBottom: 24,
  },
  link: {
    color: color.$primaryText,
    textDecorationLine: "underline",
  },
}));
