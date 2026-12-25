import React from "react";
import { View, ScrollView } from "react-native";
export const KeyboardAwareScroll = ScrollView;
export const KeyboardAvoider = (p) => <View {...p} />;
export const clearFooter = (n) => n;
export const KEYBOARD_AWARE_BOTTOM_OFFSET = 20;
