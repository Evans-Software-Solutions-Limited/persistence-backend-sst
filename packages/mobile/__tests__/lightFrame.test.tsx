import {
  act,
  fireEvent,
  render,
  type RenderResult,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import ProgressPhotoViewerRoute from "../app/(app)/progress-photo-viewer";
import { useUserMode } from "@/state/user-mode";
import { ComingSoon } from "@/ui/components/ComingSoon";
import { DrawerRow } from "@/ui/components/composite";
import {
  DateCalendarModal,
  DatePickerField,
} from "@/ui/components/DatePickerField";
import { ErrorBoundary } from "@/ui/components/ErrorBoundary";
import { BottomSheet, TabBar } from "@/ui/components/foundation";
import { IconBell } from "@/ui/components/icons";
import { Input } from "@/ui/components/Input";
import { Skeleton } from "@/ui/components/Skeleton";
import { StayDark } from "@/ui/components/StayDark";
import { ScreenBackground } from "@/ui/components/ScreenBackground";
import { Text } from "@/ui/components/Text";
import {
  PhotoComparePresenter,
  type PhotoCompareProps,
} from "@/ui/presenters/coachPhotos/PhotoComparePresenter";
import { ScanBarcodeSheetPresenter } from "@/ui/presenters/ScanBarcodeSheetPresenter";
import { SignOutConfirmDialog } from "@/ui/presenters/SignOutConfirmDialog";
import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import { PaletteMode, usePalette } from "@/ui/theme/ColourMode";
import { darkColours, lightColours } from "@/ui/theme/colours";
import { frameScenes } from "../tools/screens/scenes/frame";
import { darkColoursIn, renderInLight, renderWithTheme } from "./test-utils";

function MockPhotoPage() {
  const { mode } = jest
    .requireActual<{ usePalette: typeof usePalette }>("@/ui/theme/ColourMode")
    .usePalette();
  const { Text: RNText } = jest.requireActual("react-native");
  return <RNText testID="photos">{mode}</RNText>;
}
jest.mock(
  "@/ui/containers/progressPhotos/ProgressPhotoViewerContainer",
  () => ({ ProgressPhotoViewerContainer: () => <MockPhotoPage /> }),
);
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useLocalSearchParams: () => ({ id: "client-1" }),
  useIsFocused: () => true,
}));

const noop = () => undefined;
const styleOf = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props.style as object) as Record<string, unknown>;
const tabs = [
  { id: "a", label: "Home", icon: IconBell },
  { id: "b", label: "Train", icon: IconBell, badge: "3" },
];

describe("the frame in light", () => {
  it.each(Object.keys(frameScenes).filter((name) => name !== "frame-parts"))(
    "%s has nothing dark left",
    (name) => {
      const view = renderInLight(frameScenes[name]!.render());
      expect(darkColoursIn(view)).toEqual([]);
    },
  );

  it("menu rows, inputs, skeletons and the date fields have nothing dark left", () => {
    const view = renderInLight(
      <>
        {([undefined, "trainer", "error"] as const).map((tone) => (
          <DrawerRow
            key={tone ?? "primary"}
            icon={<IconBell size={16} />}
            title="Row"
            sub="Sub"
            tone={tone}
          />
        ))}
        <DrawerRow icon={<IconBell />} title="Row" loading />
        <Input label="Email" error="Wrong" placeholder="you" />
        <Skeleton />
        <DatePickerField label="Date" value="2026-12-16" onChange={noop} />
        <DatePickerField
          variant="icon"
          label="Date"
          value="2026-12-16"
          onChange={noop}
        />
        <ComingSoon icon="time" title="Soon" description="Not yet" />
        <SignOutConfirmDialog onCancel={noop} onConfirm={noop} />
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it.each(["athlete", "coach"] as const)(
    "the open %s tab uses the readable accent",
    (mode) => {
      const view = renderInLight(
        <TabBar tabs={tabs} active="a" mode={mode} onChange={noop} />,
      );
      expect(darkColoursIn(view)).toEqual([]);
      expect(view.getByTestId("tabbar-shape").props.stroke).toBeTruthy();
      expect(styleOf(view.getByText("Train")).color).toBe(lightColours.$text3);
    },
  );

  it("a month's picker has nothing dark left", () => {
    const view = renderInLight(
      <DateCalendarModal
        visible
        label="Date"
        selectedDate="2026-12-16"
        onSelectDate={noop}
        onClose={noop}
        allowClear
      />,
    );
    fireEvent.press(view.getByText(/December/));
    expect(darkColoursIn(view)).toEqual([]);
  });
});

describe("what sits behind a sheet", () => {
  const sheet = (
    <BottomSheet visible onClose={noop} title="Sheet" accent="primary">
      <Text>Inside</Text>
    </BottomSheet>
  );
  const parts = (view: ReturnType<typeof render>) => {
    const { backgroundStyle, handleIndicatorStyle } = view.getByTestId(
      "gorhom-bottom-sheet",
    ).props;
    const backdrop = view.getByTestId("gorhom-backdrop", {
      includeHiddenElements: true,
    }).props;
    return {
      sheet: backgroundStyle.backgroundColor,
      handle: handleIndicatorStyle.backgroundColor,
      dim: [StyleSheet.flatten(backdrop.style), backdrop.opacity],
    };
  };

  it("is the library's own black in dark, as it was", () => {
    expect(parts(renderWithTheme(sheet))).toEqual({
      sheet: "#12141D",
      handle: "#22D3EE",
      dim: [{}, 0.6],
    });
  });

  it("is the lighter scrim in light", () => {
    expect(parts(renderInLight(sheet))).toEqual({
      sheet: lightColours.$surface,
      handle: lightColours.$primaryLine,
      dim: [{ backgroundColor: lightColours.$scrim }, 1],
    });
  });
});

describe("the iPhone's date wheels", () => {
  it.each([
    ["light", renderInLight],
    ["dark", renderWithTheme],
  ] as const)("are %s with the app", (mode, draw) => {
    const view = draw(
      <DatePickerField
        label="Date"
        value="2026-12-16"
        onChange={noop}
        testID="day"
      />,
    );
    fireEvent.press(view.getByTestId("day"));
    const wheels = view.UNSAFE_root.findAll(
      (node) => node.props.themeVariant !== undefined,
    );
    expect(wheels[0]!.props.themeVariant).toBe(mode);
  });
});

/** The nearest solid colour behind something. */
function pageBehind(node: ReturnType<RenderResult["getByTestId"]>): unknown {
  for (let up = node.parent; up; up = up.parent) {
    const colour = typeof up.type === "string" && styleOf(up)?.backgroundColor;
    if (colour && colour !== "transparent") return colour;
  }
  return undefined;
}
const side = (id: string, dateLabel: string) => ({
  id,
  dateLabel,
  photo: null,
});
const compareProps: PhotoCompareProps = {
  state: "ready",
  clientName: "Marcus Reid",
  clientFirst: "Marcus",
  pose: "Front",
  mode: "overview",
  left: side("a", "15 Sep"),
  right: side("b", "26 Oct"),
  dates: [{ id: "b", dateLabel: "26 Oct" }],
  strip: {
    weight: { from: "82.4", to: "80.6" },
    weightUnit: "kg",
    bodyFat: { from: "18", to: "16" },
    apart: { value: "7", unit: "wk" },
  },
  thumbs: [
    { ...side("b", "26 Oct"), selected: true },
    { ...side("a", "15 Sep"), selected: true },
  ],
  wipe: 0.5,
  offline: false,
  onBack: noop,
  onPose: noop,
  onMode: noop,
  onWipe: noop,
  onPick: noop,
  onSwap: noop,
  onRetry: noop,
};

describe("photo compare follows the mode", () => {
  it.each([
    ["overview", "trainer"],
    ["wipe", "trainer"],
    ["overview", "primary"],
  ] as const)("%s (%s) has no dark-only colour in light", (mode, accent) => {
    const light = renderInLight(
      <PhotoComparePresenter {...compareProps} mode={mode} accent={accent} />,
    );
    expect(darkColoursIn(light)).toEqual([]);
    expect(styleOf(light.getAllByText(/Compare/)[0]!).color).toBe(
      lightColours.$text,
    );
  });
});

describe("what stays dark in light", () => {
  it.each([["the photo viewer", ProgressPhotoViewerRoute]])(
    "%s, with light words in the status bar",
    (_, Route) => {
      act(() => useUserMode.setState({ mode: "coach" }));
      const view = renderInLight(<Route />);
      expect(view.getByTestId("photos").props.children).toBe("dark");
      const bars = view.UNSAFE_root.findAll(
        (node) => node.props.barStyle !== undefined,
      );
      expect(bars[0]!.props.barStyle).toBe("light-content");
      expect(pageBehind(view.getByTestId("photos"))).toBe(darkColours.$bg);
    },
  );

  it("photo compare's Side by side: two photos on black", () => {
    const light = renderInLight(
      <PhotoComparePresenter {...compareProps} mode="side" />,
    );
    const date = light.getByText("26 Oct");
    expect(styleOf(date).color).toBe(darkColours.$text);
    expect(
      styleOf(light.getByTestId("photo-compare-landscape")).backgroundColor,
    ).toBe(darkColours.$bg);
    // And light words in the status bar, over the black.
    const bars = light.UNSAFE_root.findAll(
      (node) => node.props.barStyle !== undefined,
    );
    expect(bars[0]!.props.barStyle).toBe("light-content");
  });

  it("the QR scanner's window, but not the words around it", () => {
    const view = renderInLight(
      <TogetherScannerPresenter
        camera={<Text testID="camera">x</Text>}
        onCancel={noop}
      />,
    );
    const [window] = view.UNSAFE_root.findAll(
      (node) => typeof node.type === "string" && styleOf(node)?.height === 240,
    );
    expect(styleOf(window!).backgroundColor).toBe(darkColours.$surface2);
    const about = view.getAllByText(/./)[0]!;
    expect(styleOf(about).color).toBe(lightColours.$text2);
  });

  it("the barcode scanner's window, but not the sheet's words", () => {
    const view = renderInLight(
      <ScanBarcodeSheetPresenter
        visible
        onClose={noop}
        stage="scanning"
        hasPermission
        onRequestPermission={noop}
        onBarcodeScanned={noop}
        isResolving={false}
        onRescan={noop}
        view={{} as never}
        logLabel="Log"
        canLog
        onLog={noop}
        onQuickLog={noop}
      />,
    );
    expect(styleOf(view.getByTestId("scan-camera-wrap")).backgroundColor).toBe(
      darkColours.$bg,
    );
    expect(styleOf(view.getByTestId("scan-hint")).color).toBe(
      lightColours.$text3,
    );
  });
});

it("the error screen follows the mode without a theme above it", () => {
  jest.spyOn(console, "error").mockImplementation(noop);
  const Broken = (): never => {
    throw new Error("Broken");
  };
  const draw = (mode: "light" | "dark") =>
    render(
      <PaletteMode mode={mode}>
        <ErrorBoundary>
          <Broken />
        </ErrorBoundary>
      </PaletteMode>,
    );
  expect(darkColoursIn(draw("light"))).toEqual([]);
  expect(styleOf(draw("dark").getByText("Broken")).color).toBe("#B3B3BD");
  jest.mocked(console.error).mockRestore();
});
