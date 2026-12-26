import { Text } from "@tamagui/core";
import { useT } from "@/ui/hooks/useT";
import { ConsentSheet } from "./ConsentSheet";

/**
 * <DataSharingConsentSheet> — the shared UK GDPR Art 9(2)(a) explicit-consent
 * step (28-coach-data-sharing-consent), reused verbatim by both places a
 * client can start sharing data with a coach:
 *
 *   - <RequestsPresenter> — accepting a trainer-initiated pending request.
 *   - <AcceptInvitePresenter> — redeeming a coach's invite code.
 *
 * Pure presentational: the caller owns the open/close/submit state. The tick,
 * its reset and the button that waits for it are `<ConsentSheet>`'s, so
 * `onConfirm` is only reachable once the checkbox is ticked.
 *
 * PER-239: copy from the consent-copy and privacy-notice drafts signed off
 * by Brad on 8 Dec 2026 (specs/28-coach-data-sharing-consent/drafts/). The
 * old "is never shared" line is replaced by the approved Sleep line, and
 * steps are named under goals and habits (they are in Habits and steps).
 *
 * PER-239 PR 2: the accept behind this sheet (RequestsContainer) now stores
 * every area off (Brad, 8 Dec 2026). The copy above is unchanged: it is the
 * signed-off wording, and new wording needs Brad's sign-off (flagged on the
 * PR).
 */

export type DataSharingConsentSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Fires only when the checkbox is ticked — see the confirm-button gate below. */
  onConfirm: () => void;
  isSubmitting: boolean;
  /** e.g. "Accept" (Requests) / "Join" (AcceptInvite) — matches the calling flow's own CTA copy. */
  confirmLabel: string;
  /** Distinguishes testIDs between the two call sites (e.g. "requests" / "accept-invite"). */
  testIDPrefix: string;
};

export function DataSharingConsentSheet(p: DataSharingConsentSheetProps) {
  const t = useT();
  return (
    <ConsentSheet
      {...p}
      eyebrow={t("account:consent.eyebrow")}
      title={t("account:consent.title")}
      agree={t("account:consent.agree")}
    >
      <Text fontFamily="$body" fontSize={13.5} color="$text2" lineHeight={19}>
        {t("account:consent.what")}
      </Text>
      <Text fontFamily="$body" fontSize={13} color="$text3" lineHeight={18}>
        {t("account:consent.sleep")}
      </Text>
      <Text fontFamily="$body" fontSize={13} color="$text3" lineHeight={18}>
        {t("account:consent.stop")}
      </Text>
    </ConsentSheet>
  );
}
