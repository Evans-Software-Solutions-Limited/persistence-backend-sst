import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { NotificationType } from "@/domain/models/notification";
import {
  CATEGORIES,
  isTypeEnabled,
  type NotificationCategory,
  type NotificationPreferences,
} from "@/domain/models/notification-preferences";
import { Section } from "@/ui/components/composite/Section";
import { IconAlert } from "@/ui/components/icons";
import { NotificationPreferenceRow } from "@/ui/components/notifications/NotificationPreferenceRow";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/**
 * <NotificationPreferencesPresenter> — categorized per-type opt-in toggles.
 * Follows the 08-profile-settings sub-page shell (HeaderBar + back +
 * scrollable body). Shows a permission-denial banner when OS notifications
 * are off (tap → open device Settings).
 *
 * Spec: specs/09-notifications-social/design.md § NotificationPreferencesPresenter
 *       requirements.md STORY-003
 */

export type NotificationPreferencesProps = {
  preferences: NotificationPreferences;
  onToggle: (type: NotificationType, enabled: boolean) => void;
  permissionGranted: boolean;
  onOpenSettings: () => void;
  onBack: () => void;
  /** The categories this user sees (`categoriesFor`); all by default. */
  categories?: readonly NotificationCategory[];
};

export function NotificationPreferencesPresenter({
  preferences,
  onToggle,
  permissionGranted,
  onOpenSettings,
  onBack,
  categories = CATEGORIES,
}: NotificationPreferencesProps) {
  const t = useT();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();

  return (
    <ScreenShell template="pushed" title={t("notifications")} onBack={onBack}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: insets.bottom + 24,
          gap: 20,
        }}
      >
        {!permissionGranted ? (
          <Pressable
            testID="notifications-permission-banner"
            onPress={onOpenSettings}
            accessibilityRole="button"
            accessibilityLabel={t("account:notices.openSettings")}
          >
            <View
              flexDirection="row"
              alignItems="center"
              gap={10}
              backgroundColor="$goldDim"
              borderColor="$goldLine"
              borderWidth={1}
              borderRadius={12}
              padding={12}
            >
              <IconAlert size={18} color={color.$goldText} />
              <Text flex={1} fontFamily="$body" fontSize={13} color="$text">
                {t("account:notices.off")}
              </Text>
            </View>
          </Pressable>
        ) : null}

        {categories.map((category) => (
          <Section key={category.title} title={category.title}>
            <View gap={8}>
              {category.types.map((type) => (
                <NotificationPreferenceRow
                  key={type}
                  type={type}
                  enabled={isTypeEnabled(preferences, type)}
                  onToggle={(next) => onToggle(type, next)}
                />
              ))}
            </View>
          </Section>
        ))}
      </ScrollView>
    </ScreenShell>
  );
}
