import { ComingSoon } from "@/ui/components/ComingSoon";
import { useT } from "@/ui/hooks/useT";

/**
 * Expo Router's file-based-routing convention: this route renders whenever
 * a navigation target doesn't match any registered screen (typo'd
 * `router.push` path, stale deep link, etc.). Added as a go-live safety net
 * after a dead `router.push("/(app)/subscription-management")` call (a
 * route that was never registered) silently no-op'd instead of surfacing
 * anything to the user — see WorkoutsListContainer's `onUpgrade`.
 *
 * Reuses the existing <ComingSoon> placeholder scaffolding rather than a
 * bespoke layout — same tokens/spacing as every other "nothing here yet"
 * screen in the app.
 */
export default function NotFoundScreen() {
  const t = useT();
  return (
    <ComingSoon
      icon="alert-circle-outline"
      title={t("notFound.title")}
      description={t("notFound.body")}
      safeAreaTop
      testID="not-found"
    />
  );
}
