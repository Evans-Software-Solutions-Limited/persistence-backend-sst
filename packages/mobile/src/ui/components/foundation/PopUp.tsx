import {
  type ComponentRef,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";

import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { usePalette } from "@/ui/theme/ColourMode";
import type { Palette } from "@/ui/theme/palette";
import {
  inPopUpOrder,
  popUpLook,
  type PopUpButton,
  type PopUpFooter,
  type PopUpLook,
} from "./popUpQueue";

/**
 * <PopUp> — the one pop-up design (PER-266 Part B; canvas "Pop-ups", frames
 * P1–P6, L1–L3 and U1–U4).
 *
 * A title, optional text, and buttons stacked at least 48pt high: the action
 * first, Cancel or the safe answer last. Long text scrolls inside the box and
 * the buttons stay in view.
 *
 * Pure: the parent decides what a press and a tap outside mean. Most callers
 * want `showPopUp()`, which queues one and lets `<PopUpHost>` draw it.
 *
 * It is drawn above everything: bottom sheets, modals and full-screen routes.
 * On iPhone a second system modal can't open over one that is already open, so
 * it is a window overlay there and a `Modal` on Android, where the back button
 * comes with it.
 *
 * Plain React Native and `usePalette` only, so it also works before the app's
 * providers have started (the forced update).
 */

export type PopUpProps = {
  title: string;
  /** Blank lines split it into paragraphs. */
  body?: string;
  /** In any order: Cancel is moved last. */
  buttons: readonly PopUpButton[];
  onPress: (button: PopUpButton) => void;
  /** Tapping outside, or the VoiceOver escape gesture. */
  onOutside?: () => void;
  /** Android back. Left out, it is the same as a tap outside. */
  onBack?: () => void;
  /**
   * Change it to put the pop-up back on top (iPhone). A route or modal that
   * opens after the pop-up is placed above it by the system; drawing the
   * layer again puts the pop-up in front, where the system alert always was.
   */
  layerKey?: string;
  /** The button whose `busyText` shows. Every button is locked meanwhile. */
  busy?: PopUpButton | null;
  backdrop?: "dim" | "page";
  /** A line with a link under the buttons. */
  footer?: PopUpFooter;
  testID?: string;
};

type ButtonColours = {
  backgroundColor: string;
  borderColor: string;
  color: string;
};

function buttonColours(look: PopUpLook, palette: Palette): ButtonColours {
  const { color, pick } = palette;
  switch (look) {
    case "filled":
      return {
        backgroundColor: color.$primary,
        borderColor: pick(color.$primary, color.$primaryLine),
        color: color.$ink,
      };
    case "danger":
      return {
        backgroundColor: "transparent",
        borderColor: pick("rgba(248,113,113,0.60)", color.$errorLine),
        color: color.$errorText,
      };
    case "cancel":
      return {
        backgroundColor: "transparent",
        borderColor: pick("rgba(255,255,255,0.22)", color.$controlLine),
        color: color.$text,
      };
    case "choice":
      return {
        backgroundColor: "transparent",
        borderColor: pick("rgba(34,211,238,0.55)", color.$primaryLine),
        color: color.$primaryText,
      };
  }
}

/** Above every sheet, modal and route, on each platform's own terms. */
function Layer({
  children,
  onBack,
}: {
  children: ReactNode;
  onBack: () => void;
}) {
  if (Platform.OS === "ios") {
    return <FullWindowOverlay>{children}</FullWindowOverlay>;
  }
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onBack}
    >
      {children}
    </Modal>
  );
}

export function PopUp({
  title,
  body,
  buttons,
  onPress,
  onOutside,
  onBack,
  layerKey,
  busy = null,
  backdrop = "dim",
  footer,
  testID = "pop-up",
}: PopUpProps) {
  const palette = usePalette();
  const { color, pick } = palette;
  const { height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext);
  const { reduced } = useReducedMotionGate();
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  const shown = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const locked = busy !== null;

  useEffect(() => {
    Keyboard.dismiss();
    if (!reduced) {
      Animated.timing(shown, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
    }
    // The title is read first. A beat later, so the box is on screen for the
    // screen reader to find.
    const focus = setTimeout(() => {
      if (titleRef.current) {
        AccessibilityInfo.sendAccessibilityEvent(titleRef.current, "focus");
      }
    }, 100);
    return () => clearTimeout(focus);
  }, [reduced, shown]);

  const outside = () => {
    if (!locked) onOutside?.();
  };
  const back = () => {
    if (!locked) (onBack ?? onOutside)?.();
  };
  const paragraphs = (body ?? "")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
  const room = height - (insets?.top ?? 0) - (insets?.bottom ?? 0) - 48;

  return (
    <Layer key={layerKey} onBack={back}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: shown }]}
        testID={testID}
        accessibilityViewIsModal
        onAccessibilityEscape={outside}
      >
        <Pressable
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor:
                backdrop === "page"
                  ? color.$bg
                  : pick("rgba(0,0,0,0.65)", color.$scrim),
            },
          ]}
          onPress={outside}
          accessible={false}
          importantForAccessibility="no"
          testID={`${testID}-outside`}
        />
        <View style={styles.centre} pointerEvents="box-none">
          <View
            style={[
              styles.box,
              {
                maxHeight: Math.max(room, 240),
                backgroundColor: color.$surface,
                borderColor: color.$border2,
                shadowColor: color.$shadow,
                shadowOpacity: pick(0.6, 0.25),
              },
              footer && styles.boxWithFooter,
            ]}
            testID={`${testID}-box`}
          >
            <ScrollView
              style={styles.words}
              contentContainerStyle={styles.wordsContent}
              alwaysBounceVertical={false}
              testID={`${testID}-words`}
            >
              <Text
                ref={titleRef}
                accessibilityRole="header"
                style={[styles.title, { color: color.$text }]}
                testID={`${testID}-title`}
              >
                {title}
              </Text>
              {paragraphs.map((paragraph, index) => (
                <Text
                  // The text is fixed for the life of one pop-up.
                  key={index}
                  style={[styles.body, { color: color.$text2 }]}
                  testID={`${testID}-body-${index}`}
                >
                  {paragraph}
                </Text>
              ))}
            </ScrollView>
            <View style={styles.buttons}>
              {inPopUpOrder(buttons).map((button, index) => {
                const colours = buttonColours(popUpLook(button), palette);
                const working = busy === button;
                return (
                  <Pressable
                    key={`${index}-${button.text}`}
                    onPress={() => onPress(button)}
                    disabled={locked}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: locked, busy: working }}
                    style={({ pressed }) => [
                      styles.button,
                      {
                        backgroundColor: colours.backgroundColor,
                        borderColor: colours.borderColor,
                        opacity: locked ? 0.5 : pressed ? 0.7 : 1,
                      },
                    ]}
                    testID={button.testID ?? `${testID}-button-${index}`}
                  >
                    <Text
                      style={[styles.buttonText, { color: colours.color }]}
                      // The buttons don't scroll, so at the largest text
                      // sizes they would leave the title no room.
                      maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                    >
                      {working && button.busyText
                        ? button.busyText
                        : button.text}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {footer ? (
              <View style={styles.footer}>
                <Text
                  style={[styles.footerText, { color: color.$text2 }]}
                  maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                >
                  {`${footer.text} `}
                </Text>
                <Pressable
                  onPress={footer.onPress}
                  disabled={locked}
                  accessibilityRole="link"
                  testID={`${testID}-link`}
                >
                  <Text
                    style={[
                      styles.footerText,
                      styles.footerLink,
                      { color: color.$primaryText },
                    ]}
                    maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                  >
                    {footer.link}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </Animated.View>
    </Layer>
  );
}

/** Largest a button's words grow: 16pt to 24pt. The title and text grow fully. */
export const BUTTON_MAX_FONT_SCALE = 1.5;

const styles = StyleSheet.create({
  centre: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  box: {
    width: "100%",
    maxWidth: 320,
    borderWidth: 1,
    borderRadius: 20,
    paddingTop: 24,
    paddingHorizontal: 22,
    paddingBottom: 22,
    shadowOffset: { width: 0, height: 20 },
    shadowRadius: 15,
    elevation: 24,
  },
  boxWithFooter: { paddingBottom: 14 },
  footer: {
    marginTop: 4,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  footerText: {
    fontFamily: "Geist",
    fontWeight: "400",
    fontSize: 13,
    lineHeight: 44,
  },
  footerLink: { textDecorationLine: "underline" },
  words: { flexGrow: 0, flexShrink: 1 },
  wordsContent: { flexGrow: 0 },
  title: {
    fontFamily: "Geist",
    fontWeight: "700",
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    textAlign: "center",
  },
  body: {
    marginTop: 10,
    fontFamily: "Geist",
    fontWeight: "400",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  buttons: { marginTop: 20, gap: 10 },
  button: {
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontFamily: "Geist",
    fontWeight: "600",
    fontSize: 16,
    lineHeight: 20,
    textAlign: "center",
  },
});
