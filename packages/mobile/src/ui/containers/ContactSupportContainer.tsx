import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Linking } from "react-native";
import { showPopUp } from "@/ui/components/foundation";
import {
  ContactSupportPresenter,
  SUPPORT_EMAIL,
} from "@/ui/presenters/ContactSupportPresenter";
import { useAuth } from "@/ui/hooks/useAuth";
import { t } from "@persistence/i18n";

/**
 * M12: Contact Support container.
 *
 * Same UX as legacy `persistence-mobile/app/contact-support.tsx`:
 * - Email field is readonly, sourced from `session.email` (V2 equivalent
 *   of legacy `useGetUser().data?.email`).
 * - Send button validates both fields are non-empty, then opens the
 *   system mail client with `mailto:admin@evans-software-solutions.com`, subject +
 *   body pre-encoded. Body prefixes with `From: <email>` so support sees
 *   who wrote in even if the user's mail client re-writes the From: header.
 * - If `Linking.openURL` rejects, we surface the same fallback pop-up
 *   legacy did, naming the direct support address.
 */
export { SUPPORT_EMAIL };

export function ContactSupportContainer() {
  const router = useRouter();
  const { session } = useAuth();
  const email = session?.email ?? "";

  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const onBack = useCallback(() => {
    router.back();
  }, [router]);

  const onSend = useCallback(() => {
    if (!subject || !message) {
      showPopUp(t("account:support.error"), t("account:auth.needAll"));
      return;
    }
    const emailBody = t("account:support.emailBody", {
      email: email || t("account:support.unknown"),
      message,
    });
    const mailtoLink = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(emailBody)}`;
    Linking.openURL(mailtoLink).catch(() => {
      showPopUp(
        t("account:support.error"),
        t("account:support.openFailed", { address: SUPPORT_EMAIL }),
      );
    });
  }, [subject, message, email]);

  const onOpenDirectEmail = useCallback(() => {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {
      showPopUp(
        t("account:support.error"),
        t("account:support.openFailed", { address: SUPPORT_EMAIL }),
      );
    });
  }, []);

  return (
    <ContactSupportPresenter
      email={email}
      subject={subject}
      message={message}
      onSubjectChange={setSubject}
      onMessageChange={setMessage}
      onSend={onSend}
      onOpenDirectEmail={onOpenDirectEmail}
      onBack={onBack}
    />
  );
}
