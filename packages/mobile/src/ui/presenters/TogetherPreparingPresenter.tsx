import { Text, View } from "@tamagui/core";
import { useT } from "@/ui/hooks/useT";

export function TogetherPreparingPresenter() {
  const t = useT();
  return (
    <View gap={12} testID="together-starting">
      <Text color="$text" fontFamily="$display" fontSize={17}>
        {t("together:preparing.title")}
      </Text>
      <Text color="$text2" fontFamily="$body">
        {t("together:preparing.about")}
      </Text>
    </View>
  );
}
