import { usePractice } from "./api";
import { SetupChecklistView } from "./SetupChecklistView";

/** C9a "Setup checklist" page (`/coach/you/setup`). Presenter is `SetupChecklistView`. */
export function SetupChecklistContainer() {
  const practice = usePractice();
  const p = practice.data;
  return (
    <SetupChecklistView
      state={
        p
          ? { state: "ok", steps: p.setup.steps, done: p.setup.done }
          : practice.isError
            ? { state: "error", onRetry: () => void practice.refetch() }
            : { state: "loading" }
      }
    />
  );
}
