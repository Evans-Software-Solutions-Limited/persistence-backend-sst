import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import {
  IconBarcode,
  IconCamera,
  IconLock,
  IconPlus,
  IconSearch,
  IconSparkles,
} from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <FuelQuickActionsPresenter> — the five quick buttons (PER-132; canvas N1,
 * Brad 18 Nov): Scan · Snap · Search · Quick log · Suggest. Used on Log and at
 * the top of Add to a meal; each opens the drawer for that job.
 *
 * - Snap: AI, online only. Locked (gold badge) without the AI entitlement;
 *   disabled (neutral badge) offline, because the call never queues.
 * - Suggest: Mealprint One meal. Free and Premium see a gold badge and the
 *   locked page; it is never disabled.
 */

export type FuelQuickActionsProps = {
  aiLocked: boolean;
  snapOffline: boolean;
  suggestLocked: boolean;
  onScan: () => void;
  onSnap: () => void;
  onSearch: () => void;
  onQuickLog: () => void;
  onSuggest: () => void;
  testID?: string;
};

function QuickAction({
  icon,
  label,
  onPress,
  locked = false,
  disabled = false,
  lockTone = "gold",
  accessibilityLabel,
  testID,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  locked?: boolean;
  disabled?: boolean;
  lockTone?: "gold" | "neutral";
  accessibilityLabel?: string;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={
        accessibilityLabel ??
        (locked ? t("fuel:diary.quick.locked", { label }) : label)
      }
      style={({ pressed }) => ({
        flex: 1,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <View
        height={56}
        borderRadius={14}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface"
        alignItems="center"
        justifyContent="center"
        gap={4}
        position="relative"
      >
        {icon}
        <Text
          fontFamily="$body"
          fontSize={11}
          fontWeight="600"
          color="$text"
          numberOfLines={1}
        >
          {label}
        </Text>
        {locked ? (
          <View
            position="absolute"
            top={5}
            right={5}
            width={14}
            height={14}
            borderRadius={9999}
            alignItems="center"
            justifyContent="center"
            backgroundColor={lockTone === "gold" ? "$goldDim" : "$surface3"}
            testID={`${testID}-lock`}
          >
            <IconLock
              size={8}
              color={lockTone === "gold" ? color.$goldText : color.$text3}
            />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function FuelQuickActionsPresenter({
  aiLocked,
  snapOffline,
  suggestLocked,
  onScan,
  onSnap,
  onSearch,
  onQuickLog,
  onSuggest,
  testID = "fuel-quick-actions",
}: FuelQuickActionsProps) {
  const { color } = usePalette();
  const t = useT();
  const snapLocked = aiLocked || snapOffline;
  return (
    <View flexDirection="row" gap={6} testID={testID}>
      <QuickAction
        testID={`${testID}-scan`}
        icon={<IconBarcode size={20} color={color.$primaryText} />}
        label={t("fuel:diary.quick.scan")}
        onPress={onScan}
      />
      <QuickAction
        testID={`${testID}-snap`}
        icon={
          <IconCamera
            size={20}
            color={snapLocked ? color.$goldText : color.$primaryText}
          />
        }
        label={t("fuel:diary.quick.snap")}
        onPress={onSnap}
        locked={snapLocked}
        disabled={snapOffline}
        lockTone={snapOffline ? "neutral" : "gold"}
        accessibilityLabel={
          snapOffline ? t("fuel:diary.quick.snapOffline") : undefined
        }
      />
      <QuickAction
        testID={`${testID}-search`}
        icon={<IconSearch size={20} color={color.$primaryText} />}
        label={t("fuel:diary.quick.search")}
        onPress={onSearch}
      />
      <QuickAction
        testID={`${testID}-quick-log`}
        icon={<IconPlus size={20} color={color.$primaryText} />}
        label={t("fuel:diary.quick.quickLog")}
        onPress={onQuickLog}
      />
      <QuickAction
        testID={`${testID}-suggest`}
        icon={
          <IconSparkles
            size={20}
            color={suggestLocked ? color.$goldText : color.$primaryText}
          />
        }
        label={t("fuel:diary.quick.suggest")}
        onPress={onSuggest}
        locked={suggestLocked}
        accessibilityLabel={
          suggestLocked
            ? t("fuel:diary.quick.suggestLocked")
            : t("fuel:diary.quick.suggestOpen")
        }
      />
    </View>
  );
}
