import * as RN from "react-native";
import React from "react";
const P = {
  createAnimatedComponent: (c) => c,
  View: RN.View,
  Text: RN.Text,
  ScrollView: RN.ScrollView,
  FlatList: RN.FlatList,
  Image: RN.Image,
};
export default P;
export const createAnimatedComponent = (c) => c;
export const useSharedValue = (v) =>
  React.useRef({
    value: v,
    get() {
      return this.value;
    },
    set(x) {
      this.value = x;
    },
  }).current;
export const useAnimatedStyle = (f) => {
  try {
    return f();
  } catch {
    return {};
  }
};
export const useAnimatedProps = (f) => {
  try {
    return f();
  } catch {
    return {};
  }
};
const id = (v) => v;
export const withTiming = id,
  withSpring = id,
  withRepeat = id,
  withSequence = (...a) => a[a.length - 1],
  withDelay = (a, b) => b,
  cancelAnimation = () => {},
  runOnJS = (f) => f,
  useReducedMotion = () => true,
  interpolate = (v, a, b) => b[0],
  interpolateColor = (v, a, b) => b[Math.max(a.indexOf(v), 0)],
  useDerivedValue = (f) => ({ value: f() }),
  useAnimatedReaction = () => {},
  useAnimatedRef = () => React.useRef(null),
  useAnimatedScrollHandler = () => () => {},
  scrollTo = () => {},
  useAnimatedKeyboard = () => ({ height: { value: 0 } }),
  makeMutable = (v) => ({ value: v }),
  runOnUI = (f) => f,
  measure = () => null,
  useFrameCallback = () => ({ setActive() {} });
export const Easing = new Proxy(
  {},
  {
    get:
      () =>
      (...a) =>
        a[0],
  },
);
export const Extrapolation = { CLAMP: "clamp" },
  Extrapolate = Extrapolation,
  ReduceMotion = { System: "s", Never: "n", Always: "a" };
const L = new Proxy(function () {}, { get: () => () => L, apply: () => L });
export const FadeIn = undefined,
  FadeOut = undefined,
  FadeInDown = undefined,
  LinearTransition = undefined,
  Layout = undefined,
  SlideInDown = undefined,
  SlideOutDown = undefined,
  FadeInUp = undefined,
  FadeOutUp = undefined,
  FadeOutDown = undefined,
  ZoomIn = undefined,
  ZoomOut = undefined;
