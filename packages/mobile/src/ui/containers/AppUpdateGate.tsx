import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Linking, Platform, StyleSheet, View } from "react-native";
import { requireOptionalNativeModule } from "expo";
import Constants from "expo-constants";
import { Sentry, isSentryEnabled } from "@/lib/sentry";
import { restoreLanguage } from "@/application/language";
import { getApiBaseUrl } from "@/adapters/api";
import { fetchPolicy } from "@/adapters/appUpdate/loadPolicy";
import {
  requiredVersion,
  updatePage,
  updateRequired,
  type AppVersionPolicy,
  type UpdatePage,
} from "@/adapters/appUpdate/policy";
import { workoutInProgress } from "@/state/workout-in-progress";
import { ThemeProvider, usePalette } from "@/ui/theme";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { PopUp } from "@/ui/components/foundation/PopUp";
import type { PopUpButton } from "@/ui/components/foundation/popUpQueue";
import { t } from "@persistence/i18n";

/** What this phone has installed, and whether its native modules are there. */
function readBinary() {
  const native = requireOptionalNativeModule<{
    nativeApplicationVersion: string | null;
    applicationId: string | null;
  }>("ExpoApplication");
  return {
    installed: native?.nativeApplicationVersion,
    applicationId: native?.applicationId ?? null,
    nativeReady:
      !!requireOptionalNativeModule("TogetherLan") &&
      !!requireOptionalNativeModule("TogetherNearby"),
  };
}

/** Where this build is updated from: its store, TestFlight, or nowhere. */
function pageFor(applicationId: string | null): UpdatePage | null {
  // The manifest can identify the distribution's page, never its
  // installed binary version. Older binaries may not have ExpoApplication.
  const manifestId =
    Platform.OS === "ios"
      ? Constants.expoConfig?.ios?.bundleIdentifier
      : Constants.expoConfig?.android?.package;
  return updatePage(
    Platform.OS as "ios" | "android",
    applicationId ?? manifestId ?? null,
  );
}

/**
 * Gate precedes AppProviders: unsupported binaries never initialize Together.
 *
 * The server's minimum is asked for on every open and every return (PER-164):
 * - A fresh open always asks for a required update. A workout in progress is
 *   kept on the phone and comes back once the app is updated.
 * - An app already open is never swapped out from under a workout. The first
 *   return after the workout ends asks for the update.
 * - With no answer from the server the person is let in: they couldn't
 *   download the update either.
 * The bundled floor and missing native modules block regardless.
 *
 * It asks with the app's pop-up (PER-266, frames U1-U4) over a plain
 * background, and the pop-up stays up for as long as the app is blocked:
 * no Cancel, and tapping outside or Android back do nothing. It draws
 * `<PopUp>` itself rather than `showPopUp()`, so it never waits behind
 * another pop-up and needs no host to be mounted.
 */
export function AppUpdateGate({ children }: { children: ReactNode }) {
  const release =
    !__DEV__ && (Platform.OS === "ios" || Platform.OS === "android");
  const [screen, setScreen] = useState<"checking" | "blocked" | "app">(
    release ? "checking" : "app",
  );
  /** The words for a store that didn't open, until the next answer. */
  const [failure, setFailure] = useState<string>();
  /** "Check again" was pressed and its answer isn't in yet. */
  const [checking, setChecking] = useState(false);
  const press = useRef<(page: UpdatePage | null) => void>(() => {});
  useEffect(() => {
    if (!release) return;
    const missing = ["TogetherLan", "TogetherNearby"].filter(
      (name) => !requireOptionalNativeModule(name),
    );
    if (missing.length) {
      try {
        if (isSentryEnabled())
          Sentry.captureMessage("Required native modules missing", {
            level: "error",
            tags: { platform: Platform.OS, missing_modules: missing.join(",") },
          });
      } catch {
        // Diagnostics must never prevent the mandatory update being asked for.
      }
    }
    let alive = true;
    // The system can also start the app in the background, unseen.
    let away = AppState.currentState === "background";
    let languageRestored = false;
    let letIn = false;
    let controller: AbortController | undefined;
    const environment = getApiBaseUrl();

    const check = async () => {
      // A return overtakes a check still waiting from before the app was left.
      controller?.abort();
      const mine = (controller = new AbortController());
      const current = () => alive && controller === mine;
      // Also read when the answer arrives: a workout that ends in between
      // leaves its summary up until the next return.
      const openAtStart = workoutInProgress();
      if (!languageRestored) {
        // The app that restores the language is below this gate, and never
        // starts when an update is required.
        await restoreLanguage().catch(() => {});
        if (!current()) return;
        languageRestored = true;
      }
      const timer = setTimeout(() => mine.abort(), 3000);
      let policy: AppVersionPolicy | null = null;
      try {
        policy = await fetchPolicy(environment, mine.signal);
      } catch {
        // No answer: let the person in, and ask again on the next return.
      } finally {
        clearTimeout(timer);
      }
      if (!current()) return;
      const { installed, nativeReady } = readBinary();
      const required = updateRequired(
        installed,
        requiredVersion(policy, Platform.OS as "ios" | "android"),
        nativeReady,
      );
      if (required && letIn && (openAtStart || workoutInProgress())) return;
      // Starting unseen in the background isn't being let in, but leaving while
      // a check finishes doesn't undo it.
      letIn = !required && (letIn || !away);
      setChecking(false);
      setFailure(undefined);
      setScreen(required ? "blocked" : "app");
    };
    press.current = (page) => {
      if (page) {
        void Linking.openURL(page.url).then(
          () => setFailure(undefined),
          () => setFailure(t(page.failure)),
        );
      } else {
        setChecking(true);
        void check();
      }
    };
    void check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") away = true;
      if (state !== "active" || !away) return;
      // iOS's brief "inactive" (the share sheet, a system prompt) is not a
      // return to the app. Android reports those as "background", so they are.
      away = false;
      void check();
    });
    return () => {
      alive = false;
      controller?.abort();
      subscription.remove();
    };
  }, [release]);
  if (screen === "app") return children;
  if (screen === "blocked")
    return (
      <Blocked
        failure={failure}
        checking={checking}
        onPress={(page) => press.current(page)}
      />
    );
  return (
    <ThemeProvider>
      {/* Nothing above this fills the screen yet, so the loader gets its
          own full-screen centred box (it sat top-left, Brad 15 Dec). */}
      <View style={styles.checking} testID="app-update-checking">
        <PLogoDrawLoader />
      </View>
    </ThemeProvider>
  );
}

/** The required update: the pop-up, on the plain page colour. */
function Blocked({
  failure,
  checking,
  onPress,
}: {
  failure?: string;
  checking: boolean;
  onPress: (page: UpdatePage | null) => void;
}) {
  const { color } = usePalette();
  const page = pageFor(readBinary().applicationId);
  const button: PopUpButton = {
    text: t(page ? "account:update.action" : "account:update.checkAgain"),
    look: "filled",
  };
  return (
    <View
      style={{ flex: 1, backgroundColor: color.$bg }}
      testID="app-update-required"
    >
      <PopUp
        // New words are a new pop-up, so a screen reader reads them.
        key={failure ?? "ask"}
        title={t("account:update.title")}
        body={
          failure ?? t(page ? "account:update.body" : "account:update.testing")
        }
        buttons={[button]}
        onPress={() => onPress(page)}
        busy={checking ? button : null}
        backdrop="page"
        testID="app-update-pop-up"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  checking: { flex: 1, alignItems: "center", justifyContent: "center" },
});
