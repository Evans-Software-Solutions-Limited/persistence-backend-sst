import { PopUp, type PopUpButton } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";

/**
 * <SignOutConfirmDialog> — centred confirm for the ProfileDrawer's sign-out
 * CTA. Spec-local (08-profile-settings/design.md § <SignOutConfirmDialog>),
 * drawn with the shared `<PopUp>` (PER-266 Part B, frame P6).
 *
 * Spec: specs/08-profile-settings/requirements.md STORY-007 (AC 7.2, 7.3)
 *
 * Pure presenter — the parent mounts/unmounts it. Tapping outside and Android
 * back cancel. `isProcessing` shows the working words, locks both buttons and
 * ignores both ways out while sign-out is in flight.
 */

export type SignOutConfirmDialogProps = {
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  isProcessing?: boolean;
  testID?: string;
};

export function SignOutConfirmDialog({
  onCancel,
  onConfirm,
  isProcessing = false,
  testID = "sign-out-confirm",
}: SignOutConfirmDialogProps) {
  const t = useT();
  const confirm: PopUpButton = {
    text: t("account:signOut.action"),
    busyText: t("account:signOut.working"),
    style: "destructive",
    onPress: onConfirm,
    testID: `${testID}-confirm`,
  };
  const cancel: PopUpButton = {
    text: t("cancel"),
    style: "cancel",
    onPress: onCancel,
    testID: `${testID}-cancel`,
  };
  return (
    <PopUp
      title={t("account:signOut.title")}
      body={t("account:signOut.body")}
      buttons={[confirm, cancel]}
      busy={isProcessing ? confirm : null}
      onPress={(button) => void button.onPress?.()}
      onOutside={onCancel}
      testID={testID}
    />
  );
}
