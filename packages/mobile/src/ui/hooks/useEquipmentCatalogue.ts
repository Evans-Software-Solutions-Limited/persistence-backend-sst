import { useEffect, useMemo, useRef } from "react";
import { isEquipmentGroupingStale } from "@/domain/models/reference-list";
import {
  equipmentName,
  groupEquipmentForPicker,
} from "@/domain/services/loadout.service";
import { useReferenceLists } from "./useReferenceLists";
import { useLanguage } from "./useT";

/**
 * The equipment list for the gyms pages: grouped for the chips, and by id for
 * the rows' names.
 *
 * An equipment list cached before `category` existed groups everything under
 * "Other", for up to 24 h, with nothing on screen able to explain why, so a
 * list like that is refreshed once.
 */
export function useEquipmentCatalogue() {
  const { equipment, isLoading, refresh } = useReferenceLists();
  const refreshed = useRef(false);
  useEffect(() => {
    if (refreshed.current || !isEquipmentGroupingStale(equipment)) return;
    refreshed.current = true;
    void refresh();
  }, [equipment, refresh]);

  // The group and equipment names follow the language.
  const language = useLanguage();
  const groups = useMemo(
    () => groupEquipmentForPicker(equipment),
    // oxlint-disable-next-line react/exhaustive-deps -- re-read in the new language
    [equipment, language],
  );
  const nameById = useMemo(
    () => new Map(equipment.map((e) => [e.id, equipmentName(e)])),
    // oxlint-disable-next-line react/exhaustive-deps -- re-read in the new language
    [equipment, language],
  );
  return { groups, nameById, isLoading, refresh };
}
