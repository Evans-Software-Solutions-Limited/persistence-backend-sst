import { act, fireEvent, render, screen } from "@testing-library/react-native";
import {
  AccessibilityInfo,
  Alert,
  Keyboard,
  Modal,
  Platform,
} from "react-native";

import { useReducedMotionGate } from "@/ui/hooks/useReducedMotionGate";
import { PaletteMode } from "@/ui/theme/ColourMode";
import { Sentry } from "@/lib/sentry";
import { BUTTON_MAX_FONT_SCALE, PopUp } from "../PopUp";
import { PopUpHost } from "../PopUpHost";
import {
  currentPopUp,
  inPopUpOrder,
  popUpLook,
  registerPopUpHost,
  resetPopUpsForTests,
  safeAnswer,
  showPopUp,
  type PopUpButton,
  type PopUpHandle,
} from "../popUpQueue";

function styleOf(testID: string): Record<string, unknown> {
  const style = screen.getByTestId(testID).props.style;
  const flat = typeof style === "function" ? style({ pressed: false }) : style;
  return Object.assign({}, ...[flat].flat(Infinity).filter(Boolean));
}

jest.mock("@/ui/hooks/useReducedMotionGate", () => ({
  useReducedMotionGate: jest.fn(() => ({ reduced: false })),
}));

type Node = { props: { children?: unknown } };

/** The words of a text, or of a button's label. */
function textOf(node: Node): string {
  const { children } = node.props;
  if (typeof children === "string") return children;
  const child = [children].flat(Infinity).find(Boolean) as Node;
  return textOf(child);
}

beforeEach(() => {
  // React Native's own Jest set-up already mocks some of what is spied on
  // below, and restoring a spy leaves those calls in place.
  jest.clearAllMocks();
  jest.mocked(useReducedMotionGate).mockReturnValue({
    reduced: false,
  } as ReturnType<typeof useReducedMotionGate>);
  resetPopUpsForTests();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("popUpQueue rules", () => {
  it("puts Cancel last and keeps the other buttons in the order given", () => {
    const buttons: PopUpButton[] = [
      { text: "Cancel", style: "cancel" },
      { text: "Camera" },
      { text: "Remove", style: "destructive" },
    ];
    expect(inPopUpOrder(buttons).map((b) => b.text)).toEqual([
      "Camera",
      "Remove",
      "Cancel",
    ]);
  });

  it("draws a button by its style unless a look is given", () => {
    expect(popUpLook({ text: "OK" })).toBe("choice");
    expect(popUpLook({ text: "Delete", style: "destructive" })).toBe("danger");
    expect(popUpLook({ text: "Cancel", style: "cancel" })).toBe("cancel");
    expect(
      popUpLook({ text: "Keep going", style: "cancel", look: "choice" }),
    ).toBe("choice");
    expect(popUpLook({ text: "Update now", look: "filled" })).toBe("filled");
  });

  it("takes Cancel as the safe answer", () => {
    const cancel: PopUpButton = { text: "Cancel", style: "cancel" };
    expect(safeAnswer([{ text: "Delete", style: "destructive" }, cancel])).toBe(
      cancel,
    );
  });

  it("takes a lone harmless button as the safe answer", () => {
    const ok: PopUpButton = { text: "OK" };
    expect(safeAnswer([ok])).toBe(ok);
  });

  it("has no safe answer when neither choice is Cancel", () => {
    expect(
      safeAnswer([
        { text: "Resume" },
        { text: "Discard", style: "destructive" },
      ]),
    ).toBeNull();
  });

  it("never treats a lone button that deletes as safe", () => {
    expect(safeAnswer([{ text: "Delete", style: "destructive" }])).toBeNull();
    expect(safeAnswer([{ text: "Delete", look: "danger" }])).toBeNull();
  });

  it("never treats a Cancel drawn as danger as safe", () => {
    expect(
      safeAnswer([
        { text: "Keep" },
        { text: "Discard", style: "cancel", look: "danger" },
      ]),
    ).toBeNull();
  });

  it("never treats a lone filled button as safe: it has to be meant", () => {
    expect(safeAnswer([{ text: "Update now", look: "filled" }])).toBeNull();
  });

  it("has no safe answer when the pop-up can't be closed", () => {
    expect(
      safeAnswer([{ text: "Update now", look: "filled" }], {
        dismissible: false,
      }),
    ).toBeNull();
  });
});

describe("PopUp", () => {
  it("shows the title as a heading, each paragraph, and the buttons", () => {
    render(
      <PopUp
        title="Delete Account?"
        body={"First paragraph.\n\nSecond paragraph."}
        buttons={[{ text: "Cancel", style: "cancel" }, { text: "Delete" }]}
        onPress={jest.fn()}
      />,
    );
    expect(textOf(screen.getByRole("header"))).toBe("Delete Account?");
    expect(textOf(screen.getByTestId("pop-up-body-0"))).toBe(
      "First paragraph.",
    );
    expect(textOf(screen.getByTestId("pop-up-body-1"))).toBe(
      "Second paragraph.",
    );
    expect(textOf(screen.getByTestId("pop-up-button-0"))).toBe("Delete");
    expect(textOf(screen.getByTestId("pop-up-button-1"))).toBe("Cancel");
  });

  it("shows no text block when there is no body", () => {
    render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    expect(screen.queryByTestId("pop-up-body-0")).toBeNull();
  });

  it("hands the pressed button to the parent", () => {
    const onPress = jest.fn();
    const resume: PopUpButton = { text: "Resume" };
    render(
      <PopUp
        title="Resume workout?"
        buttons={[resume, { text: "Discard", style: "destructive" }]}
        onPress={onPress}
      />,
    );
    fireEvent.press(screen.getByText("Resume"));
    expect(onPress).toHaveBeenCalledWith(resume);
  });

  it("tells the parent about a tap outside", () => {
    const onOutside = jest.fn();
    render(
      <PopUp
        title="Add a set first"
        buttons={[{ text: "OK" }]}
        onPress={jest.fn()}
        onOutside={onOutside}
      />,
    );
    fireEvent.press(screen.getByTestId("pop-up-outside"));
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a tap outside when the parent gave no meaning for it", () => {
    const onPress = jest.fn();
    render(
      <PopUp
        title="Resume workout?"
        buttons={[{ text: "Resume" }, { text: "Discard" }]}
        onPress={onPress}
      />,
    );
    fireEvent.press(screen.getByTestId("pop-up-outside"));
    expect(onPress).not.toHaveBeenCalled();
  });

  it("keeps the tap-outside area away from screen readers", () => {
    render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    const outside = screen.getByTestId("pop-up-outside");
    expect(outside.props.accessible).toBe(false);
    expect(outside.props.importantForAccessibility).toBe("no");
  });

  it("treats the VoiceOver escape gesture as a tap outside", () => {
    const onOutside = jest.fn();
    render(
      <PopUp
        title="Saved"
        buttons={[{ text: "OK" }]}
        onPress={jest.fn()}
        onOutside={onOutside}
      />,
    );
    const box = screen.getByTestId("pop-up");
    expect(box.props.accessibilityViewIsModal).toBe(true);
    act(() => {
      box.props.onAccessibilityEscape();
    });
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it("moves screen-reader focus to the title and closes the keyboard", () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => undefined);
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    expect(dismiss).toHaveBeenCalled();
    expect(focus).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("doesn't ask for focus after it has gone", () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => undefined);
    const view = render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    view.unmount();
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focus).not.toHaveBeenCalled();
  });

  it("locks every button and shows the working text while busy", () => {
    const onPress = jest.fn();
    const onOutside = jest.fn();
    const signOut: PopUpButton = {
      text: "Sign out",
      busyText: "Signing out…",
      style: "destructive",
    };
    render(
      <PopUp
        title="Sign out?"
        buttons={[{ text: "Cancel", style: "cancel" }, signOut]}
        onPress={onPress}
        onOutside={onOutside}
        busy={signOut}
      />,
    );
    expect(screen.getByText("Signing out…")).toBeTruthy();
    expect(screen.queryByText("Sign out")).toBeNull();
    const [first, second] = screen.getAllByRole("button");
    expect(first.props.accessibilityState).toEqual({
      disabled: true,
      busy: true,
    });
    expect(second.props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
    expect(styleOf("pop-up-button-0").opacity).toBe(0.5);
    fireEvent.press(screen.getByText("Cancel"));
    fireEvent.press(screen.getByTestId("pop-up-outside"));
    expect(onPress).not.toHaveBeenCalled();
    expect(onOutside).not.toHaveBeenCalled();
  });

  it("stops button words growing past the room the box has", () => {
    render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    expect(screen.getByText("OK").props.maxFontSizeMultiplier).toBe(
      BUTTON_MAX_FONT_SCALE,
    );
    expect(
      screen.getByTestId("pop-up-title").props.maxFontSizeMultiplier,
    ).toBeUndefined();
  });

  it("draws its layer again when the route changes, keeping its state", () => {
    const save: PopUpButton = { text: "Save", busyText: "Saving…" };
    const view = render(
      <PopUp
        title="Save?"
        buttons={[save]}
        onPress={jest.fn()}
        busy={save}
        layerKey="/home"
      />,
    );
    const before = screen.getByTestId("pop-up");
    view.rerender(
      <PopUp
        title="Save?"
        buttons={[save]}
        onPress={jest.fn()}
        busy={save}
        layerKey="/home/settings"
      />,
    );
    expect(screen.getByTestId("pop-up")).not.toBe(before);
    expect(screen.getByText("Saving…")).toBeTruthy();
  });

  it("gives every button at least 48pt", () => {
    render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    expect(styleOf("pop-up-button-0").minHeight).toBe(48);
  });

  it("uses the canvas colours in dark", () => {
    render(
      <PopUp
        title="Profile Picture"
        buttons={[
          { text: "Camera" },
          { text: "Remove", style: "destructive" },
          { text: "Update now", look: "filled" },
          { text: "Cancel", style: "cancel" },
        ]}
        onPress={jest.fn()}
      />,
    );
    expect(styleOf("pop-up-outside").backgroundColor).toBe("rgba(0,0,0,0.65)");
    expect(styleOf("pop-up-box")).toMatchObject({
      backgroundColor: "#12141D",
      borderColor: "rgba(255,255,255,0.10)",
      maxWidth: 320,
      borderRadius: 20,
    });
    expect(styleOf("pop-up-button-0")).toMatchObject({
      backgroundColor: "transparent",
      borderColor: "rgba(34,211,238,0.55)",
    });
    expect(styleOf("pop-up-button-1").borderColor).toBe(
      "rgba(248,113,113,0.60)",
    );
    expect(styleOf("pop-up-button-2")).toMatchObject({
      backgroundColor: "#22D3EE",
      borderColor: "#22D3EE",
    });
    expect(styleOf("pop-up-button-3").borderColor).toBe(
      "rgba(255,255,255,0.22)",
    );
  });

  it("uses the canvas colours in light", () => {
    render(
      <PaletteMode mode="light">
        <PopUp
          title="Profile Picture"
          buttons={[
            { text: "Camera" },
            { text: "Remove", style: "destructive" },
            { text: "Update now", look: "filled" },
            { text: "Cancel", style: "cancel" },
          ]}
          onPress={jest.fn()}
        />
      </PaletteMode>,
    );
    expect(styleOf("pop-up-outside").backgroundColor).toBe(
      "rgba(15,17,28,0.46)",
    );
    expect(styleOf("pop-up-box")).toMatchObject({
      backgroundColor: "#FFFFFF",
      borderColor: "rgba(15,23,42,0.16)",
    });
    expect(styleOf("pop-up-button-0").borderColor).toBe("#0A7D9B");
    expect(styleOf("pop-up-button-1").borderColor).toBe("#DC2626");
    expect(styleOf("pop-up-button-2")).toMatchObject({
      backgroundColor: "#06B6D4",
      borderColor: "#0A7D9B",
    });
    expect(styleOf("pop-up-button-3").borderColor).toBe("#80869A");
  });

  it("can stand on the plain page colour", () => {
    render(
      <PopUp
        title="Update required"
        buttons={[{ text: "Update now", look: "filled" }]}
        onPress={jest.fn()}
        backdrop="page"
      />,
    );
    expect(styleOf("pop-up-outside").backgroundColor).toBe("#0A0B12");
  });

  it("limits the box to the screen so long text scrolls and buttons stay", () => {
    render(
      <PopUp
        title="Delete Account?"
        body={"Long. ".repeat(400)}
        buttons={[{ text: "Delete", style: "destructive" }]}
        onPress={jest.fn()}
      />,
    );
    const box = styleOf("pop-up-box");
    expect(typeof box.maxHeight).toBe("number");
    // The words are inside the scroller; the buttons are outside it.
    const words = screen.getByTestId("pop-up-words");
    expect(() =>
      // eslint-disable-next-line testing-library/no-node-access
      words.findByProps({ testID: "pop-up-button-0" }),
    ).toThrow();
  });

  it("fades in, and appears at once with reduced motion", () => {
    const first = render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    expect(styleOf("pop-up").opacity).not.toBe(1);
    first.unmount();

    jest.mocked(useReducedMotionGate).mockReturnValue({
      reduced: true,
    } as ReturnType<typeof useReducedMotionGate>);
    render(
      <PopUp title="Saved" buttons={[{ text: "OK" }]} onPress={jest.fn()} />,
    );
    expect(JSON.stringify(styleOf("pop-up").opacity)).toBe("1");
  });

  it("keeps a busy button's own words when it has no working text", () => {
    const save: PopUpButton = { text: "Save" };
    render(
      <PopUp title="Save?" buttons={[save]} onPress={jest.fn()} busy={save} />,
    );
    expect(screen.getByText("Save")).toBeTruthy();
  });

  describe("on Android", () => {
    const original = Platform.OS;
    beforeEach(() => {
      Platform.OS = "android";
    });
    afterEach(() => {
      Platform.OS = original;
    });

    it("can give the back button its own meaning", () => {
      const onOutside = jest.fn();
      const onBack = jest.fn();
      render(
        <PopUp
          title="Email updates"
          buttons={[{ text: "Yes" }, { text: "No" }]}
          onPress={jest.fn()}
          onOutside={onOutside}
          onBack={onBack}
        />,
      );
      act(() => {
        screen.UNSAFE_getByType(Modal).props.onRequestClose();
      });
      expect(onBack).toHaveBeenCalledTimes(1);
      expect(onOutside).not.toHaveBeenCalled();
    });

    it("closes on back without answering, when asked to", () => {
      render(<PopUpHost />);
      const onYes = jest.fn();
      const onNo = jest.fn();
      const onDismiss = jest.fn();
      act(() => {
        showPopUp(
          "Email updates",
          undefined,
          [
            { text: "Yes", onPress: onYes },
            { text: "No", onPress: onNo },
          ],
          { androidBack: "close", onDismiss },
        );
      });
      fireEvent.press(screen.getByTestId("pop-up-outside"));
      expect(screen.getByText("Email updates")).toBeTruthy();
      act(() => {
        screen.UNSAFE_getByType(Modal).props.onRequestClose();
        screen.UNSAFE_queryByType(Modal)?.props.onRequestClose();
      });
      expect(screen.queryByText("Email updates")).toBeNull();
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(onYes).not.toHaveBeenCalled();
      expect(onNo).not.toHaveBeenCalled();
    });

    it("treats the back button as a tap outside", () => {
      const onOutside = jest.fn();
      render(
        <PopUp
          title="Saved"
          buttons={[{ text: "OK" }]}
          onPress={jest.fn()}
          onOutside={onOutside}
        />,
      );
      const modal = screen.UNSAFE_getByType(Modal);
      act(() => {
        modal.props.onRequestClose();
      });
      expect(onOutside).toHaveBeenCalledTimes(1);
    });
  });
});

describe("showPopUp with a host", () => {
  it("shows OK when no buttons are given, and closes on a press", () => {
    render(<PopUpHost />);
    act(() => {
      showPopUp("Add a set first", "Log at least one complete set.");
    });
    expect(screen.getByText("Add a set first")).toBeTruthy();
    fireEvent.press(screen.getByText("OK"));
    expect(screen.queryByText("Add a set first")).toBeNull();
  });

  it("runs the button in the press that closes it", () => {
    render(<PopUpHost />);
    const seen: boolean[] = [];
    act(() => {
      showPopUp("Resume workout?", undefined, [
        {
          text: "Resume",
          onPress: () => {
            seen.push(screen.queryByText("Resume workout?") !== null);
          },
        },
        { text: "Discard", style: "destructive" },
      ]);
    });
    fireEvent.press(screen.getByText("Resume"));
    expect(seen).toEqual([true]);
    expect(screen.queryByText("Resume workout?")).toBeNull();
  });

  it("tells the caller when it is drawn, not when it joins the queue", () => {
    render(<PopUpHost />);
    const firstShown = jest.fn();
    const secondShown = jest.fn();
    act(() => {
      showPopUp("First", undefined, undefined, { onShown: firstShown });
      showPopUp("Second", undefined, undefined, { onShown: secondShown });
    });
    expect(firstShown).toHaveBeenCalledTimes(1);
    expect(secondShown).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText("OK"));
    expect(secondShown).toHaveBeenCalledTimes(1);
    expect(firstShown).toHaveBeenCalledTimes(1);
  });

  it("never tells the caller about one taken away while waiting", () => {
    render(<PopUpHost />);
    const shown = jest.fn();
    act(() => {
      showPopUp("First");
      showPopUp("Second", undefined, undefined, { onShown: shown }).dismiss();
    });
    fireEvent.press(screen.getByText("OK"));
    expect(shown).not.toHaveBeenCalled();
  });

  it("shows one at a time, in the order asked", () => {
    render(<PopUpHost />);
    act(() => {
      showPopUp("First");
      showPopUp("Second");
    });
    expect(screen.getByText("First")).toBeTruthy();
    expect(screen.queryByText("Second")).toBeNull();
    fireEvent.press(screen.getByText("OK"));
    expect(screen.queryByText("First")).toBeNull();
    expect(screen.getByText("Second")).toBeTruthy();
    fireEvent.press(screen.getByText("OK"));
    expect(screen.queryByText("Second")).toBeNull();
  });

  it("presses Cancel on a tap outside and reports the dismissal", () => {
    render(<PopUpHost />);
    const onCancel = jest.fn();
    const onDelete = jest.fn();
    const onDismiss = jest.fn();
    act(() => {
      showPopUp(
        "Delete Account?",
        undefined,
        [
          { text: "Cancel", style: "cancel", onPress: onCancel },
          { text: "Delete", style: "destructive", onPress: onDelete },
        ],
        { onDismiss },
      );
    });
    fireEvent.press(screen.getByTestId("pop-up-outside"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText("Delete Account?")).toBeNull();
  });

  it("doesn't report a dismissal when the button itself was pressed", () => {
    render(<PopUpHost />);
    const onDismiss = jest.fn();
    act(() => {
      showPopUp("Saved", undefined, [{ text: "OK" }], { onDismiss });
    });
    fireEvent.press(screen.getByText("OK"));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("never discards on a tap outside when neither answer is safe", () => {
    render(<PopUpHost />);
    const onResume = jest.fn();
    const onDiscard = jest.fn();
    act(() => {
      showPopUp("Resume workout?", undefined, [
        { text: "Resume", onPress: onResume },
        { text: "Discard", style: "destructive", onPress: onDiscard },
      ]);
    });
    fireEvent.press(screen.getByTestId("pop-up-outside"));
    expect(onResume).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
    expect(screen.getByText("Resume workout?")).toBeTruthy();
  });

  it("stays put on a tap outside when it can't be closed", () => {
    render(<PopUpHost />);
    const onUpdate = jest.fn();
    act(() => {
      showPopUp(
        "Update required",
        undefined,
        [{ text: "Update now", look: "filled", onPress: onUpdate }],
        { dismissible: false, backdrop: "page", testID: "update" },
      );
    });
    fireEvent.press(screen.getByTestId("update-outside"));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText("Update required")).toBeTruthy();
  });

  it("runs a button once however often it is tapped", () => {
    render(<PopUpHost />);
    const onPress = jest.fn();
    act(() => {
      showPopUp("Saved", undefined, [{ text: "OK", onPress }]);
    });
    const ok = screen.getByText("OK");
    act(() => {
      fireEvent.press(ok);
      fireEvent.press(ok);
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("stays open and locked while a working button runs, then closes", async () => {
    render(<PopUpHost />);
    let finish: () => void = () => undefined;
    const onPress = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    act(() => {
      showPopUp("Sign out?", undefined, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign out",
          busyText: "Signing out…",
          style: "destructive",
          onPress,
        },
      ]);
    });
    fireEvent.press(screen.getByText("Sign out"));
    expect(screen.getByText("Signing out…")).toBeTruthy();
    fireEvent.press(screen.getByText("Cancel"));
    fireEvent.press(screen.getByTestId("pop-up-outside"));
    expect(screen.getByText("Sign out?")).toBeTruthy();
    expect(onPress).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
    });
    expect(screen.queryByText("Sign out?")).toBeNull();
  });

  it("stays open for another try when the work fails", async () => {
    render(<PopUpHost />);
    const onPress = jest
      .fn<Promise<void>, []>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    act(() => {
      showPopUp("Sign out?", undefined, [
        { text: "Sign out", busyText: "Signing out…", onPress },
      ]);
    });
    await act(async () => {
      fireEvent.press(screen.getByText("Sign out"));
    });
    expect(screen.getByText("Sign out")).toBeTruthy();
    expect(screen.getByRole("button").props.accessibilityState).toEqual({
      disabled: false,
      busy: false,
    });
    await act(async () => {
      fireEvent.press(screen.getByText("Sign out"));
    });
    expect(screen.queryByText("Sign out?")).toBeNull();
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("reports a working button's failure instead of losing it", async () => {
    render(<PopUpHost />);
    const report = jest.spyOn(Sentry, "captureException");
    const cause = new TypeError("no session");
    act(() => {
      showPopUp("Sign out?", undefined, [
        {
          text: "Sign out",
          busyText: "Signing out…",
          onPress: () => {
            throw cause;
          },
        },
      ]);
    });
    await act(async () => {
      fireEvent.press(screen.getByText("Sign out"));
    });
    expect(report).toHaveBeenCalledWith(cause);
  });

  it("sends a screen reader back to the control that opened it", () => {
    render(<PopUpHost />);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => undefined);
    const opener = { current: { tag: "remove-row-12" } };
    act(() => {
      showPopUp("Remove?", undefined, [{ text: "Cancel", style: "cancel" }], {
        returnFocusTo: opener,
      });
    });
    act(() => {
      jest.advanceTimersByTime(100);
    });
    focus.mockClear();
    fireEvent.press(screen.getByText("Cancel"));
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(opener.current, "focus");
  });

  it("leaves focus alone when the opener has gone or none was given", () => {
    render(<PopUpHost />);
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => undefined);
    act(() => {
      showPopUp("Saved", undefined, undefined, {
        returnFocusTo: { current: null },
      });
      showPopUp("Saved again");
    });
    act(() => {
      jest.advanceTimersByTime(100);
    });
    fireEvent.press(screen.getByText("OK"));
    act(() => {
      jest.advanceTimersByTime(100);
    });
    fireEvent.press(screen.getByText("OK"));
    focus.mockClear();
    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(focus).not.toHaveBeenCalled();
  });

  it("stays open when a working button throws straight away", async () => {
    render(<PopUpHost />);
    act(() => {
      showPopUp("Sign out?", undefined, [
        {
          text: "Sign out",
          busyText: "Signing out…",
          onPress: () => {
            throw new Error("no session");
          },
        },
      ]);
    });
    await act(async () => {
      fireEvent.press(screen.getByText("Sign out"));
    });
    expect(screen.getByText("Sign out")).toBeTruthy();
  });

  it("can be taken away by the caller, shown or still waiting", () => {
    render(<PopUpHost />);
    let first: PopUpHandle = { dismiss: () => undefined };
    let second: PopUpHandle = { dismiss: () => undefined };
    act(() => {
      first = showPopUp("First");
      second = showPopUp("Second");
      showPopUp("Third");
    });
    act(() => second.dismiss());
    expect(screen.getByText("First")).toBeTruthy();
    act(() => first.dismiss());
    expect(screen.getByText("Third")).toBeTruthy();
    act(() => first.dismiss());
    expect(screen.getByText("Third")).toBeTruthy();
  });

  it("starts the next pop-up unlocked after a busy one", async () => {
    render(<PopUpHost />);
    act(() => {
      showPopUp("Sign out?", undefined, [
        {
          text: "Sign out",
          busyText: "Signing out…",
          onPress: () => Promise.resolve(),
        },
      ]);
      showPopUp("Signed out");
    });
    await act(async () => {
      fireEvent.press(screen.getByText("Sign out"));
    });
    expect(screen.getByText("Signed out")).toBeTruthy();
    expect(screen.getByRole("button").props.accessibilityState).toEqual({
      disabled: false,
      busy: false,
    });
  });

  it("keeps a pop-up whose work failed after its host left", async () => {
    const view = render(<PopUpHost />);
    let fail: (cause: Error) => void = () => undefined;
    act(() => {
      showPopUp("Sign out?", undefined, [
        {
          text: "Sign out",
          busyText: "Signing out…",
          onPress: () =>
            new Promise<void>((_resolve, reject) => {
              fail = reject;
            }),
        },
      ]);
    });
    fireEvent.press(screen.getByText("Sign out"));
    view.unmount();
    await act(async () => {
      fail(new Error("offline"));
    });
    // Still waiting, for the next host to show again.
    expect(currentPopUp()?.title).toBe("Sign out?");
  });
});

describe("showPopUp without a host", () => {
  it("counts a host as gone once, however often it says so", () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const leaveFirst = registerPopUpHost();
    registerPopUpHost();
    leaveFirst();
    leaveFirst();
    showPopUp("Saved");
    expect(alert).not.toHaveBeenCalled();
  });
  it("falls back to the system alert so nothing is lost", () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const onDelete = jest.fn();
    const onDismiss = jest.fn();
    const handle = showPopUp(
      "Delete Account?",
      "This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: onDelete },
      ],
      { onDismiss },
    );
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, body, buttons, options] = alert.mock.calls[0];
    expect(title).toBe("Delete Account?");
    expect(body).toBe("This can't be undone.");
    expect(buttons).toEqual([
      { text: "Cancel", style: "cancel", onPress: undefined },
      { text: "Delete", style: "destructive", onPress: expect.any(Function) },
    ]);
    expect(options?.cancelable).toBe(true);
    buttons?.[1].onPress?.();
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(() => handle.dismiss()).not.toThrow();
  });

  it("gives the system alert an OK and no way out when nothing is safe", () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    showPopUp("Saved");
    expect(alert.mock.calls[0][2]).toEqual([
      { text: "OK", style: undefined, onPress: undefined },
    ]);
    showPopUp("Resume workout?", undefined, [
      { text: "Resume" },
      { text: "Discard", style: "destructive" },
    ]);
    expect(alert.mock.calls[1][3]?.cancelable).toBe(false);
  });

  it("runs the safe answer when the system alert is dismissed (Android)", () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const onCancel = jest.fn();
    const onDelete = jest.fn();
    const onDismiss = jest.fn();
    showPopUp(
      "Delete Account?",
      undefined,
      [
        { text: "Delete", style: "destructive", onPress: onDelete },
        { text: "Cancel", style: "cancel", onPress: onCancel },
      ],
      { onDismiss },
    );
    alert.mock.calls[0][3]?.onDismiss?.();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("runs nothing when a system alert with no safe answer is dismissed", () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const onResume = jest.fn();
    const onDiscard = jest.fn();
    showPopUp("Resume workout?", undefined, [
      { text: "Resume", onPress: onResume },
      { text: "Discard", style: "destructive", onPress: onDiscard },
    ]);
    alert.mock.calls[0][3]?.onDismiss?.();
    expect(onResume).not.toHaveBeenCalled();
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it("counts the system alert as shown", () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const onShown = jest.fn();
    showPopUp("Saved", undefined, undefined, { onShown });
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it("goes back to the system alert once the host has gone", () => {
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const view = render(<PopUpHost />);
    view.unmount();
    showPopUp("Saved");
    expect(alert).toHaveBeenCalledTimes(1);
  });
});
