import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";

/** The gyms pages while they load: the P loader and one line (canvas GY1). */
export function GymsLoader(p: { testID: string }) {
  return (
    <View
      flex={1}
      alignItems="center"
      justifyContent="center"
      gap={12}
      paddingBottom={120}
      testID={p.testID}
    >
      <LoadingSpinner size="lg" accessibilityLabel="Loading your gyms" />
      <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
        Loading your gyms
      </Text>
    </View>
  );
}
