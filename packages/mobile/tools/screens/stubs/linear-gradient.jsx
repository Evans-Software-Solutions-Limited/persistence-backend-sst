import { View } from "react-native";
export const LinearGradient = ({
  colors,
  locations,
  start,
  end,
  style,
  ...rest
}) => {
  const s = start ?? { x: 0.5, y: 0 };
  const e = end ?? { x: 0.5, y: 1 };
  const angle = (Math.atan2(e.y - s.y, e.x - s.x) * 180) / Math.PI + 90;
  const stops = colors.map((c, i) =>
    locations ? `${c} ${locations[i] * 100}%` : c,
  );
  const backgroundImage = `linear-gradient(${angle}deg, ${stops.join(", ")})`;
  return <View {...rest} style={[style, { backgroundImage }]} />;
};
