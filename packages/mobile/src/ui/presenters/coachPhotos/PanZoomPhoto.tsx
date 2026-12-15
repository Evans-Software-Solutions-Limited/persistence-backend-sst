import { useEffect, useMemo, useState } from "react";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { View } from "@tamagui/core";
import {
  clampPan,
  clampZoom,
  coverSize,
  panLimit,
} from "@/domain/services/photoPanZoom";
import { PhotoImage } from "@/ui/presenters/progressPhotos/PhotoTile";
import { CoachPhotoTile, type CoachPhotoView } from "./kit";

/** Most progress photos are portrait 3:4 until the real size has loaded. */
const PORTRAIT = 3 / 4;

/**
 * A photo that covers its frame and can be looked around (Brad, 15 Dec: in
 * landscape the photo doesn't fit the screen, so let me move it with my
 * fingers). Drag to bring the cropped part into view, pinch to zoom, double
 * tap to put it back. It never shows a gap at an edge. Give it a `key` per
 * photo so a new date starts centred.
 */
export function PanZoomPhoto(p: {
  photo: CoachPhotoView | null;
  label: string;
  width: number;
  height: number;
  testID?: string;
}) {
  const [aspect, setAspect] = useState(PORTRAIT);
  const frame = { width: p.width, height: p.height };
  const fitted = coverSize(frame, aspect);
  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Each gesture keeps its own starting point: they run together, so a
  // shared one would make the photo jump when the second finger lands.
  const panStart = useSharedValue({ x: 0, y: 0 });
  const pinchStart = useSharedValue(1);
  const { width: fw, height: fh } = frame;
  const { width: pw, height: ph } = fitted;

  const gesture = useMemo(() => {
    const hold = () => {
      "worklet";
      x.value = clampPan(x.value, panLimit(pw, zoom.value, fw));
      y.value = clampPan(y.value, panLimit(ph, zoom.value, fh));
    };
    const pan = Gesture.Pan()
      .averageTouches(true)
      .onStart(() => {
        "worklet";
        panStart.value = { x: x.value, y: y.value };
      })
      .onUpdate((e: { translationX: number; translationY: number }) => {
        "worklet";
        x.value = panStart.value.x + e.translationX;
        y.value = panStart.value.y + e.translationY;
        hold();
      });
    const pinch = Gesture.Pinch()
      .onStart(() => {
        "worklet";
        pinchStart.value = zoom.value;
      })
      .onUpdate((e: { scale: number }) => {
        "worklet";
        zoom.value = clampZoom(pinchStart.value * e.scale);
        hold();
      });
    const reset = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        "worklet";
        zoom.value = withTiming(1);
        x.value = withTiming(0);
        y.value = withTiming(0);
      });
    return Gesture.Simultaneous(pan, pinch, reset);
  }, [fw, fh, pw, ph, panStart, pinchStart, x, y, zoom]);

  // The real photo loading, or the screen turning, changes how far it can
  // move: pull it back in so no gap shows before the next gesture.
  useEffect(() => {
    x.value = clampPan(x.value, panLimit(pw, zoom.value, fw));
    y.value = clampPan(y.value, panLimit(ph, zoom.value, fh));
  }, [fw, fh, pw, ph, x, y, zoom]);

  const moved = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: zoom.value },
    ],
  }));

  if (!p.photo)
    return (
      <CoachPhotoTile
        photo={null}
        label={p.label}
        width={p.width}
        height={p.height}
        radius={0}
        testID={p.testID}
      />
    );
  return (
    <GestureDetector gesture={gesture}>
      <View
        width={p.width}
        height={p.height}
        overflow="hidden"
        accessible
        accessibilityRole="image"
        accessibilityLabel={p.label}
        accessibilityHint="Drag to move the photo, pinch to zoom, double tap to reset"
        testID={p.testID}
      >
        <LinearGradient
          colors={["#2D3243", "#1A1D29"]}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <Animated.View
          style={[
            {
              position: "absolute",
              width: pw,
              height: ph,
              left: (fw - pw) / 2,
              top: (fh - ph) / 2,
            },
            moved,
          ]}
          testID={p.testID ? `${p.testID}-moving` : undefined}
        >
          <PhotoImage
            uri={p.photo.uri}
            cacheKey={p.photo.id}
            onSize={(w, h) => {
              if (w > 0 && h > 0) setAspect(w / h);
            }}
            testID={p.testID ? `${p.testID}-image` : undefined}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
