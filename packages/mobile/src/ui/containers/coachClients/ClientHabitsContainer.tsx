import { NOT_SHARED } from "@/domain/models/coachSharing";
import { habitsTabView } from "@/domain/services/coachClientHabits.service";
import { useCoachClientHabits } from "@/ui/hooks/useCoachClientBodyNotes";
import {
  ClientHabitsTabPresenter,
  type ClientHabitsState,
} from "@/ui/presenters/coach/ClientHabitsTabPresenter";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * PER-189 (C3.5d): the client's Habits tab. Reads the last 28 days of the
 * client's habits (PER-218's coach read, scoped server-side to this coach's
 * own client) on open and whenever `refreshKey` changes (pull to refresh,
 * returning from the habit setup screen).
 *
 * "Not shared" (PER-212 / PER-193) shows straight from the page's sharing
 * when the client doesn't share Habits and steps, and also when the server
 * answers 403 "Not shared". Any other 403 (Habits switched off, coaching
 * ended) reads as a refusal.
 */
export function ClientHabitsContainer(p: {
  clientId: string;
  clientFirst: string;
  refreshKey: number;
  /** The client doesn't share Habits and steps with this coach. */
  notShared: boolean;
  /** Opens the client's habit setup screen (18-habit-setup). */
  onManageHabits: () => void;
}) {
  useLanguage(); // The services below give text in it.
  // Not shared: nothing to read. An empty id makes the read a no-op.
  const read = useCoachClientHabits(
    p.notShared ? "" : p.clientId,
    p.refreshKey,
  );
  const state: ClientHabitsState = p.notShared
    ? { kind: "notShared" }
    : read.data
      ? { kind: "ready", view: habitsTabView(read.data) }
      : read.error?.status === 403
        ? read.error.message === NOT_SHARED
          ? { kind: "notShared" }
          : { kind: "refused" }
        : read.error
          ? { kind: "error", onRetry: () => void read.refresh() }
          : { kind: "loading" };
  return (
    <ClientHabitsTabPresenter
      clientFirst={p.clientFirst}
      state={state}
      onEditHabits={p.onManageHabits}
      onAddHabit={p.onManageHabits}
    />
  );
}
