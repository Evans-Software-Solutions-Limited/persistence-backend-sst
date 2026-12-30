/**
 * <EndConfirmDialogPresenter> — centred "End workout?" confirmation.
 *
 * Ports `~/Downloads/handoff/design-source/screens/active-workout.jsx:115–136`.
 * Replaces the legacy `Alert.alert` end-confirmation at both call sites (the
 * session header "End" pill and the minimised-bar long-press). Pure presenter
 * — the caller owns visibility and the elapsed string.
 *
 * Drawn with the shared `<PopUp>` (PER-266 Part B, frame P2): "End" first and
 * red, "Keep going" last. Tapping outside and Android back both mean "Keep
 * going" (STORY-005 AC 5.4), never "End".
 *
 * Spec: specs/05-active-session/design.md § <EndConfirmDialogPresenter>
 *       specs/05-active-session/requirements.md STORY-005 (AC 5.2–5.5)
 */

import { PopUp, type PopUpButton } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";

export type EndConfirmDialogPresenterProps = {
  /** Formatted elapsed string shown in the body, e.g. "12:30". */
  elapsed: string;
  variant?: "end" | "discard";
  /** Dismiss without ending (backdrop tap + "Keep going"). */
  onKeepGoing: () => void;
  /** Confirm ending the session without saving. */
  onEnd: () => void;
  testID?: string;
};

export function EndConfirmDialogPresenter({
  elapsed,
  variant = "end",
  onKeepGoing,
  onEnd,
  testID = "end-confirm-dialog",
}: EndConfirmDialogPresenterProps) {
  const t = useT();
  const discard = variant === "discard";
  const buttons: PopUpButton[] = [
    {
      text: discard
        ? t("train:session.end.discard")
        : t("train:session.end.end"),
      style: "destructive",
      onPress: onEnd,
      testID: `${testID}-end`,
    },
    {
      text: discard
        ? t("train:session.end.keep")
        : t("train:session.end.keepGoing"),
      style: "cancel",
      look: "choice",
      onPress: onKeepGoing,
      testID: `${testID}-keep-going`,
    },
  ];
  return (
    <PopUp
      title={
        discard
          ? t("train:session.end.discardTitle")
          : t("train:session.end.endTitle")
      }
      body={
        discard
          ? t("train:session.end.discardBody")
          : t("train:session.end.endBody", { elapsed })
      }
      buttons={buttons}
      onPress={(button) => void button.onPress?.()}
      onOutside={onKeepGoing}
      testID={testID}
    />
  );
}
