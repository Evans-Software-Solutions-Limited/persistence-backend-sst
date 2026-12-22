import type { ComponentProps, ReactNode } from "react";
import type { Stack } from "expo-router";
import { View } from "@tamagui/core";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HeaderBackButton, HeaderBar } from "@/ui/components/foundation";

type StackHeaderProps = {
  title?: string;
  onBack?: () => void;
  /** Replaces the back button. */
  leading?: ReactNode;
  action?: ReactNode;
  /** The stack is presented as a card: iOS draws it below the status bar. */
  card?: boolean;
};

/** The pushed page's header, for a route whose stack draws its header. */
export function StackHeader(p: StackHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      backgroundColor="$bg"
      paddingTop={p.card && Platform.OS === "ios" ? 0 : insets.top}
    >
      <HeaderBar
        title={p.title}
        leading={
          p.leading ??
          (p.onBack ? <HeaderBackButton onPress={p.onBack} /> : null)
        }
        trailing={p.action}
      />
    </View>
  );
}

type StackOptions = Exclude<
  NonNullable<ComponentProps<typeof Stack>["screenOptions"]>,
  (...args: never[]) => unknown
>;

/** `header` option for routes in the app stack that show a title and back. */
export const stackHeader: NonNullable<StackOptions["header"]> = ({
  options,
  navigation,
  back,
}) => (
  <StackHeader
    title={options.title}
    onBack={back ? () => navigation.goBack() : undefined}
  />
);
