import { CoachQuickEditContainer } from "@/ui/containers/coachClients/CoachQuickEditContainer";

/**
 * /clients/[id]/quick-edit?programId=&name= — the coach's Quick edit of the
 * client's Next workout (PER-214, canvas C5d/C5e), from the Next hero on the
 * client's Training tab.
 */
export default function CoachQuickEditScreen() {
  return <CoachQuickEditContainer />;
}
