import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";

import { useUserMode } from "../../state/user-mode";
import { ScreenGlow, type ScreenGlowTone } from "./foundation/ScreenGlow";

/**
 * <ScreenBackground> — the one shared screen background (PER-167).
 *
 * Every navigator wraps each of its screens in this via `screenLayout`
 * ({@link screenBackgroundLayout}), so a new route gets the canvas glow with
 * no work of its own: cyan in athlete mode, violet in coach mode. The base
 * colour is the navigator's own `contentStyle` / `sceneStyle` (`$bg`); screen
 * roots stay transparent so the glow shows through. Sheets and drawers are
 * mounted outside the navigators, so they never get one.
 *
 * Nested navigators (the tabs inside the app stack, the exercise-filters
 * stack) each wrap their own screens. Only the innermost background draws:
 * each one tells its nearest ancestor it exists, and an ancestor with a
 * background inside it draws none. The inner scene is opaque (`$bg`), so the
 * screen still shows exactly one glow, at the inner screen's top.
 */

type Register = () => () => void;

const NestedBackgroundContext = createContext<Register | null>(null);

export type ScreenBackgroundProps = {
  children?: ReactNode;
  /** Fixed tone. Omit to follow the athlete/coach mode. */
  tone?: ScreenGlowTone;
};

export function ScreenBackground({ children, tone }: ScreenBackgroundProps) {
  const mode = useUserMode((s) => s.mode);
  const registerWithParent = useContext(NestedBackgroundContext);
  const [nested, setNested] = useState(0);

  // Tell the nearest ancestor background that this one draws instead. Layout
  // effect: the ancestor's glow is gone before the first paint.
  useLayoutEffect(() => registerWithParent?.(), [registerWithParent]);

  const register = useCallback<Register>(() => {
    setNested((n) => n + 1);
    return () => setNested((n) => n - 1);
  }, []);

  return (
    <NestedBackgroundContext.Provider value={register}>
      <View style={styles.fill} testID="screen-background">
        {nested === 0 ? (
          <ScreenGlow tone={tone ?? (mode === "coach" ? "coach" : "athlete")} />
        ) : null}
        {children}
      </View>
    </NestedBackgroundContext.Provider>
  );
}

/**
 * `screenLayout` for a navigator: wraps every screen in
 * `<ScreenBackground>`. Pass a tone to fix it (sign in and onboarding are
 * always athlete); omit it to follow the mode.
 */
export function screenBackgroundLayout(tone?: ScreenGlowTone) {
  return function ScreenBackgroundLayout({
    children,
  }: {
    children: ReactElement;
  }): ReactElement {
    return <ScreenBackground tone={tone}>{children}</ScreenBackground>;
  };
}

/**
 * Routes in the (auth) group that only a signed-out user sees (or a recovery
 * session completing a reset). They're always athlete cyan: the user mode can
 * still read "coach" from the previous session.
 */
export const SIGNED_OUT_AUTH_ROUTES: ReadonlySet<string> = new Set([
  "sign-in",
  "sign-up",
  "forgot-password",
  "set-new-password",
]);

/**
 * `screenLayout` for the (auth) group. The signed-out screens are fixed to
 * athlete; subscription-selection and success are also reached by a
 * signed-in user (the drawer's Manage subscription, the upgrade gates), so
 * they follow the mode: violet for a coach.
 */
export function authScreenLayout({
  route,
  children,
}: {
  route: { name: string };
  children: ReactElement;
}): ReactElement {
  return (
    <ScreenBackground
      tone={SIGNED_OUT_AUTH_ROUTES.has(route.name) ? "athlete" : undefined}
    >
      {children}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
