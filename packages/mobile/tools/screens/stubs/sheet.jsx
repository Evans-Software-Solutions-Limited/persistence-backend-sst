import { View as Themed } from "@tamagui/core";
import React from "react";
import { View, ScrollView } from "react-native";
export function BottomSheet(p) {
  if (!p.visible) return null;
  const c = p.contentPadding || {};
  return (
    <Themed
      testID={p.testID}
      backgroundColor="$surface"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        height: "88%",
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        zIndex: 9,
      }}
    >
      <Themed
        backgroundColor="$surface5"
        style={{
          width: 36,
          height: 4,
          borderRadius: 4,
          alignSelf: "center",
          margin: 10,
        }}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: c.top,
          paddingBottom: c.bottom,
        }}
      >
        {p.children}
      </ScrollView>
      {p.footer ? (
        <View style={{ padding: 20, paddingBottom: 34 }}>{p.footer}</View>
      ) : null}
    </Themed>
  );
}
