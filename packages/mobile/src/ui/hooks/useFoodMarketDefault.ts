import { useEffect } from "react";
import { saveDefaultMarket } from "@/application/foodMarket";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";
import { useOnlineStatus } from "./useOnlineStatus";
import { useProfilePage } from "./useProfilePage";

/**
 * Takes the food market from the phone's region for an account that has none
 * (PER-246). Mounted once, at the root.
 */
export function useFoodMarketDefault(): void {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const online = useOnlineStatus();
  const { payload } = useProfilePage();
  const userId = session?.userId ?? null;
  const profile = payload?.profile;
  // Just after an account switch the page can still be the last person's.
  const saved = profile?.id === userId ? profile?.nutritionMarket : undefined;

  useEffect(() => {
    if (!userId || !online || saved !== null) return;
    let current = true;
    void saveDefaultMarket({ api, storage, userId, isCurrent: () => current });
    return () => {
      current = false;
    };
  }, [api, online, saved, storage, userId]);
}
