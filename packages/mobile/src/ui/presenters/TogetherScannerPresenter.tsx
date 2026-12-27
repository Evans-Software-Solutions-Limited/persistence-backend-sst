import type { ReactNode } from "react";
import { View, Text } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { ColourMode } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

/** Fixed camera bounds prevent native preview collapse inside a sheet. */
export function TogetherScannerPresenter({
  camera,
  onCancel,
}: {
  camera: ReactNode;
  onCancel(): void;
}) {
  const t = useT();
  return (
    <View gap={12}>
      <Text color="$text2" fontFamily="$body">
        {t("together:scanner.about")}
      </Text>
      <ColourMode mode="dark">
        <View
          height={240}
          width="100%"
          overflow="hidden"
          borderRadius={16}
          backgroundColor="$surface2"
        >
          {camera}
        </View>
      </ColourMode>
      <Btn full variant="ghost" onPress={onCancel}>
        {t("together:scanner.cancel")}
      </Btn>
    </View>
  );
}
