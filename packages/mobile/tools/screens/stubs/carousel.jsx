import React from "react";
import { View } from "react-native";
/** The swipe pager: only the page it opens on. */
export default React.forwardRef(function Carousel(p, _ref) {
  const index = p.defaultIndex ?? 0;
  return (
    <View style={{ width: p.width, height: p.height }}>
      {p.renderItem({ item: p.data[index], index })}
    </View>
  );
});
