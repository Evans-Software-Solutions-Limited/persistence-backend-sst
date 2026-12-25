import React, {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Ionicons } from "@expo/vector-icons";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { useAppliedReferral } from "@/ui/hooks/useAppliedReferral";
import { useClaimReferral } from "@/ui/hooks/useClaimReferral";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

export interface ReferralCodeEntryHandle {
  cancelPendingClaim: () => void;
}

export const ReferralCodeEntry = forwardRef<
  ReferralCodeEntryHandle,
  { onboarding?: boolean }
>(function ReferralCodeEntry({ onboarding = false }, ref) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  const appliedQuery = useAppliedReferral();
  const claim = useClaimReferral();
  const [expanded, setExpanded] = useState(false);
  const [code, setCode] = useState("");
  const applied = appliedQuery.data ?? null;
  const isLocked = applied?.lockedAt != null;
  const trimmedCode = useMemo(() => code.trim(), [code]);

  useImperativeHandle(ref, () => ({ cancelPendingClaim: claim.cancel }), [
    claim.cancel,
  ]);

  const apply = async () => {
    try {
      await claim.mutateAsync(trimmedCode);
      setExpanded(false);
      setCode("");
    } catch {
      // The server's neutral message is rendered from the mutation state.
    }
  };

  if (applied && !expanded) {
    return (
      <View style={styles.card} testID="referral-applied">
        <View style={styles.appliedRow}>
          <Ionicons
            name="checkmark-circle"
            size={18}
            color={color.$successText}
          />
          <Text style={styles.appliedText}>
            {t(
              onboarding
                ? "account:plan.code.applied"
                : "account:plan.code.referral",
              { code: applied.label },
            )}
          </Text>
          {!isLocked && !onboarding && (
            <TouchableOpacity
              onPress={() => {
                claim.reset();
                setCode(applied.code);
                setExpanded(true);
              }}
              accessibilityRole="button"
              testID="referral-change"
            >
              <Text style={styles.changeText}>
                {t("account:plan.code.change")}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  if (!expanded) {
    return (
      <TouchableOpacity
        style={styles.collapsed}
        onPress={() => setExpanded(true)}
        accessibilityRole="button"
        testID="referral-entry-toggle"
      >
        <Text style={styles.collapsedText}>{t("account:plan.code.ask")}</Text>
        <Ionicons name="chevron-down" size={18} color={color.$text3} />
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.card} testID="referral-entry-form">
      <Text style={styles.label}>{t("account:plan.code.label")}</Text>
      <View style={styles.inputRow}>
        <TextInput
          value={code}
          onChangeText={(value) => {
            claim.reset();
            setCode(value.toUpperCase());
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={24}
          placeholder={t("account:plan.code.enter")}
          placeholderTextColor={color.$placeholder}
          style={styles.input}
          testID="referral-code-input"
          accessibilityLabel={t("account:plan.code.label")}
        />
        <TouchableOpacity
          style={[
            styles.applyButton,
            (trimmedCode.length < 4 || claim.isPending) && styles.disabled,
          ]}
          disabled={trimmedCode.length < 4 || claim.isPending}
          onPress={() => void apply()}
          accessibilityRole="button"
          testID="referral-code-apply"
        >
          {claim.isPending ? (
            <LoadingSpinner size="sm" color={color.$ink} />
          ) : (
            <Text style={styles.applyText}>{t("account:plan.code.apply")}</Text>
          )}
        </TouchableOpacity>
      </View>
      {claim.error && (
        <Text style={styles.error} testID="referral-code-error">
          {claim.error.message}
        </Text>
      )}
    </View>
  );
});

const useStyles = themedStyles(({ color, pick }) => ({
  collapsed: {
    minHeight: 48,
    marginTop: 16,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: color.$surface,
  },
  collapsedText: { color: color.$text2, fontSize: 14, fontWeight: "600" },
  card: {
    marginTop: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 13,
    backgroundColor: color.$surface,
    gap: 10,
  },
  appliedRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  appliedText: { flex: 1, color: color.$text, fontSize: 14, fontWeight: "600" },
  changeText: { color: color.$primaryText, fontSize: 14, fontWeight: "700" },
  label: { color: color.$text, fontSize: 14, fontWeight: "600" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: pick(color.$surface3, color.$border2),
    borderRadius: 10,
    paddingHorizontal: 12,
    color: color.$text,
    backgroundColor: pick(color.$bg, color.$surface2),
  },
  applyButton: {
    minWidth: 72,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
  },
  applyText: { color: color.$ink, fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.45 },
  error: { color: color.$errorText, fontSize: 13, lineHeight: 18 },
}));
