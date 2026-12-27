import { ScreenShell } from "@/ui/components/ScreenShell";
import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { IconChevronR, IconMail } from "@/ui/components/icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

// [08-profile-settings shell refresh 2026]
// Header chrome moved to <HeaderBar> + <IconBtn> foundation primitives and
// the top safe-area inset is applied to a plain container (replacing the
// SafeAreaView top edge). FAQ list + Contact Support row kept on their
// StyleSheet per the cosmetic-refresh scope. Behaviour + testIDs unchanged.
// [01-design-system adoption sweep 2026-05-29]
// Foundation primitive shells swapped in: <Icon*> (Ionicons -> Lucide).

/**
 * Help Center — pure presenter. FAQ list + Contact Support CTA ported
 * verbatim from `persistence-mobile/app/help-center.tsx`. Five Q+A pairs
 * are inlined as the FAQ_ITEMS constant — same content, same order.
 */

type FaqItem = {
  question: string;
  answer: string;
};

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    get question() {
      return t("account:help.workout");
    },
    get answer() {
      return t("account:help.workoutAnswer");
    },
  },
  {
    get question() {
      return t("account:help.progress");
    },
    get answer() {
      return t("account:help.progressAnswer");
    },
  },
  {
    get question() {
      return t("account:help.trainer");
    },
    get answer() {
      return t("account:help.trainerAnswer");
    },
  },
  {
    get question() {
      return t("account:help.health");
    },
    get answer() {
      return t("account:help.healthAnswer");
    },
  },
  {
    get question() {
      return t("account:help.subscription");
    },
    get answer() {
      return t("account:help.subscriptionAnswer");
    },
  },
];

export type HelpCenterPresenterProps = {
  onBack: () => void;
  onContactSupport: () => void;
};

export function HelpCenterPresenter({
  onBack,
  onContactSupport,
}: HelpCenterPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  return (
    <ScreenShell
      template="pushed"
      title={t("account:help.title")}
      onBack={onBack}
      backLabel={t("account:goBack")}
      backTestID="help-center-back"
    >
      <ScrollView style={styles.content} testID="help-center-scroll">
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t("account:help.faq")}</Text>
          {FAQ_ITEMS.map((item, index) => (
            <View
              key={index}
              style={styles.faqItem}
              testID={`help-center-faq-${index}`}
            >
              <Text style={styles.faqQuestion}>{item.question}</Text>
              <Text style={styles.faqAnswer}>{item.answer}</Text>
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t("account:help.more")}</Text>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={onContactSupport}
            testID="help-center-contact-support"
          >
            <IconMail size={20} color={color.$primaryText} />
            <Text style={styles.actionButtonText}>
              {t("account:support.title")}
            </Text>
            <IconChevronR size={20} color={color.$text2} />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}

const useStyles = themedStyles(({ color, shadowOpacity }) => ({
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "600" as const,
    lineHeight: 28,
    color: color.$text,
    marginBottom: 16,
  },
  faqItem: {
    backgroundColor: color.$surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: shadowOpacity(0.1),
    shadowRadius: 4,
    elevation: 2,
  },
  faqQuestion: {
    fontSize: 16,
    fontWeight: "600" as const,
    lineHeight: 24,
    color: color.$text,
    marginBottom: 4,
  },
  faqAnswer: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 20,
    color: color.$text2,
  },
  actionButton: {
    backgroundColor: color.$surface,
    borderRadius: 12,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: shadowOpacity(0.1),
    shadowRadius: 4,
    elevation: 2,
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: "400" as const,
    lineHeight: 24,
    color: color.$text,
    flex: 1,
  },
}));
