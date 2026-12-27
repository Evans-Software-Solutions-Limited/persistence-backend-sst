import { usePalette } from "@/ui/theme/ColourMode";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useStyles } from "./styles";
import { useT } from "@/ui/hooks/useT";

interface WorkoutLimitIndicatorProps {
  userWorkoutLimit: number | undefined;
  isLoadingUserRole: boolean;
  onUpgrade: () => void;
}

export function WorkoutLimitIndicator({
  userWorkoutLimit,
  isLoadingUserRole,
  onUpgrade,
}: WorkoutLimitIndicatorProps) {
  const styles = useStyles();
  const { color } = usePalette();
  const t = useT();
  return (
    <View style={styles.container}>
      <View style={styles.limitCard}>
        <Ionicons name="lock-closed" size={24} color={color.$text} />
        <View style={styles.limitContent}>
          <Text style={styles.limitTitle}>
            {t("train:workoutLimit.card.title")}
          </Text>
          <Text style={styles.limitMessage}>
            {isLoadingUserRole
              ? t("train:workoutLimit.card.loading")
              : t("train:workoutLimit.card.body", {
                  number: String(userWorkoutLimit),
                })}
          </Text>
          <TouchableOpacity style={styles.upgradeButton} onPress={onUpgrade}>
            <Text style={styles.upgradeButtonText}>
              {t("train:workoutLimit.card.upgradeNow")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
