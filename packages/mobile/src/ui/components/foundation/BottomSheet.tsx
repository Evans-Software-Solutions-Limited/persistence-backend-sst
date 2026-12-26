import GorhomBottomSheet, {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetScrollView,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { Text, View } from "@tamagui/core";
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BackHandler, useWindowDimensions } from "react-native";

import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { usePalette } from "@/ui/theme/ColourMode";
import { toneTokens, useToneColours } from "./tones";
import { useReportSheetPresence } from "./SheetPresence";

/**
 * <BottomSheet> — slide-up modal for inline flows (Scan, Snap, Quick add,
 * ProfileDrawer). Ports fuel-sheets.jsx:13-42 + extra.jsx:7-25.
 * Implements 01-design-system/design.md § Foundation primitives #12 +
 * STORY-003 AC 3.6 + the 2026-05-29 revision (gorhom v5, not v4).
 *
 * Default 78% height; `peek` drops to 60%, `tall` rises to 88%. Backdrop tap
 * dismisses. The header (eyebrow + title + drag handle) is fixed; children
 * scroll. `height="content"` sheets draw the same header above their body.
 * `accent` tints the eyebrow + drag-handle.
 *
 * The sheet is gorhom's NON-modal BottomSheet: it draws where it sits in the
 * React tree, with no portal. Render it AFTER the screen it covers (the last
 * children of the screen root), or later siblings paint over it.
 *
 * ## `footer` — a pinned region below the scroll
 *
 * Ports the prototype's `AMSticky` (design-source `screens.jsx:23`). A sheet
 * whose primary action sits at the BOTTOM OF THE SCROLLING BODY puts that action
 * below the fold whenever the body grows — and the body grows for reasons the
 * user did not choose (a multi-item suggestion, a conditional safety caveat). A
 * confirm button you have to hunt for on the step that writes to a log is a
 * defect, not a polish item, so the commit action belongs in a region that
 * cannot scroll away.
 *
 * The footer is a flex sibling of the scroll view inside the same definite-height
 * column, so it takes its intrinsic height and `flex: 1` leaves the remainder to
 * the scroll view. It also takes over the bottom safe-area inset from the scroll
 * content — leaving both would open a dead band above the footer.
 */

/**
 * PER-185: the longest a close may keep the sheet "present" (see
 * `useReportSheetPresence` below) if gorhom never reports the closed index.
 * Well past gorhom's own close animation.
 */
export const CLOSE_SETTLE_MAX_MS = 1000;

export type BottomSheetAccent =
  | "primary"
  | "gold"
  | "trainer"
  | "ember"
  | "success";
export type BottomSheetHeight =
  | number
  | "peek"
  | "default"
  | "tall"
  /** As tall as its content: short confirm sheets that must never clip or leave a gap. */
  | "content";

export type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  eyebrow?: string;
  accent?: BottomSheetAccent;
  /**
   * peek=60%, default=78%, tall=88%, an explicit percentage number (0-100), or
   * `content` (gorhom dynamic sizing: no scroll, no footer, sized to the body).
   */
  height?: BottomSheetHeight;
  children: ReactNode;
  /**
   * Pinned below the scrolling body — for a primary action that must stay
   * reachable however tall `children` grows. See the component docstring.
   */
  footer?: ReactNode;
  /** Fixed controls (for example wheel pickers) can own their gestures. */
  scrollable?: boolean;
  /**
   * Body padding above the first child and below the last (default 20 / 40,
   * both over the bottom inset). The Together sheets (PER-60) sit 4pt under
   * the handle and end 28pt below their own button, as the canvas draws them.
   */
  contentPadding?: { top?: number; bottom?: number };
  /**
   * When false the user cannot dismiss the sheet: pan-down, backdrop tap and
   * the Android back gesture are all held (back is swallowed so it does not
   * fall through to the screen underneath). For a sheet mid-operation, e.g.
   * Quick log while the AI reads a photo. Default true.
   */
  dismissible?: boolean;
  /**
   * When false the sheet stays where it is while the keyboard is up (gorhom
   * `extend`, which keeps a single snap point in place), for a short form at
   * the top of a tall sheet that the keyboard never covers (Brad, 15 Dec:
   * the Snap amount editor jumped up for nothing). Default true.
   */
  liftForKeyboard?: boolean;
  testID?: string;
};

/**
 * gorhom's drag handle: `padding: 10` top and bottom around a 4pt indicator
 * (`bottomSheetHandle/styles.ts`, and our `handleIndicatorStyle` keeps that 4).
 * The handle is laid out ABOVE the content inside the sheet, so the body gets
 * the snap height minus this.
 */
const HANDLE_HEIGHT = 24;

/** Snap height as a 0-1 fraction of the container. */
function resolveFraction(
  height: Exclude<BottomSheetHeight, "content">,
): number {
  if (height === "peek") return 0.6;
  if (height === "default") return 0.78;
  if (height === "tall") return 0.88;
  return Math.min(100, Math.max(10, height)) / 100;
}

function resolveSnap(height: Exclude<BottomSheetHeight, "content">): string {
  return `${resolveFraction(height) * 100}%`;
}

/** Accent as a Tamagui token — for the eyebrow <Text> (resolves the theme). */
function accentToken(accent?: BottomSheetAccent): string {
  if (!accent) return "$text3";
  return toneTokens(accent).text;
}

/**
 * The fixed sheet header (eyebrow + title). Shared by the scrolling and the
 * `content` branches so every height draws `title`/`eyebrow` the same way.
 */
function SheetHeader({
  title,
  eyebrow,
  accent,
}: {
  title?: string;
  eyebrow?: string;
  accent?: BottomSheetAccent;
}) {
  if (!title && !eyebrow) return null;
  return (
    <View
      paddingHorizontal={20}
      paddingTop={4}
      paddingBottom={12}
      borderBottomWidth={1}
      borderColor="$border"
    >
      {eyebrow ? (
        <Text
          fontFamily="$display"
          fontSize={10.5}
          fontWeight="600"
          letterSpacing={1.7}
          textTransform="uppercase"
          color={accentToken(accent)}
          marginBottom={4}
        >
          {eyebrow}
        </Text>
      ) : null}
      {title ? (
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={20}
          letterSpacing={-0.4}
          color="$text"
          // a11y: announce the sheet title as a heading so screen-reader
          // users get the sheet's purpose on focus + can navigate by header.
          accessibilityRole="header"
        >
          {title}
        </Text>
      ) : null}
    </View>
  );
}

export function BottomSheet({
  visible,
  onClose,
  title,
  eyebrow,
  accent,
  height = "default",
  children,
  footer,
  scrollable = true,
  contentPadding,
  dismissible = true,
  liftForKeyboard = true,
  testID,
}: BottomSheetProps) {
  const ref = useRef<GorhomBottomSheet>(null);
  const fitContent = height === "content";
  const snapPoints = useMemo(
    () => (height === "content" ? undefined : [resolveSnap(height)]),
    [height],
  );
  // Reduce-motion (spec-12.2 AC 3.3): snap the sheet open/closed instead of
  // sliding. gorhom drives the mount + expand/close transitions through
  // `animationConfigs`; a zero-duration timing config makes them instant while
  // leaving the slide default untouched when reduce-motion is off.
  const { color, pick } = usePalette();
  const tones = useToneColours();
  const gate = useReducedMotionGate();
  const animationConfigs = useMemo(
    () => (gate.sheetAnimation === "snap" ? { duration: 0 } : undefined),
    [gate.sheetAnimation],
  );
  // Read the inset context directly (rather than useSafeAreaInsets, which
  // throws without a provider) so the sheet still renders in tests / any tree
  // mounted outside a SafeAreaProvider — falls back to 0.
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const padTop = contentPadding?.top ?? 20;
  const padBottom = (contentPadding?.bottom ?? 40) + bottomInset;

  // The sheet body needs an EXPLICIT height. `flex: 1` here does not work:
  // gorhom's content view (`BottomSheetContent`) applies its height through an
  // animated style that returns `{}` until the container has been measured, so
  // there are frames — and, for this drawer, the steady state — where this
  // column has no definite height to divide up. A `flex: 1` child of an
  // unsized column sizes to its CONTENT, which means the inner
  // BottomSheetScrollView's viewport equals its content: nothing overflows, so
  // nothing scrolls. The body then simply overflowed the sheet and got clipped
  // by `overflow: "hidden"` below, which LOOKS exactly like a scroll boundary —
  // which is why this kept being misread as a gesture/lock bug and "fixed" at
  // the gesture layer. Verified on an iPhone 17 Pro simulator: with `flex: 1`
  // the drawer will not scroll even with a plain RN ScrollView and no gorhom
  // gesture wiring at all; with the explicit height it scrolls to Sign out and
  // Delete account. Derived from the same fraction that builds the snap point,
  // so the two cannot drift.
  const windowHeight = useWindowDimensions().height;
  const sheetBodyHeight =
    height === "content"
      ? undefined
      : windowHeight * resolveFraction(height) - HANDLE_HEIGHT;

  // Render the sheet once it has been opened at least once, then keep it
  // mounted so a parent-driven close (`setVisible(false)`) animates DOWN via
  // `ref.current.close()` instead of unmounting synchronously (which would
  // null the ref before the close call and snap the sheet shut). gorhom holds
  // the closed sheet at `index = -1`; `onAnimate` clears `mounted` only after
  // the close settles, dropping the machinery from the tree (PR #83 review).
  const [mounted, setMounted] = useState(visible);

  // PER-185: tell a hosting screen (the coach client screen) a sheet is open,
  // so it can stand its pinned tab bar down instead of painting over it. The
  // sheet is still on screen while it slides down after `visible` drops, so
  // it stays "present" until gorhom reports the closed index (-1).
  //
  // `settled` means gorhom sits at -1. It goes false when the sheet opens and
  // true on onChange(-1) (or the fallback timer). Presence is derived during
  // render, so it holds in the very commit where `visible` drops: no frame
  // where the host thinks nothing is open. A pan-down close settles at -1
  // while `visible` is still true, so the later `visible` drop frees the bar
  // at once.
  const [settled, setSettled] = useState(!visible);
  useReportSheetPresence(visible || !settled);

  // Mirrors for the callbacks below, which must read the latest values
  // without re-subscribing. `settledRef` is true while gorhom sits at -1.
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const settledRef = useRef(!visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setSettled(false);
      settledRef.current = false;
      ref.current?.expand();
      return;
    }
    // A pan-down (or backdrop) close has ALREADY settled at -1 before the
    // parent dropped `visible` in response to `onClose`. gorhom will not
    // report -1 again, so unmount now: otherwise the children (e.g. the
    // barcode scanner's CameraView) stay mounted and keep the camera in use.
    if (settledRef.current) {
      setMounted(false);
      return;
    }
    ref.current?.close();
    // Fallback in case gorhom never reports the close.
    const fallback = setTimeout(() => {
      settledRef.current = true;
      setSettled(true);
      setMounted(false);
    }, CLOSE_SETTLE_MAX_MS);
    return () => clearTimeout(fallback);
  }, [visible]);

  // Android back gesture / hardware back closes the open sheet instead of
  // falling through to the screen behind it. RN calls the most recently added
  // listener first, so with stacked sheets the topmost (last opened) one
  // handles back and the rest are untouched. A non-dismissible sheet still
  // swallows back so the user is not navigated away from under it.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (dismissibleRef.current) onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior={dismissible ? "close" : "none"}
        // Dark is the library's black at 60%; light's scrim has its own alpha.
        opacity={pick(0.6, 1)}
        style={pick(props.style, [
          props.style,
          { backgroundColor: color.$scrim },
        ])}
      />
    ),
    [dismissible, color, pick],
  );

  // Once the close animation settles on the closed index (-1), drop the sheet
  // from the tree to keep it light. gorhom fires onAnimate(from, to) at the
  // start of the transition; we wait for the change handler below.
  const handleChange = useCallback((index: number) => {
    if (index !== -1) return;
    settledRef.current = true;
    setSettled(true);
    if (!visibleRef.current) {
      setMounted(false);
    }
  }, []);

  // Never been opened → render nothing (no flash, light tree).
  if (!mounted) {
    return null;
  }

  return (
    <GorhomBottomSheet
      ref={ref}
      index={visible ? 0 : -1}
      onChange={handleChange}
      snapPoints={snapPoints}
      animationConfigs={animationConfigs}
      // gorhom v5 defaults `enableDynamicSizing: true`, which sizes the sheet to
      // its CONTENT height and overrides `snapPoints`. With a long body (e.g. the
      // Create-Exercise form) that pushes the sheet to ~full screen instead of the
      // intended 88%/78%/60%. Every height but `content` is an explicit snap
      // point, so dynamic sizing is off for them to honour `height` exactly;
      // `content` is the one that asks for it (short sheets: no scroll body).
      enableDynamicSizing={fitContent}
      enablePanDownToClose={dismissible}
      // Keyboard handling (device-QA #5): without these, gorhom's default
      // keyboard behaviour fights the inner BottomSheetScrollView on
      // form-heavy sheets (worst case: the Fuel Targets calculator) — the
      // content stops scrolling reliably once the keyboard is up on-device.
      // `interactive` keeps the sheet pinned above the keyboard + lets the
      // scroll track the keyboard; `restore` returns to the snap point on
      // dismiss. CI mocks gorhom, so this is device-verified.
      //
      // Android is `adjustPan`, NOT `adjustResize`. gorhom's `adjustResize`
      // means "the OS resizes the window, so the sheet does nothing": it zeroes
      // the keyboard height and skips the lift. Under Android edge-to-edge
      // (Expo SDK 55 / RN 0.83, plus KeyboardProvider at the root) the window
      // never resizes, so the sheet sat under the keyboard. `adjustPan` makes
      // gorhom lift the sheet itself, as it does on iOS. gorhom only reacts
      // when the focused input is a `BottomSheetTextInput`, which the
      // foundation `<TextInput>` renders automatically inside a sheet.
      keyboardBehavior={liftForKeyboard ? "interactive" : "extend"}
      keyboardBlurBehavior="restore"
      android_keyboardInputMode="adjustPan"
      onClose={onClose}
      backdropComponent={renderBackdrop}
      handleIndicatorStyle={{
        backgroundColor: accent ? tones[accent].line : color.$border3,
        width: 40,
        height: 4,
      }}
      backgroundStyle={{ backgroundColor: color.$surface }}
      style={{
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        overflow: "hidden",
      }}
    >
      {fitContent ? (
        <BottomSheetView
          testID={testID}
          accessibilityViewIsModal
          importantForAccessibility="yes"
        >
          {/* Same fixed header as the scrolling branch: a `content` sheet that
              passes `title`/`eyebrow` must show them (PER-132's "Your meals"
              rendered untitled before this). */}
          <SheetHeader title={title} eyebrow={eyebrow} accent={accent} />
          <View
            paddingHorizontal={20}
            paddingTop={padTop}
            paddingBottom={padBottom}
            testID="bottom-sheet-content-body"
          >
            {children}
          </View>
        </BottomSheetView>
      ) : (
        <View
          // `height` + `flexShrink`, and BOTH halves are load-bearing.
          //
          // `height` supplies a DEFINITE flex basis. That is the whole fix: gorhom
          // applies its content height through an animated style that returns `{}`
          // until the container is measured, so in those frames the parent column
          // has no definite height. A `flex: 1` child (basis `0%`) collapses to its
          // content there, which makes the inner scroll view's viewport equal its
          // content — nothing overflows, so nothing scrolls, and the body just
          // overflows the sheet and is clipped by `overflow: "hidden"` above.
          // `maxHeight` fails for the same reason: no basis to resolve against, so
          // it collapsed the body to nothing on device. Don't retry either.
          //
          // `flexShrink` lets the body give that height BACK, clamping to the box
          // gorhom actually computed (`animatedContentHeightMax`) whenever that is
          // smaller than our estimate. Two real cases need it, both found by
          // Inspector Brad:
          //   1. `windowHeight` is the wrong ruler for a sheet that is NOT mounted
          //      at the root. gorhom measures its PARENT, so the three Home
          //      quick-log sheets (Weigh-in, Water, Sleep — mounted inside
          //      HomeContainer, i.e. inside the tab scene) sit in a container
          //      ~102pt shorter than the window. Without shrink the body overshoots
          //      by ~90pt (`tall`) / ~61pt (`peek`) and that band is unreachable —
          //      on Weigh-in it contains the Save button.
          //   2. `keyboardBehavior="interactive"` shrinks that box further while
          //      the keyboard is up.
          // RN's default `flexShrink` is 0, which is exactly why neither case
          // worked before. Shrink keeps the basis, so it cannot reintroduce the
          // collapse — it only adds a ceiling, and demotes HANDLE_HEIGHT to a
          // fallback rather than a load-bearing constant.
          height={sheetBodyHeight}
          flexShrink={1}
          testID={testID}
          // Plain in-flow flex container — NOT gorhom's <BottomSheetView>, whose
          // base style is position:absolute (top/left/right, no height) and thus
          // overrides flex:1, sizing the node to its content. That left the inner
          // BottomSheetScrollView with no bounded viewport, so it never scrolled
          // and tall bodies (e.g. the coach ProfileDrawer) were clipped — the
          // Sign-out button unreachable. NOTE: an earlier version of this comment
          // concluded that "a flex:1 View fills the box" — it does NOT, and that
          // claim is what produced two failed fixes at the gesture layer. See the
          // basis/shrink note above; the height must be explicit.
          // a11y: mark the open sheet as a modal so VoiceOver/TalkBack traps focus
          // INSIDE it and ignores the screen behind the backdrop.
          accessibilityViewIsModal
          importantForAccessibility="yes"
        >
          <SheetHeader title={title} eyebrow={eyebrow} accent={accent} />

          {scrollable ? (
            <BottomSheetScrollView
              // `flex: 1` bounds the scroll view to the space below the fixed
              // header (the sheet is a fixed-height flex column now that dynamic
              // sizing is off). Without it the scroll view grows to its content
              // height and overflows — clipped by the sheet's `overflow: hidden`,
              // so the body looked cut off and unscrollable.
              style={{ flex: 1 }}
              // Add the bottom safe-area inset so the last row (e.g. the drawer's
              // Sign out) clears the home indicator instead of sitting under it —
              // when the body is ~sheet-height it otherwise looks cut off and
              // there's nothing to scroll to. The extra height also lets the
              // scroll view engage when the content is borderline.
              //
              // With a `footer`, that inset moves to the footer instead: the footer
              // is what now sits against the home indicator, and paying the inset
              // twice would leave a dead band of scroll above it.
              contentContainerStyle={{
                padding: 20,
                paddingTop: padTop,
                paddingBottom: footer ? 24 : padBottom,
              }}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </BottomSheetScrollView>
          ) : (
            <View
              flex={1}
              padding={20}
              paddingTop={padTop}
              paddingBottom={footer ? 24 : padBottom}
              testID="bottom-sheet-static-body"
            >
              {children}
            </View>
          )}

          {footer ? (
            <View
              paddingHorizontal={20}
              paddingTop={12}
              paddingBottom={12 + bottomInset}
              borderTopWidth={1}
              borderColor="$border"
              backgroundColor="$surface"
              testID="bottom-sheet-footer"
            >
              {footer}
            </View>
          ) : null}
        </View>
      )}
    </GorhomBottomSheet>
  );
}
