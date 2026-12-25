import { Image as RNImage } from "react-native";
/** expo-image, as far as a still picture of a screen goes. */
export const Image = ({ source, contentFit, style, testID }) => (
  <RNImage
    source={typeof source === "string" ? { uri: source } : source}
    resizeMode={contentFit ?? "cover"}
    style={style}
    testID={testID}
  />
);
