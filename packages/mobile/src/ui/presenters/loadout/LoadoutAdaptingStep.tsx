import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { LoadoutScaffold } from "./LoadoutScaffold";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
import { fillSlots, slots } from "./textSlots";
import { buttonHeight } from "@/shared/utils/fitWord";

/**
 * <LoadoutAdaptingStep> — the skeleton shown while the preview is in flight
 * (T-2.5, design D7 step 5), and the error surfaces that replace it.
 *
 * ## ⚠ This step is bound to the REQUEST. It must never be bound to a timer.
 *
 * The prototype auto-advances after 1700 ms. Shipping that would be a bug with
 * two faces: E2 measured the re-map at 2.6 s p50 / 3.8 s max and
 * `createWithRetry` can spend up to 24 s on the retry path, so a timer either
 * cuts the request off visually while it is still running, or — worse — shows a
 * review screen with no rows in it. The store only leaves this step via
 * `previewResolved`.
 *
 * ## ⚠ The failure copy, and the one sentence that must not appear
 *
 * `503` means Bedrock is down and there is **no cheaper fallback** — a model
 * failure is deliberately never downgraded to the § 6.2 ranker, because
 * ranker-only output is what the bake-off rejected 4-50. So the honest answer is
 * "unavailable, use the picker", and the picker genuinely is the floor here
 * (AC-2.1/2.2), not a consolation prize.
 *
 * **Never "try rephrasing".** There is no prompt to rephrase — that copy is the
 * existing mistake at `QuickAddSheetContainer.tsx:267` and
 * `SnapAISheetContainer.tsx:100`, where every non-429 error collapses into
 * advice the user cannot act on.
 */

export type LoadoutAdaptingError =
  /** 402 — not entitled. Should be unreachable behind the gate; handled anyway. */
  | "entitlement"
  /** 429 — the daily re-map ceiling. */
  | "limit"
  /** 503 — Bedrock unavailable. No fallback exists (design § 6.0). */
  | "unavailable"
  /** Anything else, including offline. */
  | "generic";

export type LoadoutAdaptingStepProps = {
  readonly workoutName: string;
  readonly gymLabel: string;
  readonly error: LoadoutAdaptingError | null;
  readonly onBack: () => void;
  readonly onRetry: () => void;
  /** Route to the manual picker — the always-available path. */
  readonly onPickManually: () => void;
  readonly onUpgrade: () => void;
};

const SKELETON_ROWS = [0, 1, 2, 3, 4] as const;

type ErrorCopy = {
  readonly title: string;
  readonly body: string;
  /** Retrying a ceiling or an entitlement denial cannot succeed — don't offer it. */
  readonly retryable: boolean;
  readonly upgrade: boolean;
};

export function adaptingErrorCopy(error: LoadoutAdaptingError): ErrorCopy {
  switch (error) {
    case "entitlement":
      return {
        title: t("account:loadout.adapt.locked"),
        body: t("account:loadout.adapt.lockedBody"),
        retryable: false,
        upgrade: true,
      };
    case "limit":
      return {
        title: t("account:loadout.adapt.limit"),
        body: t("account:loadout.adapt.limitBody"),
        retryable: false,
        upgrade: false,
      };
    case "unavailable":
      return {
        // Named plainly. The alternative — a generic "something went wrong" — sends
        // the user back to retry a call that is going to fail for as long as the
        // outage lasts.
        title: t("account:loadout.adapt.down"),
        body: t("account:loadout.adapt.downBody"),
        retryable: true,
        upgrade: false,
      };
    case "generic":
      return {
        title: t("account:loadout.adapt.failed"),
        body: t("account:loadout.adapt.failedBody"),
        retryable: true,
        upgrade: false,
      };
  }
}

export function LoadoutAdaptingStep({
  workoutName,
  gymLabel,
  error,
  onBack,
  onRetry,
  onPickManually,
  onUpgrade,
}: LoadoutAdaptingStepProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  if (error !== null) {
    const copy = adaptingErrorCopy(error);
    return (
      <LoadoutScaffold
        title={t("account:onboarding.benefit.loadout")}
        onBack={onBack}
        testID="loadout-adapting-error"
      >
        <View style={styles.errorBlock}>
          <View style={styles.errorIcon}>
            <Ionicons
              name={error === "limit" ? "time-outline" : "alert-circle-outline"}
              size={26}
              color={error === "limit" ? color.$goldText : color.$warningText}
            />
          </View>
          <Text style={styles.errorTitle}>{copy.title}</Text>
          <Text style={styles.errorBody}>{copy.body}</Text>

          {copy.upgrade ? (
            <TouchableOpacity
              style={[styles.primaryCta, buttonHeight(50)]}
              onPress={onUpgrade}
              testID="loadout-adapting-upgrade"
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText}>
                {t("account:loadout.seePremium")}
              </Text>
            </TouchableOpacity>
          ) : null}

          {copy.retryable ? (
            <TouchableOpacity
              style={[styles.primaryCta, buttonHeight(50)]}
              onPress={onRetry}
              testID="loadout-adapting-retry"
              accessibilityRole="button"
            >
              <Text style={styles.primaryCtaText}>{t("tryAgain")}</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[styles.secondaryCta, buttonHeight(46)]}
            onPress={onPickManually}
            testID="loadout-adapting-manual"
            accessibilityRole="button"
          >
            <Text style={styles.secondaryCtaText}>
              {t("account:loadout.adapt.pickInstead")}
            </Text>
          </TouchableOpacity>
        </View>
      </LoadoutScaffold>
    );
  }

  return (
    <LoadoutScaffold
      title={t("account:loadout.adapt.title")}
      onBack={onBack}
      testID="loadout-adapting"
    >
      <View style={styles.statusRow}>
        <LoadingSpinner
          color={color.$primaryText}
          accessibilityLabel={t("account:loadout.adapt.label")}
        />
        <Text style={styles.statusText}>
          {fillSlots(
            t("account:loadout.adapt.status", slots("workout", "gym")),
            {
              workout: <Text style={styles.statusStrong}>{workoutName}</Text>,
              gym: <Text style={styles.statusAccent}>{gymLabel}</Text>,
            },
          )}
        </Text>
      </View>

      {SKELETON_ROWS.map((row) => (
        <View key={row} style={styles.skeletonRow}>
          <View style={styles.skeletonIcon} />
          <View style={styles.skeletonBody}>
            <View
              style={[styles.skeletonLine, { width: `${58 + row * 8}%` }]}
            />
            <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
          </View>
        </View>
      ))}
    </LoadoutScaffold>
  );
}

const useStyles = themedStyles(({ color }) => ({
  statusRow: { flexDirection: "row", alignItems: "center", gap: space.$sm },
  statusText: { flex: 1, fontSize: 13, color: color.$text2, lineHeight: 19 },
  statusStrong: { color: color.$text, fontWeight: "700" },
  statusAccent: { color: color.$primaryText, fontWeight: "700" },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.$md,
    padding: space.$md,
    borderRadius: radius.$lg,
    backgroundColor: color.$cardRaised,
    borderWidth: 1,
    borderColor: color.$border,
  },
  skeletonIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.$md,
    backgroundColor: color.$surface3,
  },
  skeletonBody: { flex: 1, gap: space.$sm },
  skeletonLine: {
    height: 12,
    borderRadius: 5,
    backgroundColor: color.$surface3,
  },
  skeletonLineShort: { width: "42%", height: 10 },
  errorBlock: {
    alignItems: "center",
    gap: space.$md,
    paddingTop: space.$2xl,
    paddingHorizontal: space.$sm,
  },
  errorIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: color.$surface3,
    alignItems: "center",
    justifyContent: "center",
  },
  errorTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: color.$text,
    textAlign: "center",
  },
  errorBody: {
    fontSize: 13.5,
    color: color.$text2,
    lineHeight: 20,
    textAlign: "center",
  },
  primaryCta: {
    alignSelf: "stretch",
    height: 50,
    borderRadius: radius.$lg,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: space.$sm,
  },
  primaryCtaText: { fontSize: 15, fontWeight: "700", color: color.$primaryInk },
  secondaryCta: {
    alignSelf: "stretch",
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryCtaText: { fontSize: 14, fontWeight: "600", color: color.$text2 },
}));
