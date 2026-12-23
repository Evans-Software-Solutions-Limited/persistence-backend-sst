import { DEFAULT_MARKET, savedMarket } from "@/application/foodMarket";
import type { SupportedLocale } from "@/domain/models/mealprint";
import { useAdapters } from "./useAdapters";
import { useAuth } from "./useAuth";

/** The account's food market (PER-246), as saved on this phone. */
export function useSavedFoodMarket(open: boolean): SupportedLocale {
  const { storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId;
  return (open && userId && savedMarket(storage, userId)) || DEFAULT_MARKET;
}
