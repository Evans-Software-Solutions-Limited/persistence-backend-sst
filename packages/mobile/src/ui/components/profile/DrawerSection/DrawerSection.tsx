import { Text, View } from "@tamagui/core";
import { Children, type ReactNode } from "react";

import { FLAT_HAIRLINE } from "@/ui/components/composite/Flat";

/**
 * <DrawerSection> — eyebrow-titled group of rows inside the ProfileDrawer
 * (Account / Subscription / Preferences), with a hairline between each two.
 *
 * Spec-local composite (08-profile-settings/design.md § <DrawerSection>) —
 * trivial enough to live here rather than in 01-design-system.
 * Source: extra.jsx:110–117.
 */

export type DrawerSectionProps = {
  title: string;
  children: ReactNode;
  testID?: string;
};

export function DrawerSection({ title, children, testID }: DrawerSectionProps) {
  return (
    <View marginBottom={14} testID={testID}>
      <Text
        fontFamily="$display"
        fontSize={10.5}
        fontWeight="600"
        letterSpacing={1.7}
        textTransform="uppercase"
        color="$text3"
        marginBottom={4}
      >
        {title}
      </Text>
      {/* `toArray` leaves out rows that aren't shown. */}
      {Children.toArray(children).map((row, i) => (
        <View
          key={i}
          borderTopWidth={i === 0 ? 0 : 1}
          style={{ borderTopColor: FLAT_HAIRLINE }}
        >
          {row}
        </View>
      ))}
    </View>
  );
}
