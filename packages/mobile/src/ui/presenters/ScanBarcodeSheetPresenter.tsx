import { CameraView } from "expo-camera";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn, Pill } from "@/ui/components/foundation";
import {
  FoodViewLogActions,
  FoodViewPresenter,
  type FoodViewProps,
} from "./fuel/FoodViewPresenter";

/**
 * <ScanBarcodeSheetPresenter> — barcode scanner sheet. Camera viewfinder with
 * a scanning status <Pill>; on-device EAN/UPC decode via expo-camera, and the
 * camera mounts only while scanning.
 *
 * PER-173: a found food opens in the N3 food view, the same view as any
 * logged food (canvas N2c, "ONE VIEW FOR EVERY FOOD", Brad 26 Oct), with
 * "Log N kcal to <meal>" and "Numbers wrong? Quick log from the label"
 * pinned below it.
 *
 * Pure: stage, the view's props and handlers are props; the container owns
 * resolve, the portion math and the log. The offline / not-found /
 * unavailable states are V2 offline-first additions (design.md § Offline
 * behaviour).
 *
 * Implements: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § <ScanBarcodeSheet>
 */

export type ScanStage =
  | "scanning"
  | "found"
  | "not-found"
  | "offline"
  | "unavailable";

export type ScanBarcodeSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** "TUESDAY · JUL 21" — set ONLY when logging onto a day other than today
   * (BRIEF-7 QA-20 day-context); omitted on today. */
  dayContext?: string;
  stage: ScanStage;
  hasPermission: boolean;
  onRequestPermission: () => void;
  onBarcodeScanned: (code: string) => void;
  isResolving: boolean;
  /**
   * PER-173: the found food, as the N3 food view shows it (N2c). Null until
   * a scan resolves.
   */
  view: FoodViewProps | null;
  /** "Log 334 kcal to Meal 4". */
  logLabel: string;
  canLog: boolean;
  onLog: () => void;
  /** "Numbers wrong? Quick log from the label" → Quick log. */
  onQuickLog: () => void;
  onRescan: () => void;
  testID?: string;
};

export function ScanBarcodeSheetPresenter({
  visible,
  onClose,
  dayContext,
  stage,
  hasPermission,
  onRequestPermission,
  onBarcodeScanned,
  isResolving,
  view,
  logLabel,
  canLog,
  onLog,
  onQuickLog,
  onRescan,
  testID = "scan-sheet",
}: ScanBarcodeSheetProps) {
  const found = stage === "found" && view !== null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      // The found food draws its own name (N2c); the past-day line stays.
      title={found ? undefined : "Scan barcode"}
      eyebrow={
        found
          ? dayContext
          : dayContext
            ? `QUICK LOG · ${dayContext}`
            : "QUICK LOG"
      }
      accent={found ? undefined : "primary"}
      height="tall"
      testID={testID}
      footer={
        found ? (
          <FoodViewLogActions
            label={logLabel}
            canLog={canLog}
            onLog={onLog}
            onQuickLog={onQuickLog}
            testID="scan-food"
          />
        ) : undefined
      }
    >
      {stage === "scanning" ? (
        !hasPermission ? (
          <View gap={16} testID="scan-permission">
            <Text fontFamily="$body" fontSize={14} color="$text2">
              Persistence needs camera access to scan food barcodes.
            </Text>
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              onPress={onRequestPermission}
              testID="scan-grant"
            >
              Enable camera
            </Btn>
          </View>
        ) : (
          <View gap={14}>
            <View
              borderRadius={16}
              overflow="hidden"
              backgroundColor="$bg"
              borderColor="$border2"
              borderWidth={1}
              testID="scan-camera-wrap"
              style={{ aspectRatio: 16 / 9, position: "relative" }}
            >
              {/* Only while the sheet is open: the sheet keeps its body
                  mounted while it slides down, and a mounted CameraView
                  holds the camera (the OS "camera in use" light stayed on
                  after closing the scanner). */}
              {visible ? (
                <CameraView
                  testID="scan-camera"
                  style={{ flex: 1 }}
                  barcodeScannerSettings={{ barcodeTypes: ["ean13", "upc_a"] }}
                  onBarcodeScanned={({ data }: { data: string }) =>
                    onBarcodeScanned(data)
                  }
                />
              ) : null}
              <View
                position="absolute"
                bottom={12}
                left={0}
                right={0}
                alignItems="center"
              >
                <Pill tone={isResolving ? "primary" : "neutral"} size="md">
                  {isResolving ? "Looking up…" : "Scanning…"}
                </Pill>
              </View>
            </View>
            <Text
              fontFamily="$body"
              fontSize={12.5}
              color="$text3"
              testID="scan-hint"
            >
              Centre the barcode in the frame. Hold still.
            </Text>
          </View>
        )
      ) : found ? (
        <View testID="scan-found">
          <FoodViewPresenter {...view} testID="scan-food" />
        </View>
      ) : stage === "not-found" ? (
        <View gap={16} testID="scan-not-found">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            We couldn&apos;t find that barcode in the database. You can add this
            food manually.
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onRescan}
            testID="scan-not-found-rescan"
          >
            Scan again
          </Btn>
        </View>
      ) : stage === "offline" ? (
        <View gap={16} testID="scan-offline">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            Food not in cache — connect to the internet to fetch it from the
            database.
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onRescan}
            testID="scan-offline-rescan"
          >
            Scan again
          </Btn>
        </View>
      ) : (
        <View gap={16} testID="scan-unavailable">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            The barcode service is unavailable right now. Please try again
            later.
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onRescan}
            testID="scan-unavailable-rescan"
          >
            Scan again
          </Btn>
        </View>
      )}
    </BottomSheet>
  );
}
