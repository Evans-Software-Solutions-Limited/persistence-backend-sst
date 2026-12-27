import { View } from "@tamagui/core";
import { Children, type ReactNode } from "react";

import { useFlatHairline } from "@/ui/components/composite/Flat";

/**
 * <DrawerSection> — the profile menu's list of rows, with a hairline between
 * each two and no heading (PER-242).
 *
 * Spec-local composite (08-profile-settings/design.md § <DrawerSection>) —
 * trivial enough to live here rather than in 01-design-system.
 */

export type DrawerSectionProps = {
  children: ReactNode;
  testID?: string;
};

export function DrawerSection({ children, testID }: DrawerSectionProps) {
  const hairline = useFlatHairline();
  return (
    <View marginBottom={14} testID={testID}>
      {/* `toArray` leaves out rows that aren't shown. */}
      {Children.toArray(children).map((row, i) => (
        <View
          key={i}
          borderTopWidth={i === 0 ? 0 : 1}
          style={{ borderTopColor: hairline }}
        >
          {row}
        </View>
      ))}
    </View>
  );
}
