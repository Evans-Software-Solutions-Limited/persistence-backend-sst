import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

export function AIFailsafePresenter({
  onDismiss,
  onBuildManually,
}: {
  onDismiss: () => void;
  onBuildManually: () => void;
}) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  return (
    <SafeAreaView style={styles.safeArea} testID="ai-failsafe">
      <View style={styles.content}>
        <View style={styles.iconWrap}>
          <Ionicons name="pause" size={30} color={color.$primaryBright} />
        </View>
        <Text style={styles.title}>{t("fuel:ai.failsafe.title")}</Text>
        <Text style={styles.body}>{t("fuel:ai.failsafe.body")}</Text>
        <View style={styles.fact}>
          <Ionicons name="checkmark" size={16} color={color.$primaryText} />
          <Text style={styles.factText}>{t("fuel:ai.failsafe.untouched")}</Text>
        </View>
        <View style={styles.fact}>
          <Ionicons
            name="swap-horizontal"
            size={16}
            color={color.$primaryText}
          />
          <Text style={styles.factText}>{t("fuel:ai.failsafe.manual")}</Text>
        </View>
      </View>
      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.primary}
          onPress={onDismiss}
          testID="ai-failsafe-dismiss"
        >
          <Text style={styles.primaryText}>{t("fuel:ai.failsafe.gotIt")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondary}
          onPress={onBuildManually}
          testID="ai-failsafe-build-manually"
        >
          <Text style={styles.secondaryText}>
            {t("fuel:ai.failsafe.build")}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const useStyles = themedStyles(({ color }) => ({
  safeArea: { flex: 1 },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  iconWrap: {
    width: 76,
    height: 76,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: color.$border2,
    borderRadius: 23,
    backgroundColor: color.$surface2,
  },
  title: {
    marginTop: 24,
    color: color.$text,
    fontSize: 27,
    fontWeight: "800",
    textAlign: "center",
  },
  body: {
    maxWidth: 320,
    marginTop: 12,
    color: color.$text2,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  fact: {
    width: "100%",
    maxWidth: 340,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
    padding: 13,
    borderWidth: 1,
    borderColor: color.$border,
    borderRadius: 13,
    backgroundColor: color.$surface,
  },
  factText: { flex: 1, color: color.$text2, fontSize: 12.5 },
  footer: {
    gap: 8,
    padding: 18,
    borderTopWidth: 1,
    borderTopColor: color.$border,
    backgroundColor: color.$surface,
  },
  primary: {
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: color.$primary,
    outlineWidth: 1,
    outlineColor: color.$primaryEdge,
    outlineOffset: -1,
  },
  primaryText: { color: color.$primaryInk, fontSize: 15, fontWeight: "700" },
  secondary: { height: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: {
    color: color.$primaryText,
    fontSize: 13.5,
    fontWeight: "600",
  },
}));
