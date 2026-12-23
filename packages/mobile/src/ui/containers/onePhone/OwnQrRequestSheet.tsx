import { usePartnerRequests } from "@/state/partner-requests";
import { PartnerRequestSheet } from "@/ui/presenters/onePhone/PartnerRequestSheet";

const nothing = () => undefined;

/**
 * The partner request sheet during a workout, drawn by the screen whose QR was
 * just scanned (PER-254). Render it last on that screen; outside a workout it
 * stays closed and `OnePhoneHost` shows the request.
 */
export function OwnQrRequestSheet({ qrShowing }: { qrShowing: boolean }) {
  const sheet = usePartnerRequests((s) => s.atQr);
  return (
    <PartnerRequestSheet
      offer={(qrShowing && sheet?.offer) || null}
      busy={sheet?.busy ?? false}
      failed={sheet?.failed ?? false}
      onAccept={sheet?.onAccept ?? nothing}
      onNotNow={sheet?.onNotNow ?? nothing}
    />
  );
}
