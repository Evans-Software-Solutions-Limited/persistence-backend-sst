import { styled, View } from "@tamagui/core";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useT } from "@/ui/hooks/useT";
import { themed } from "@/ui/theme/ColourMode";

const SkeletonFrame = styled(View, {
  overflow: "hidden",
  backgroundColor: "$surfaceSecondary",

  variants: {
    variant: {
      text: {
        width: "100%",
        height: 16,
        borderRadius: "$sm",
      },
      circle: {
        width: 44,
        height: 44,
        borderRadius: "$full",
      },
      rect: {
        width: "100%",
        height: 100,
        borderRadius: "$md",
      },
    },
  } as const,

  defaultVariants: {
    variant: "rect",
  },
});

const useSweep = themed(
  ({ color }) => [color.$surface2, color.$surface3, color.$surface2] as const,
);

type SkeletonProps = {
  variant?: "text" | "circle" | "rect";
  width?: number | string;
  height?: number;
  testID?: string;
};

export function Skeleton({
  variant = "rect",
  width,
  height,
  testID,
}: SkeletonProps) {
  const t = useT();
  const sweep = useSweep();
  const translateX = useSharedValue(-1);

  useEffect(() => {
    translateX.value = withRepeat(withTiming(1, { duration: 1200 }), -1, false);
  }, [translateX]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value * 200 }],
  }));

  return (
    <SkeletonFrame
      variant={variant}
      testID={testID}
      accessibilityLabel={t("loading")}
      {...(width !== undefined && { width })}
      {...(height !== undefined && { height })}
    >
      <Animated.View
        style={[
          {
            position: "absolute",
            top: 0,
            bottom: 0,
            left: -200,
            right: -200,
          },
          animatedStyle,
        ]}
      >
        <LinearGradient
          colors={sweep}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
    </SkeletonFrame>
  );
}
