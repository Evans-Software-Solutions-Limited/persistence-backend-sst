import { View } from "react-native";
/** @expo/vector-icons: a square in the icon's colour. */
const Icon = (p) => (
  <View
    testID={p.testID}
    style={[
      { width: p.size ?? 16, height: p.size ?? 16, backgroundColor: p.color },
      p.style,
    ]}
  />
);
export { Icon as Ionicons };
export default Icon;
