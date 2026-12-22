import GorhomBottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import { act, within } from "@testing-library/react-native";
import { useEffect, useState } from "react";
import { BackHandler, Dimensions, StyleSheet } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { Text } from "../../Text";
import {
  BottomSheet,
  type BottomSheetAccent,
  CLOSE_SETTLE_MAX_MS,
} from "../BottomSheet";

// Toggle the reduce-motion gate per-test so we can assert the snap-vs-slide
// contract (spec-12.2 AC 3.3) without driving the OS setting through reanimated
// (the gate has its own unit test).
let mockSheetAnimation: "slide" | "snap" = "slide";
jest.mock("@/ui/hooks/useReducedMotionGate", () => ({
  useReducedMotionGate: () => ({
    reduced: mockSheetAnimation === "snap",
    ringFillMs: 0,
    barFillMs: 0,
    sheetAnimation: mockSheetAnimation,
    pulseDots: mockSheetAnimation === "slide",
    tabAccentMs: 0,
  }),
}));

const ACCENTS: BottomSheetAccent[] = ["primary", "gold", "trainer", "ember"];

describe("BottomSheet", () => {
  afterEach(() => {
    mockSheetAnimation = "slide";
  });

  it("slides (no snap override) when reduce-motion is off", () => {
    const { UNSAFE_getByType } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} title="Scan">
        <Text>x</Text>
      </BottomSheet>,
    );
    // No animationConfigs → gorhom uses its default slide timing.
    expect(
      UNSAFE_getByType(GorhomBottomSheet).props.animationConfigs,
    ).toBeUndefined();
  });

  it("snaps (zero-duration animation) when reduce-motion is on (AC 3.3)", () => {
    mockSheetAnimation = "snap";
    const { UNSAFE_getByType } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} title="Scan">
        <Text>x</Text>
      </BottomSheet>,
    );
    expect(UNSAFE_getByType(GorhomBottomSheet).props.animationConfigs).toEqual({
      duration: 0,
    });
  });

  it("renders nothing when not visible", () => {
    const { queryByTestId, queryByText } = renderWithTheme(
      <BottomSheet visible={false} onClose={() => undefined} title="Scan">
        <Text>Body</Text>
      </BottomSheet>,
    );
    expect(queryByText("Body")).toBeNull();
    expect(queryByTestId("gorhom-bottom-sheet")).toBeNull();
  });

  it("renders the title, eyebrow, and children when visible", () => {
    const { getByText } = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => undefined}
        eyebrow="QUICK ADD"
        title="Log Water"
      >
        <Text>Sheet body</Text>
      </BottomSheet>,
    );
    expect(getByText("QUICK ADD")).toBeTruthy();
    expect(getByText("Log Water")).toBeTruthy();
    expect(getByText("Sheet body")).toBeTruthy();
  });

  // Regression guard for the drawer-scroll bug (2026-07-29). The sheet body MUST
  // carry a definite pixel height; with `flex: 1` it inherited none from
  // gorhom's content view, so the inner scroll view's viewport equalled its
  // content and nothing below the fold could be reached — verified on an iPhone
  // 17 Pro simulator, where even a plain RN ScrollView would not scroll. Jest
  // renders gorhom as plain Views so this cannot prove scrolling; it pins the
  // one property the fix depends on, which reading the diff cannot.
  it.each(
    /** [height prop, expected fraction of the window] */
    [
      ["peek", 0.6],
      ["default", 0.78],
      ["tall", 0.88],
      [50, 0.5],
    ] as const,
  )(
    "gives the sheet body a definite height for height=%s",
    (height, fraction) => {
      const { getByTestId } = renderWithTheme(
        <BottomSheet
          visible
          onClose={() => {}}
          height={height}
          testID="sheet-body"
        >
          <Text>body</Text>
        </BottomSheet>,
      );
      const style = StyleSheet.flatten(getByTestId("sheet-body").props.style);
      const windowHeight = Dimensions.get("window").height;
      // 24 = gorhom's handle (10pt padding either side of a 4pt indicator).
      expect(style.height).toBeCloseTo(windowHeight * fraction - 24, 1);
      // The bug: a flex basis with no definite height.
      expect(style.flex).toBeUndefined();
    },
  );

  it("contentPadding sets the body's top and bottom padding (Together sheets: 4 under the handle, 28 below the button)", () => {
    const { getByTestId } = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => undefined}
        scrollable={false}
        contentPadding={{ top: 4, bottom: 28 }}
      >
        <Text>x</Text>
      </BottomSheet>,
    );
    const flat = StyleSheet.flatten(
      getByTestId("bottom-sheet-static-body").props.style,
    );
    const plain = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} scrollable={false}>
        <Text>x</Text>
      </BottomSheet>,
    );
    const base = StyleSheet.flatten(
      plain.getByTestId("bottom-sheet-static-body").props.style,
    );
    expect(flat.paddingTop).toBe(4);
    expect(base.paddingTop).toBe(20);
    // Both sit over the same bottom inset; only the 40 → 28 differs.
    expect(base.paddingBottom - flat.paddingBottom).toBe(12);
    expect(flat.paddingLeft).toBe(20);
  });

  it("renders the sheet container via the gorhom mock when visible", () => {
    const { getByTestId } = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => undefined}
        title="Scan"
        testID="sheet"
      >
        <Text>x</Text>
      </BottomSheet>,
    );
    expect(getByTestId("gorhom-bottom-sheet")).toBeTruthy();
    expect(getByTestId("sheet")).toBeTruthy();
  });

  it("lifts itself for the keyboard on Android too (adjustPan, not adjustResize)", () => {
    // gorhom's `adjustResize` skips the lift and waits for the OS to resize
    // the window, which edge-to-edge Android never does.
    const { getByTestId } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} title="Quick log">
        <Text>x</Text>
      </BottomSheet>,
    );
    const sheet = getByTestId("gorhom-bottom-sheet");
    expect(sheet.props.android_keyboardInputMode).toBe("adjustPan");
    expect(sheet.props.keyboardBehavior).toBe("interactive");
  });

  it("stays put for the keyboard when liftForKeyboard is false", () => {
    const { getByTestId } = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => undefined}
        title="Snap"
        liftForKeyboard={false}
      >
        <Text>x</Text>
      </BottomSheet>,
    );
    expect(getByTestId("gorhom-bottom-sheet").props.keyboardBehavior).toBe(
      "extend",
    );
  });

  it.each(ACCENTS)("renders accent %s", (accent) => {
    const { getByText } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} accent={accent} title="A">
        <Text>{`body-${accent}`}</Text>
      </BottomSheet>,
    );
    expect(getByText(`body-${accent}`)).toBeTruthy();
  });

  it.each(["peek", "default", "tall", 90] as const)(
    "renders height %s",
    (height) => {
      const { getByText } = renderWithTheme(
        <BottomSheet
          visible
          onClose={() => undefined}
          height={height}
          title="H"
        >
          <Text>{`h-${height}`}</Text>
        </BottomSheet>,
      );
      expect(getByText(`h-${height}`)).toBeTruthy();
    },
  );

  it("renders a header-less sheet (children only)", () => {
    const { getByText } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined}>
        <Text>just body</Text>
      </BottomSheet>,
    );
    expect(getByText("just body")).toBeTruthy();
  });

  it("lets fixed controls own scrolling gestures", () => {
    const { getByTestId, UNSAFE_queryByType } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} scrollable={false}>
        <Text>Wheel controls</Text>
      </BottomSheet>,
    );

    expect(getByTestId("bottom-sheet-static-body")).toBeTruthy();
    expect(UNSAFE_queryByType(BottomSheetScrollView)).toBeNull();
  });

  // The `footer` region exists so a commit action cannot scroll below the fold.
  // Jest renders gorhom as plain Views, so these pin the STRUCTURE (footer is a
  // sibling of the scroll body, not a child of it) — the thing reading the diff
  // cannot confirm and the thing a regression would silently undo.
  describe("footer", () => {
    it("renders no footer region when none is supplied", () => {
      const { queryByTestId } = renderWithTheme(
        <BottomSheet visible onClose={() => undefined} title="Scan">
          <Text>body</Text>
        </BottomSheet>,
      );
      expect(queryByTestId("bottom-sheet-footer")).toBeNull();
    });

    it("renders the footer OUTSIDE the scrolling body", () => {
      const { getByTestId, UNSAFE_getByType } = renderWithTheme(
        <BottomSheet
          visible
          onClose={() => undefined}
          title="Scan"
          footer={<Text testID="the-cta">Commit</Text>}
        >
          <Text testID="the-body">body</Text>
        </BottomSheet>,
      );
      // The CTA is inside the footer region…
      expect(
        within(getByTestId("bottom-sheet-footer")).getByTestId("the-cta"),
      ).toBeTruthy();

      // …and that region is NOT a descendant of the scroll view, while the
      // children are. This is the assertion that matters: wrapping the footer in
      // a <View testID="bottom-sheet-footer"> INSIDE the scroll view satisfies
      // the check above but reintroduces the whole bug.
      const scroll = UNSAFE_getByType(BottomSheetScrollView);
      expect(within(scroll).getByTestId("the-body")).toBeTruthy();
      expect(within(scroll).queryByTestId("bottom-sheet-footer")).toBeNull();
      expect(within(scroll).queryByTestId("the-cta")).toBeNull();
    });

    it("moves the bottom safe-area inset from the scroll content to the footer", () => {
      // Paying the inset in both places opens a dead band of scroll above the
      // pinned action; paying it in neither puts the action under the home
      // indicator.
      const without = renderWithTheme(
        <BottomSheet visible onClose={() => undefined}>
          <Text>body</Text>
        </BottomSheet>,
      );
      const noFooterPad = StyleSheet.flatten(
        without.UNSAFE_getByType(BottomSheetScrollView).props
          .contentContainerStyle,
      ).paddingBottom as number;
      // Whatever the harness's inset is, the footer-less body carries it.
      const inset = noFooterPad - 40;
      expect(inset).toBeGreaterThan(0);

      const withFooter = renderWithTheme(
        <BottomSheet
          visible
          onClose={() => undefined}
          footer={<Text>Commit</Text>}
        >
          <Text>body</Text>
        </BottomSheet>,
      );
      // Scroll content drops the inset entirely…
      expect(
        StyleSheet.flatten(
          withFooter.UNSAFE_getByType(BottomSheetScrollView).props
            .contentContainerStyle,
        ).paddingBottom,
      ).toBe(24);
      // …and the footer picks it up, so the action still clears the home
      // indicator.
      expect(
        StyleSheet.flatten(
          withFooter.getByTestId("bottom-sheet-footer").props.style,
        ).paddingBottom,
      ).toBe(12 + inset);
    });
  });

  it("keeps the sheet mounted across a parent-driven visible:true->false so it animates DOWN (PR #83 Lead 6)", () => {
    // Open, then flip visible to false via re-render. The sheet must NOT
    // unmount synchronously (which would null the ref and snap shut) — it stays
    // mounted at index=-1 so gorhom's close() animation can run.
    const { rerender, queryByTestId } = renderWithTheme(
      <BottomSheet visible onClose={() => undefined} testID="sheet">
        <Text>body</Text>
      </BottomSheet>,
    );
    expect(queryByTestId("gorhom-bottom-sheet")).toBeTruthy();
    rerender(
      <BottomSheet visible={false} onClose={() => undefined} testID="sheet">
        <Text>body</Text>
      </BottomSheet>,
    );
    // Still mounted after the close request (drives close() animation rather
    // than an instant unmount).
    expect(queryByTestId("gorhom-bottom-sheet")).toBeTruthy();
  });
});

describe("height=content", () => {
  it("sizes the sheet to its body with gorhom's dynamic sizing and no snap point", () => {
    const r = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => {}}
        height="content"
        contentPadding={{ top: 4, bottom: 28 }}
        testID="fit-sheet"
      >
        <Text>Leave Brad’s session?</Text>
      </BottomSheet>,
    );
    const sheet = r.UNSAFE_getByType(GorhomBottomSheet);
    expect(sheet.props.enableDynamicSizing).toBe(true);
    expect(sheet.props.snapPoints).toBeUndefined();
    expect(r.getByText("Leave Brad’s session?")).toBeTruthy();
    expect(r.queryByTestId("bottom-sheet-static-body")).toBeNull();
    expect(r.UNSAFE_queryByType(BottomSheetScrollView)).toBeNull();
  });

  it("draws the eyebrow and title as a header above the body (PER-132 Your meals)", () => {
    const r = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => {}}
        height="content"
        title="Your meals"
        eyebrow="Mealprint"
        scrollable={false}
        testID="fit-sheet"
      >
        <Text>Breakfast</Text>
      </BottomSheet>,
    );
    const sheet = within(r.getByTestId("fit-sheet"));
    expect(sheet.getByRole("header", { name: "Your meals" })).toBeTruthy();
    expect(sheet.getByText("Mealprint")).toBeTruthy();
    // The header sits outside the padded body, as in the scrolling branch.
    expect(
      within(r.getByTestId("bottom-sheet-content-body")).queryByText(
        "Your meals",
      ),
    ).toBeNull();
    expect(
      within(r.getByTestId("bottom-sheet-content-body")).getByText("Breakfast"),
    ).toBeTruthy();
  });

  it("draws no header when neither title nor eyebrow is passed", () => {
    const r = renderWithTheme(
      <BottomSheet
        visible
        onClose={() => {}}
        height="content"
        testID="fit-sheet"
      >
        <Text>Leave?</Text>
      </BottomSheet>,
    );
    expect(r.queryByRole("header")).toBeNull();
  });
});

/**
 * Android back (2026-12 staging audit): an open sheet — notably the profile
 * drawer over Home — must close on the system back gesture rather than leave
 * the user stuck under it. RN's BackHandler is a no-op off Android, so these
 * tests stand in a LIFO listener stack that matches Android's dispatch order
 * (most recently added listener first; stop at the first that returns true).
 */
describe("Android back", () => {
  type Listener = () => boolean | null | undefined;
  let listeners: Listener[] = [];
  let spy: jest.SpyInstance;

  beforeEach(() => {
    listeners = [];
    spy = jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, handler) => {
        // The sheet ignores the event the real BackHandler passes.
        const listener = handler as Listener;
        listeners.push(listener);
        return {
          remove: () => {
            listeners = listeners.filter((l) => l !== listener);
          },
        };
      });
  });
  afterEach(() => spy.mockRestore());

  /** Returns true when some listener handled back (no fall-through). */
  const pressBack = () => {
    let handled = false;
    act(() => {
      for (const l of [...listeners].reverse()) {
        if (l()) {
          handled = true;
          break;
        }
      }
    });
    return handled;
  };

  function Host() {
    const [open, setOpen] = useState(true);
    return (
      <BottomSheet visible={open} onClose={() => setOpen(false)}>
        <Text>{open ? "open" : "closed"}</Text>
      </BottomSheet>
    );
  }

  it("closes the open sheet and consumes the back press", () => {
    const r = renderWithTheme(<Host />);
    expect(r.getByText("open")).toBeTruthy();
    expect(pressBack()).toBe(true);
    expect(r.getByText("closed")).toBeTruthy();
    // Closed: back falls through to navigation again.
    expect(listeners).toHaveLength(0);
  });

  it("a non-dismissible sheet swallows back without closing", () => {
    const onClose = jest.fn();
    const r = renderWithTheme(
      <BottomSheet visible onClose={onClose} dismissible={false}>
        <Text>busy</Text>
      </BottomSheet>,
    );
    expect(pressBack()).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    // …and the other dismiss routes are held too.
    const sheet = r.UNSAFE_getByType(GorhomBottomSheet);
    expect(sheet.props.enablePanDownToClose).toBe(false);
    expect(r.UNSAFE_getByType(BottomSheetBackdrop).props.pressBehavior).toBe(
      "none",
    );
  });

  it("with stacked sheets only the topmost closes", () => {
    function Stack() {
      const [lower, setLower] = useState(true);
      const [upper, setUpper] = useState(false);
      useEffect(() => setUpper(true), []);
      return (
        <>
          <BottomSheet visible={lower} onClose={() => setLower(false)}>
            <Text>{lower ? "lower open" : "lower closed"}</Text>
          </BottomSheet>
          <BottomSheet visible={upper} onClose={() => setUpper(false)}>
            <Text>{upper ? "upper open" : "upper closed"}</Text>
          </BottomSheet>
        </>
      );
    }
    const r = renderWithTheme(<Stack />);
    expect(r.getByText("upper open")).toBeTruthy();
    pressBack();
    expect(r.getByText("upper closed")).toBeTruthy();
    expect(r.getByText("lower open")).toBeTruthy();
    pressBack();
    expect(r.getByText("lower closed")).toBeTruthy();
  });

  it("does not listen while hidden", () => {
    renderWithTheme(
      <BottomSheet visible={false} onClose={() => undefined}>
        <Text>x</Text>
      </BottomSheet>,
    );
    expect(listeners).toHaveLength(0);
  });
});

/**
 * Barcode camera left "in use" (2026-12 staging audit): a pan-down close
 * settles gorhom at -1 BEFORE the parent drops `visible`, and gorhom never
 * reports -1 again. The children (CameraView) must unmount anyway.
 */
describe("unmounting after close", () => {
  const sheet = (visible: boolean) => (
    <BottomSheet visible={visible} onClose={() => undefined}>
      <Text testID="child">child</Text>
    </BottomSheet>
  );

  it("unmounts the children after a pan-down close once the parent hides it", () => {
    const r = renderWithTheme(sheet(true));
    const gorhom = r.getByTestId("gorhom-bottom-sheet");
    act(() => {
      gorhom.props.onChange(0);
    });
    act(() => {
      gorhom.props.onChange(-1);
    });
    r.rerender(sheet(false));
    expect(r.queryByTestId("child")).toBeNull();
    expect(r.queryByTestId("gorhom-bottom-sheet")).toBeNull();
  });

  it("unmounts after a parent-driven close settles at -1", () => {
    const r = renderWithTheme(sheet(true));
    r.rerender(sheet(false));
    // Still sliding down.
    expect(r.getByTestId("child")).toBeTruthy();
    act(() => {
      r.getByTestId("gorhom-bottom-sheet").props.onChange(-1);
    });
    expect(r.queryByTestId("child")).toBeNull();
  });

  it("unmounts via the fallback when gorhom never reports the close", () => {
    jest.useFakeTimers();
    try {
      const r = renderWithTheme(sheet(true));
      r.rerender(sheet(false));
      act(() => {
        jest.advanceTimersByTime(CLOSE_SETTLE_MAX_MS);
      });
      expect(r.queryByTestId("child")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("reopens after a pan-down close", () => {
    const r = renderWithTheme(sheet(true));
    act(() => {
      r.getByTestId("gorhom-bottom-sheet").props.onChange(-1);
    });
    r.rerender(sheet(false));
    r.rerender(sheet(true));
    expect(r.getByTestId("child")).toBeTruthy();
  });
});
