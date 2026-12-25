import { CoachQuickEditContainer } from "@/ui/containers/coachClients/CoachQuickEditContainer";

/**
 * `/clients/[id]/quick-edit`: a client's workout as their coach changes it
 * (PER-262, canvas C14b). Quick edit on the Next hero opens it on the client's
 * next workout. Open it with `useOpenClientWorkout`.
 */
export default function CoachQuickEditScreen() {
  return <CoachQuickEditContainer />;
}
