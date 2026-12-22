import { GymsGate } from "@/ui/containers/GymsGate";
import { SavedGymsContainer } from "@/ui/containers/SavedGymsContainer";

/**
 * <GymsSegmentContainer> — the Train hub's `Gyms` segment (AC-7.2/7.2b): the
 * list, behind the Loadout gate. The list mounts only once the gate allows
 * it, because `useSavedGyms` fetches on mount.
 */
export function GymsSegmentContainer() {
  return (
    <GymsGate>
      <SavedGymsContainer />
    </GymsGate>
  );
}
