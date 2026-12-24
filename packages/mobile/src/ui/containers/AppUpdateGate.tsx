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
  storeUrl,
  updateRequired,
  type AppVersionPolicy,
} from "@/adapters/appUpdate/policy";
import { workoutInProgress } from "@/state/workout-in-progress";
import { ThemeProvider } from "@/ui/theme";
import { RequiredUpdatePresenter } from "@/ui/presenters/RequiredUpdatePresenter";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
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

/**
 * Gate precedes AppProviders: unsupported binaries never initialize Together.
 *
 * The server's minimum is asked for on every open and every return (PER-164):
 * - A fresh open always shows a required update. A workout in progress is kept
 *   on the phone and comes back once the app is updated.
 * - An app already open is never swapped out from under a workout. The first
 *   return after the workout ends shows the update.
 * - With no answer from the server the person is let in: they couldn't
 *   download the update either.
 * The bundled floor and missing native modules block regardless.
 */
export function AppUpdateGate({ children }: { children: ReactNode }) {
  const bootstrapped = useRef(false);
  const reportedNativeFailure = useRef(false);
  const release =
    !__DEV__ && (Platform.OS === "ios" || Platform.OS === "android");
  const [policy, setPolicy] = useState<AppVersionPolicy | null>(null),
    [ready, setReady] = useState(!release),
    [retry, setRetry] = useState(0),
    [opening, setOpening] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!release) return;
    const missing = ["TogetherLan", "TogetherNearby"].filter(
      (name) => !requireOptionalNativeModule(name),
    );
    if (missing.length && !reportedNativeFailure.current) {
      reportedNativeFailure.current = true;
      try {
        if (isSentryEnabled())
          Sentry.captureMessage("Required native modules missing", {
            level: "error",
            tags: { platform: Platform.OS, missing_modules: missing.join(",") },
          });
      } catch {
        // Diagnostics must never prevent the mandatory update screen rendering.
      }
    }
    let alive = true;
    let away = false;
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
      if (!bootstrapped.current) {
        // The app that restores the language is below this gate, and never
        // starts when an update is required.
        await restoreLanguage().catch(() => {});
        if (!current()) return;
        bootstrapped.current = true;
      }
      const timer = setTimeout(() => mine.abort(), 3000);
      let next: AppVersionPolicy | null = null;
      try {
        next = await fetchPolicy(environment, mine.signal);
      } catch {
        // No answer: let the person in, and ask again on the next return.
      } finally {
        clearTimeout(timer);
      }
      if (!current()) return;
      const { installed, nativeReady } = readBinary();
      const required = updateRequired(
        installed,
        requiredVersion(next, Platform.OS as "ios" | "android"),
        nativeReady,
      );
      if (!required || !(openAtStart || workoutInProgress())) setPolicy(next);
      setReady(true);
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
  }, [release, retry]);
  if (!release) return children;
  const { installed, applicationId, nativeReady } = readBinary();
  const platform = Platform.OS as "ios" | "android",
    minimum = requiredVersion(policy, platform);
  // The manifest can identify the distribution's store listing, never its
  // installed binary version. Older binaries may not have ExpoApplication.
  const manifestId =
    platform === "ios"
      ? Constants.expoConfig?.ios?.bundleIdentifier
      : Constants.expoConfig?.android?.package;
  const url = storeUrl(platform, applicationId ?? manifestId ?? null);
  if (!ready)
    return (
      <ThemeProvider>
        {/* Nothing above this fills the screen yet, so the loader gets its
            own full-screen centred box (it sat top-left, Brad 15 Dec). */}
        <View style={styles.checking} testID="app-update-checking">
          <PLogoDrawLoader />
        </View>
      </ThemeProvider>
    );
  if (!updateRequired(installed, minimum, nativeReady)) return children;
  return (
    <ThemeProvider>
      <RequiredUpdatePresenter
        minimum={minimum}
        storeAvailable={!!url}
        busy={opening}
        error={error}
        onRetry={() => {
          setError("");
          setRetry((x) => x + 1);
        }}
        onUpdate={() => {
          if (!url || opening) return;
          setOpening(true);
          setError("");
          void Linking.openURL(url)
            .catch(() => setError(t("account:update.storeFailed")))
            .finally(() => setOpening(false));
        }}
      />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  checking: { flex: 1, alignItems: "center", justifyContent: "center" },
});
