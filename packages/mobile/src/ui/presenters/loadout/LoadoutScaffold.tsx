import type { ReactNode } from "react";
import { View } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { themedStyles } from "@/ui/theme/ColourMode";
import { space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";

/**
 * <LoadoutScaffold> — the chrome every Loadout step shares: a back/close header,
 * a scrolling body, and an optional pinned footer.
 *
 * Extracted because the five steps are the same screen with different middles,
 * and the footer's safe-area padding is the kind of thing that gets fixed on one
 * step and forgotten on the other four.
 *
 * ## ⚠ Insets come from `useSafeAreaInsets()` (in ScreenShell), NOT from `<SafeAreaView>`
 *
 * This looks like a step backwards and is the fix for a device bug. Brad's run
 * showed the header rendered flush against the status bar, its title overlapping
 * the clock — on the same component that had been correctly inset a run earlier.
 *
 * `SafeAreaView` from `react-native-safe-area-context` is a purely NATIVE view
 * (`specs/NativeSafeAreaView`). It measures its own window and **never reads
 * `SafeAreaInsetsContext`** — so a `SafeAreaProvider` cannot correct it. That is
 * fine on an ordinary screen, and wrong here: this flow is a
 * `presentation: "fullScreenModal"` route, which react-native-screens presents
 * as its own view controller, and the native measurement inside it came back
 * zero. Intermittently, which is the signature of a measurement race rather than
 * a missing inset.
 *
 * `useSafeAreaInsets()` reads the context instead, and the route seeds a
 * `SafeAreaProvider` with `initialWindowMetrics` — so the values are the
 * window's, correct on the first frame, with nothing to measure and nothing to
 * race. See `app/(app)/loadout.tsx` for why that provider is scoped to the route
 * rather than added at the app root.
 *
 * ⚠ It therefore THROWS if this scaffold is ever rendered outside that provider,
 * and that is deliberate — a silent `?? 0` fallback is precisely the failure
 * being fixed. `renderWithTheme` supplies one for tests.
 *
 * ⚠ The bottom inset is not optional. The route covers the tab bar, so nothing
 * below is reserving home-indicator space — without it the primary CTA sits
 * under the indicator on every notchless-bottom iPhone.
 */

export type LoadoutScaffoldProps = {
  readonly title: string;
  /** Omit for a step with no way back (the success screen). */
  readonly onBack?: () => void;
  /** `close` renders an ✕ instead of an arrow — used where back would be ambiguous. */
  readonly backIcon?: "arrow" | "close";
  readonly backLabel?: string;
  readonly trailing?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
  readonly testID?: string;
};

export function LoadoutScaffold({
  title,
  onBack,
  backIcon = "arrow",
  backLabel,
  trailing,
  footer,
  children,
  testID,
}: LoadoutScaffoldProps) {
  const styles = useStyles();
  const t = useT();
  const label = backLabel ?? t("back");
  const shell = {
    title,
    action: trailing,
    bottomInset: true,
    testID,
  };
  const backTestID = `${testID ?? "loadout"}-back`;
  const page = (
    <>
      {/* The footer carries inputs on some steps (the manual step's gym
          name), so it rides the keyboard with the body. */}
      <KeyboardAvoider style={styles.keyboard}>
        <KeyboardAwareScroll
          bottomOffset={footer ? clearFooter(64) : undefined}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </KeyboardAwareScroll>

        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoider>
    </>
  );

  return backIcon === "close" && onBack ? (
    <ScreenShell
      {...shell}
      template="sheet"
      onClose={onBack}
      closeLabel={label}
      closeTestID={backTestID}
    >
      {page}
    </ScreenShell>
  ) : (
    <ScreenShell
      {...shell}
      template="pushed"
      onBack={onBack}
      backLabel={label}
      backTestID={backTestID}
    >
      {page}
    </ScreenShell>
  );
}

const useStyles = themedStyles(({ color }) => ({
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: space.$base,
    paddingTop: space.$md,
    paddingBottom: space.$2xl,
    gap: space.$base,
  },
  keyboard: { flex: 1 },
  footer: {
    flexDirection: "row",
    gap: space.$sm,
    paddingHorizontal: space.$base,
    paddingTop: space.$md,
    paddingBottom: space.$sm,
    borderTopWidth: 1,
    borderTopColor: color.$border,
    backgroundColor: color.$surface,
  },
}));
