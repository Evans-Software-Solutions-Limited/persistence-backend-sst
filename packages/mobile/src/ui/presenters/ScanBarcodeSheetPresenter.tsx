import { CameraView } from "expo-camera";
import { Text, View } from "@tamagui/core";
import { BottomSheet, Btn, Pill } from "@/ui/components/foundation";
import {
  FoodViewLogActions,
  FoodViewPresenter,
  type FoodViewProps,
} from "./fuel/FoodViewPresenter";
import { ColourMode } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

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
  const t = useT();
  const found = stage === "found" && view !== null;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      // The found food draws its own name (N2c); the past-day line stays.
      title={found ? undefined : t("fuel:scan.title")}
      eyebrow={
        found
          ? dayContext
          : dayContext
            ? t("fuel:scan.eyebrowDay", { day: dayContext })
            : t("fuel:scan.eyebrow")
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
              {t("fuel:scan.permission")}
            </Text>
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              onPress={onRequestPermission}
              testID="scan-grant"
            >
              {t("fuel:scan.enableCamera")}
            </Btn>
          </View>
        ) : (
          <View gap={14}>
            {/* The camera window is dark in both modes; the sheet follows. */}
            <ColourMode mode="dark">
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
                    barcodeScannerSettings={{
                      barcodeTypes: ["ean13", "upc_a"],
                    }}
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
                    {isResolving
                      ? t("fuel:scan.lookingUp")
                      : t("fuel:scan.scanning")}
                  </Pill>
                </View>
              </View>
            </ColourMode>
            <Text
              fontFamily="$body"
              fontSize={12.5}
              color="$text3"
              testID="scan-hint"
            >
              {t("fuel:scan.hint")}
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
            {t("fuel:scan.notFound")}
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onRescan}
            testID="scan-not-found-rescan"
          >
            {t("fuel:scan.again")}
          </Btn>
        </View>
      ) : stage === "offline" ? (
        <View gap={16} testID="scan-offline">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            {t("fuel:scan.offline")}
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onRescan}
            testID="scan-offline-rescan"
          >
            {t("fuel:scan.again")}
          </Btn>
        </View>
      ) : (
        <View gap={16} testID="scan-unavailable">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            {t("fuel:scan.unavailable")}
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            onPress={onRescan}
            testID="scan-unavailable-rescan"
          >
            {t("fuel:scan.again")}
          </Btn>
        </View>
      )}
    </BottomSheet>
  );
}
