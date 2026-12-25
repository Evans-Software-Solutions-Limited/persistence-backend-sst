/**
 * Animated SVG circle that follows the slider handle position.
 *
 * Ported verbatim from
 * `persistence-mobile/components/workouts/SemiCircleSlider/Cursor.tsx`
 * — `useAnimatedProps` reads the shared `pos` value each frame and
 * writes `cx` / `cy` / `r` onto the underlying `<Circle>` via
 * reanimated's animated-component wrapper.
 */

import { usePalette } from "@/ui/theme/ColourMode";
import React from "react";
import Animated, {
  type SharedValue,
  useAnimatedProps,
} from "react-native-reanimated";
import { Circle } from "react-native-svg";

import { type Vector } from "./Constants";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface CursorProps {
  readonly pos: SharedValue<Vector>;
  readonly color: string;
  readonly radius?: number;
  readonly strokeColor?: string;
  readonly strokeWidth?: number;
}

export function Cursor({
  pos,
  color,
  radius = 14,
  strokeColor,
  strokeWidth = 4,
}: CursorProps) {
  // The ring takes the colour behind it: the page in dark, a sheet in light.
  const { color: theme, pick } = usePalette();
  const behind = strokeColor ?? pick(theme.$bg, theme.$cardRaised);
  const animatedProps = useAnimatedProps(() => {
    const { x, y } = pos.value;
    return {
      cx: x,
      cy: y,
      r: radius,
    };
  });
  return (
    <AnimatedCircle
      animatedProps={animatedProps}
      fill={color}
      stroke={behind}
      strokeWidth={strokeWidth}
    />
  );
}
