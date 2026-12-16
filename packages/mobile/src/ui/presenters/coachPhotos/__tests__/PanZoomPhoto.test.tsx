import { useRef } from "react";
import { act, fireEvent } from "@testing-library/react-native";
import { Gesture } from "react-native-gesture-handler";
import * as Reanimated from "react-native-reanimated";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { PanZoomPhoto } from "../PanZoomPhoto";

type Handler = (e?: Record<string, number>) => void;
type Handlers = Record<string, Handler>;

/** The handlers the photo registered on its latest gesture of a kind. */
const handlersOf = (spy: jest.SpyInstance): Handlers =>
  (spy.mock.results.at(-1)!.value as { __mockHandlers: Handlers })
    .__mockHandlers;

const photo = { id: "p1", uri: "https://img.test/p1.jpg" };

describe("PanZoomPhoto", () => {
  let pan: jest.SpyInstance;
  let pinch: jest.SpyInstance;
  let tap: jest.SpyInstance;
  let shared: jest.SpyInstance;
  beforeEach(() => {
    pan = jest.spyOn(Gesture, "Pan");
    pinch = jest.spyOn(Gesture, "Pinch");
    tap = jest.spyOn(Gesture, "Tap");
    // Shared values that last across renders, as on a device.
    shared = jest
      .spyOn(Reanimated, "useSharedValue")
      .mockImplementation(
        (init: unknown) => useRef({ value: init }).current as never,
      );
  });
  afterEach(() => {
    pan.mockRestore();
    pinch.mockRestore();
    tap.mockRestore();
    shared.mockRestore();
  });

  /** A 430 × 390 landscape half: a 3:4 photo is 430 × 573, 91.5 to spare. */
  const show = () => {
    const view = renderWithTheme(
      <PanZoomPhoto
        photo={photo}
        label="Front · 15 Sep"
        width={430}
        height={390}
        testID="half"
      />,
    );
    const box = () => {
      const style = [view.getByTestId("half-moving").props.style].flat(9);
      return Object.assign({}, ...style) as {
        width: number;
        height: number;
        left: number;
        top: number;
        transform: Record<string, number>[];
      };
    };
    const moved = () => Object.assign({}, ...box().transform);
    const redraw = () =>
      view.rerender(
        <PanZoomPhoto
          photo={photo}
          label="Front · 15 Sep"
          width={430}
          height={390}
          testID="half"
        />,
      );
    return { view, box, moved, redraw };
  };

  it("covers its half, centred, so the crop is even at the top and bottom", () => {
    const { view, box, moved } = show();
    expect(view.getByLabelText("Front · 15 Sep")).toBeTruthy();
    expect(box()).toMatchObject({ width: 430, left: 0 });
    expect(box().height).toBeCloseTo(573.33, 1);
    expect(box().top).toBeCloseTo(-91.67, 1);
    expect(moved()).toEqual({ translateX: 0, translateY: 0, scale: 1 });
  });

  it("takes the photo's real shape once it loads", () => {
    const { view, box } = show();
    fireEvent(view.getByTestId("half-image"), "load", {
      source: { width: 1600, height: 900 },
    });
    // A wide photo matches the height and overflows the sides.
    expect(box().height).toBe(390);
    expect(box().width).toBeCloseTo(693.33, 1);
    fireEvent(view.getByTestId("half-image"), "load", {
      source: { width: 0, height: 0 },
    });
    expect(box().height).toBe(390);
  });

  it("a drag moves the photo up and down only as far as it overflows", () => {
    const { moved, redraw } = show();
    const drag = handlersOf(pan);
    act(() => drag.change!({ changeX: 60, changeY: -40 }));
    redraw();
    // No spare width, so it doesn't move sideways.
    expect(moved()).toMatchObject({ translateX: 0, translateY: -40 });
    act(() => drag.change!({ changeX: 0, changeY: -500 }));
    redraw();
    expect(moved().translateY).toBeCloseTo(-91.67, 1);
  });

  it("a finger that runs past the edge moves the photo back as soon as it turns", () => {
    const { moved, redraw } = show();
    const drag = handlersOf(pan);
    act(() => {
      drag.change!({ changeX: 0, changeY: 300 });
      drag.change!({ changeX: 0, changeY: -20 });
    });
    redraw();
    expect(moved().translateY).toBeCloseTo(91.67 - 20, 1);
  });

  it("sideways drift it couldn't show doesn't appear when a pinch makes room", () => {
    const { moved, redraw } = show();
    act(() => {
      handlersOf(pan).change!({ changeX: 200, changeY: 0 });
      handlersOf(pinch).change!({ scaleChange: 2 });
      handlersOf(pan).change!({ changeX: 10, changeY: 0 });
    });
    redraw();
    expect(moved()).toMatchObject({ scale: 2, translateX: 10 });
  });

  it("a pinch after a drag zooms in on the part dragged into view", () => {
    const { moved, redraw } = show();
    // Drag down to the limit to see the top of the photo, then zoom 2x.
    act(() => handlersOf(pan).change!({ changeX: 0, changeY: 200 }));
    act(() => handlersOf(pinch).change!({ scaleChange: 2 }));
    redraw();
    // The move doubles with the zoom, so the frame's middle stays put.
    expect(moved().scale).toBe(2);
    expect(moved().translateY).toBeCloseTo(2 * 91.67, 1);
  });

  it("a pinch zooms in, then the drag reaches further; a double tap puts it back", () => {
    const { moved, redraw } = show();
    act(() => handlersOf(pinch).change!({ scaleChange: 2 }));
    redraw();
    expect(moved().scale).toBe(2);
    act(() => handlersOf(pan).change!({ changeX: 999, changeY: 0 }));
    redraw();
    // Twice as wide as the half: 215 to spare each side.
    expect(moved().translateX).toBe(215);
    act(() => handlersOf(pinch).change!({ scaleChange: 0.1 }));
    redraw();
    // Back to the fitted photo, which pulls the move in with it.
    expect(moved()).toMatchObject({ scale: 1, translateX: 0 });
    act(() => {
      // Past the closest zoom, then back: it zooms out straight away.
      handlersOf(pinch).change!({ scaleChange: 10 });
      handlersOf(pinch).change!({ scaleChange: 0.5 });
    });
    redraw();
    expect(moved().scale).toBe(2);
    act(() => handlersOf(tap).end!());
    redraw();
    expect(moved()).toEqual({ translateX: 0, translateY: 0, scale: 1 });
  });

  it("pulls the photo back in when its real shape leaves less room", () => {
    const { view, moved, redraw } = show();
    const drag = handlersOf(pan);
    act(() => drag.change!({ changeX: 0, changeY: -80 }));
    redraw();
    expect(moved().translateY).toBe(-80);
    // A 4:3 photo matches the half's height: no room to move up or down.
    fireEvent(view.getByTestId("half-image"), "load", {
      source: { width: 1200, height: 900 },
    });
    redraw();
    expect(moved().translateY).toBeCloseTo(0);
  });

  it("with no photo yet, shows the plain tile", () => {
    const view = renderWithTheme(
      <PanZoomPhoto
        photo={null}
        label="Front · 15 Sep"
        width={430}
        height={390}
        testID="half"
      />,
    );
    expect(view.getByLabelText("Front · 15 Sep")).toBeTruthy();
    expect(view.queryByTestId("half-moving")).toBeNull();
  });
});
