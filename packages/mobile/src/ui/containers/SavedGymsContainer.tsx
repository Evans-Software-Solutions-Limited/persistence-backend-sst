import { useCallback, useRef } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useEquipmentCatalogue } from "@/ui/hooks/useEquipmentCatalogue";
import { useSavedGyms } from "@/ui/hooks/useSavedGyms";
import { SavedGymsPresenter } from "@/ui/presenters/loadout/SavedGymsPresenter";

/**
 * <SavedGymsContainer> — the ENTITLED body of the Train hub's `Gyms` segment
 * (T-2.9, AC-7.1/7.2/7.2a). Making, editing and deleting a gym happen on the
 * gym editor's own page (PER-247), so the list re-reads when it comes back
 * into view.
 *
 * ⚠ **Only mounted when the Loadout gate has resolved to allowed.** `GymsGate`
 * owns that decision, and mounting is the enforcement: `useSavedGyms` fetches
 * on mount, so an unentitled device must never render this at all.
 */
export function SavedGymsContainer() {
  const router = useRouter();
  const { gyms, isLoading, error, refresh } = useSavedGyms();
  const { nameById } = useEquipmentCatalogue();

  // The hook reads once on mount; this is for coming back from the editor.
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) void refresh();
      seen.current = true;
    }, [refresh]),
  );

  return (
    <SavedGymsPresenter
      gyms={gyms}
      isLoading={isLoading}
      loadError={
        error === null
          ? null
          : "Couldn't load your saved gyms. Check your connection and try again."
      }
      equipmentNameById={nameById}
      onNewGym={() => router.push("/(app)/gyms/new" as never)}
      onOpenGym={(gymId) =>
        router.push(`/(app)/gyms/${encodeURIComponent(gymId)}` as never)
      }
    />
  );
}
