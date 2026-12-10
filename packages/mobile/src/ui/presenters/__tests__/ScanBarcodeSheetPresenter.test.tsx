import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  ScanBarcodeSheetPresenter,
  type ScanBarcodeSheetProps,
} from "../ScanBarcodeSheetPresenter";
import type { FoodViewProps } from "../fuel/FoodViewPresenter";

const view: FoodViewProps = {
  title: "Simply Tikka Chicken Breast Pieces",
  source: { kind: "scanned", text: "Scanned · Open Food Facts" },
  servings: [
    { key: "own", label: "1 serving (240 g)" },
    { key: "100", label: "100 g" },
  ],
  servingKey: "own",
  onSelectServing: jest.fn(),
  amountText: "1",
  onChangeAmount: jest.fn(),
  weightLabel: "240 g",
  meals: [{ key: "m-4", label: "Meal 4" }],
  mealKey: "m-4",
  mealLabel: "Meal 4",
  chips: [{ label: "1 serving", value: 1, on: true }],
  onPickChip: jest.fn(),
  macros: { kcal: 334, proteinG: 69, carbsG: 2, fatG: 5 },
  factsFor: "240 g",
  per100: { kcal: 139, proteinG: 28.75, carbsG: 0.83, fatG: 2.08 },
  confirmLabel: "Log it",
  onConfirm: jest.fn(),
  canConfirm: true,
};

function render(over: Partial<ScanBarcodeSheetProps> = {}) {
  const props: ScanBarcodeSheetProps = {
    visible: true,
    onClose: jest.fn(),
    stage: "scanning",
    hasPermission: true,
    onRequestPermission: jest.fn(),
    onBarcodeScanned: jest.fn(),
    isResolving: false,
    view: null,
    logLabel: "Log 334 kcal to Meal 4",
    canLog: true,
    onLog: jest.fn(),
    onQuickLog: jest.fn(),
    onRescan: jest.fn(),
    ...over,
  };
  return {
    ...renderWithTheme(<ScanBarcodeSheetPresenter {...props} />),
    props,
  };
}

describe("ScanBarcodeSheetPresenter", () => {
  it("prompts for camera permission when not granted", () => {
    const { getByTestId, props } = render({ hasPermission: false });
    expect(getByTestId("scan-permission")).toBeTruthy();
    fireEvent.press(getByTestId("scan-grant"));
    expect(props.onRequestPermission).toHaveBeenCalled();
  });

  it("mounts the camera when permission is granted", () => {
    const { getByTestId, getByText } = render({ hasPermission: true });
    expect(getByTestId("scan-camera")).toBeTruthy();
    expect(getByText("Scan barcode")).toBeTruthy();
  });

  it("releases the camera as soon as the sheet is closed, while it slides down", () => {
    const r = render();
    expect(r.getByTestId("scan-camera")).toBeTruthy();
    r.rerender(<ScanBarcodeSheetPresenter {...r.props} visible={false} />);
    // The sheet body is still mounted for the close animation…
    expect(r.getByTestId("scan-camera-wrap")).toBeTruthy();
    // …but the CameraView (which holds the device camera) is gone.
    expect(r.queryByTestId("scan-camera")).toBeNull();
  });

  it("passes a camera read on as the code", () => {
    const { getByTestId, props } = render();
    fireEvent(getByTestId("scan-camera"), "barcodeScanned", {
      data: "5000000000240",
    });
    expect(props.onBarcodeScanned).toHaveBeenCalledWith("5000000000240");
  });

  it("shows a found food in the N3 food view with Log and Quick log (canvas N2c)", () => {
    const { getByTestId, getByText, queryByText, queryByTestId, props } =
      render({ stage: "found", view });
    expect(getByTestId("scan-found")).toBeTruthy();
    expect(getByText("Simply Tikka Chicken Breast Pieces")).toBeTruthy();
    expect(getByText("Scanned · Open Food Facts")).toBeTruthy();
    // The October sheet is gone: no title, QUICK LOG eyebrow or Scan again.
    expect(queryByText("Scan barcode")).toBeNull();
    expect(queryByText("QUICK LOG")).toBeNull();
    expect(queryByTestId("scan-rescan")).toBeNull();

    fireEvent.press(getByText("Log 334 kcal to Meal 4"));
    expect(props.onLog).toHaveBeenCalled();
    fireEvent.press(getByText("Numbers wrong? Quick log from the label"));
    expect(props.onQuickLog).toHaveBeenCalled();
  });

  it("keeps the past-day line over a found food (BRIEF-7 QA-20)", () => {
    const { getByText } = render({
      stage: "found",
      view,
      dayContext: "TUESDAY · JUL 21",
    });
    expect(getByText("TUESDAY · JUL 21")).toBeTruthy();
  });

  it("renders the not-found, offline, and unavailable states with Scan again", () => {
    const nf = render({ stage: "not-found" });
    expect(nf.getByTestId("scan-not-found")).toBeTruthy();
    fireEvent.press(nf.getByTestId("scan-not-found-rescan"));
    expect(nf.props.onRescan).toHaveBeenCalled();
    expect(
      render({ stage: "offline" }).getByTestId("scan-offline"),
    ).toBeTruthy();
    expect(
      render({ stage: "unavailable" }).getByTestId("scan-unavailable"),
    ).toBeTruthy();
  });

  it('shows a plain "QUICK LOG" eyebrow with no day-context', () => {
    const { getByText, queryByText } = render();
    expect(getByText("QUICK LOG")).toBeTruthy();
    expect(queryByText(/QUICK LOG ·/)).toBeNull();
  });

  it("appends the day-context to the eyebrow when logging onto a past day (BRIEF-7 QA-20)", () => {
    const { getByText, queryByText } = render({
      dayContext: "TUESDAY · JUL 21",
    });
    expect(getByText("QUICK LOG · TUESDAY · JUL 21")).toBeTruthy();
    expect(queryByText("QUICK LOG")).toBeNull();
  });
});
