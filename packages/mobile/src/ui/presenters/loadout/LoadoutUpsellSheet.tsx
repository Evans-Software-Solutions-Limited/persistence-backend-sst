import { Ionicons } from "@expo/vector-icons";
import { Text, TouchableOpacity, View } from "react-native";
import { BottomSheet } from "@/ui/components/foundation";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { radius, space } from "@/ui/theme/tokens";
import { useT } from "@/ui/hooks/useT";
import { fixedNumber, plainNumber } from "@/shared/utils/locale";
import { t } from "@persistence/i18n";
import { buttonHeight } from "@/shared/utils/fitWord";

/**
 * <LoadoutUpsellSheet> — the Premium+ conversion surface behind a locked entry
 * point (T-2.2, design § 5.2 / D7's upsell).
 *
 * ## ⚠ There is no taster, and that shapes this screen
 *
 * design § 5.2 is a hard gate: no free-tier code path, no lifetime pool, no
 * `ai_taster` feature. **The handoff's `TasterMeterChip` and its "you've used all
 * 3 free scans" framing must not be built** — comping is a RevenueCat promotional
 * entitlement, which arrives through the normal webhook path and needs no
 * Loadout-side code. So this sheet is not "you ran out"; it is the only pitch the
 * feature ever gets, and it has to stand on the benefits alone.
 *
 * ## ⚠ The price comes from the live tier API
 *
 * `priceMonthly` can be null while the public endpoint is unavailable, and the
 * copy has to read correctly without it. It must never fall back to a literal,
 * which would drift from database and StoreKit pricing.
 */

export type LoadoutUpsellSheetProps = {
  readonly visible: boolean;
  readonly onClose: () => void;
  /** From the live API, or from a 402's `entitlement.upgradePriceMonthly`. Null → omitted. */
  readonly priceMonthly: number | null;
  readonly onUpgrade: () => void;
};

const BENEFITS = [
  "account:loadout.upsell.scan",
  "account:loadout.upsell.remap",
  "account:loadout.upsell.reuse",
  "account:loadout.upsell.reason",
] as const;

/** GBP, 2dp only when the price is not a whole number — matches the paywall. */
export function formatMonthlyPrice(price: number): string {
  return t("account:loadout.upsell.price", {
    price: Number.isInteger(price) ? plainNumber(price) : fixedNumber(price, 2),
  });
}

export function LoadoutUpsellSheet({
  visible,
  onClose,
  priceMonthly,
  onUpgrade,
}: LoadoutUpsellSheetProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("account:loadout.upsell.title")}
      eyebrow={t("account:loadout.premium")}
      accent="primary"
      height="peek"
      testID="loadout-upsell-sheet"
    >
      <View style={styles.body}>
        <View style={styles.headRow}>
          <View style={styles.icon}>
            <Ionicons name="sparkles" size={20} color={color.$primaryText} />
          </View>
          <View style={styles.headText}>
            <Text style={styles.headTitle}>
              {t("account:loadout.upsell.head")}
            </Text>
            <Text style={styles.headSub}>
              {t("account:loadout.upsell.sub")}
            </Text>
          </View>
        </View>

        <View style={styles.benefits}>
          {BENEFITS.map((benefit) => (
            <View key={benefit} style={styles.benefitRow}>
              <Ionicons name="checkmark" size={16} color={color.$primaryText} />
              <Text style={styles.benefitText}>{t(benefit)}</Text>
            </View>
          ))}
        </View>

        {priceMonthly !== null ? (
          <View style={styles.priceRow} testID="loadout-upsell-price">
            <Text style={styles.priceValue}>
              {formatMonthlyPrice(priceMonthly)}
            </Text>
            <Text style={styles.priceUnit}>
              {t("account:loadout.upsell.unit")}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.cta, buttonHeight(52)]}
          onPress={onUpgrade}
          testID="loadout-upsell-upgrade"
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>{t("account:loadout.seePremium")}</Text>
        </TouchableOpacity>
      </View>
    </BottomSheet>
  );
}

const useStyles = themedStyles(({ color }) => ({
  body: {
    paddingHorizontal: space.$lg,
    paddingBottom: space.$xl,
    gap: space.$base,
  },
  headRow: { flexDirection: "row", alignItems: "center", gap: space.$md },
  icon: {
    width: 46,
    height: 46,
    borderRadius: radius.$lg,
    backgroundColor: color.$primaryDim,
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1, gap: 2 },
  headTitle: { fontSize: 18, fontWeight: "700", color: color.$text },
  headSub: { fontSize: 12.5, color: color.$text3, lineHeight: 18 },
  benefits: { gap: space.$md },
  benefitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.$sm,
  },
  benefitText: { flex: 1, fontSize: 13.5, color: color.$text2, lineHeight: 19 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: space.$xs },
  priceValue: { fontSize: 24, fontWeight: "700", color: color.$text },
  priceUnit: { fontSize: 13, color: color.$text3 },
  cta: {
    height: 52,
    borderRadius: radius.$lg,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 15, fontWeight: "700", color: color.$primaryInk },
}));
