import React from "react";
import { View, Text, ScrollView } from "react-native";
export function BottomSheet(p) {
  if (!p.visible) return null;
  const c = p.contentPadding || {};
  return (
    <View
      testID={p.testID}
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        height: "88%",
        backgroundColor: "#12141D",
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        zIndex: 9,
      }}
    >
      <View
        style={{
          width: 36,
          height: 4,
          borderRadius: 4,
          backgroundColor: "#3A4055",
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
    </View>
  );
}
