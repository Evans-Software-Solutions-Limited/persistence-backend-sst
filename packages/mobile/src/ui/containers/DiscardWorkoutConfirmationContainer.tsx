import { useDiscardConfirmation } from "@/state/discard-workout";
import { EndConfirmDialogPresenter } from "@/ui/presenters/EndConfirmDialogPresenter";

export function DiscardWorkoutConfirmationContainer() {
  const request = useDiscardConfirmation((s) => s.request);
  if (!request) return null;
  const close = () => useDiscardConfirmation.getState().close(request);
  return (
    <EndConfirmDialogPresenter
      elapsed=""
      variant="discard"
      testID="discard-workout-dialog"
      onKeepGoing={close}
      onEnd={() => {
        if (useDiscardConfirmation.getState().request !== request) return;
        close();
        request.onConfirm();
      }}
    />
  );
}
