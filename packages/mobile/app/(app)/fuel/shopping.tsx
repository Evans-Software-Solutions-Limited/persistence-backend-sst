import { Redirect } from "expo-router";

/**
 * `/(app)/fuel/shopping` — kept for old links only (PER-178).
 *
 * The old "WEEK OF …" shopping list is retired: there is one shopping list
 * across plans (canvas N23, `/(app)/fuel/plans-shopping`). An old deep link
 * opens that list instead of a "not found" screen. The old `planId` param is
 * dropped: the N23 list already holds every added plan.
 */
export default function ShoppingRedirect() {
  return <Redirect href="/(app)/fuel/plans-shopping" />;
}
