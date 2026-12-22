import { useCallback, useEffect } from "react";
import type { EquipmentPickerGroup } from "@/domain/services/loadout.service";
import { scanDraftToEquipmentIds } from "@/domain/services/loadout.service";
import { useLoadoutFlow } from "@/state/loadout-flow";
import { useEquipmentScan } from "@/ui/hooks/useEquipmentScan";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { EquipmentScanSheetPresenter } from "@/ui/presenters/loadout/EquipmentScanSheetPresenter";

/**
 * <EquipmentScanSheetContainer> — the gym-photo scan (T-3.4, AC-2.3, design D1).
 *
 * Rendered INSIDE `<LoadoutFlowContainer>` rather than at the layout root, so it
 * layers above the collect step it opens from (see that file's mount note).
 * Driven by `useLoadoutFlow`'s `scan` step.
 *
 * The camera, resize and scan call live in `useEquipmentScan`, shared with the
 * gym editor.
 *
 * ## ⚠ Error copy: every branch names its cause and offers the picker
 *
 * 402 is a conversion surface (design § 5.2 — there is no taster to fall back
 * on), 429 is the 6/day ceiling, 422 is an unreadable photo, and 503 means
 * Bedrock is down with **no cheaper fallback**. All four route to the manual
 * picker, which is the floor rather than a consolation (AC-2.1/2.2, design § 1b).
 * **None of them says "try rephrasing"** — there is no prompt to rephrase, and
 * that copy is the existing mistake at `QuickAddSheetContainer.tsx:267` and
 * `SnapAISheetContainer.tsx:100`.
 *
 * ## ⚠ Confirming a draft never saves a gym
 *
 * AC-2.3: the scan produces a DRAFT. "Use these" adapts against the confirmed
 * ids with `saveAsGym: false`; naming and saving is the manual step's job, which
 * is what "Edit the full equipment list" routes to (pre-selected). E1's 0.966
 * recall was measured on mostly-stock photos and is a ceiling, not a real-world
 * rate — silently persisting a gym from it would be persisting a guess.
 */

/** The label a scanned context carries when the user has not named it. */
export const SCANNED_GYM_LABEL = "Scanned gym";

export type EquipmentScanSheetContainerProps = {
  /** Passed through only so the presenter's manual-picker routes have a target. */
  readonly equipmentGroups: readonly EquipmentPickerGroup[];
  /** Leave the scan for the checklist, optionally carrying the confirmed ids. */
  readonly onPickManually: (preselectedIds: readonly string[]) => void;
  readonly onUpgrade: () => void;
};

export function EquipmentScanSheetContainer({
  onPickManually,
  onUpgrade,
}: EquipmentScanSheetContainerProps) {
  const online = useOnlineStatus();

  const step = useLoadoutFlow((s) => s.step);
  const scanDraft = useLoadoutFlow((s) => s.scanDraft);
  const deselectedIds = useLoadoutFlow((s) => s.scanDeselectedIds);
  const setScanDraft = useLoadoutFlow((s) => s.setScanDraft);
  const toggleScanDetection = useLoadoutFlow((s) => s.toggleScanDetection);
  const selectEquipmentIds = useLoadoutFlow((s) => s.selectEquipmentIds);
  const goToStep = useLoadoutFlow((s) => s.goToStep);

  const visible = step === "scan";
  const scan = useEquipmentScan(setScanDraft);
  const resetScan = scan.reset;

  // Reset on every open. A draft left from a previous photo would otherwise be
  // the first thing the user sees, and every chip in it would look like a
  // detection from the room they are standing in now.
  useEffect(() => {
    if (!visible) return;
    resetScan();
    setScanDraft(null);
  }, [visible, resetScan, setScanDraft]);

  const confirmedIds = useCallback(
    () =>
      scanDraft === null
        ? []
        : scanDraftToEquipmentIds(scanDraft, deselectedIds),
    [scanDraft, deselectedIds],
  );

  const onUseDraft = useCallback(() => {
    const ids = confirmedIds();
    // ⚠ Survives mutation, and is kept deliberately. The presenter already
    // disables the CTA at zero, so this cannot fire from the UI today — but the
    // two checks guard different things: that one is a visual affordance, this
    // one stops an empty `equipmentTypeIds` reaching the store, where it would
    // preview against no kit and return a plan of nothing but unresolved rows.
    // The presenter's disable is what is mutation-tested; this is the backstop.
    if (ids.length === 0) return;
    // `saveAsGym: false` — confirming a draft is not a decision to keep it
    // (AC-2.3). The manual step is where naming and saving happen.
    selectEquipmentIds(ids, SCANNED_GYM_LABEL, false);
  }, [confirmedIds, selectEquipmentIds]);

  /**
   * ⚠ gorhom fires `onClose` for a PROGRAMMATIC close too — including the one
   * our own CTAs cause by flipping `step` away from `"scan"`, which drops
   * `visible` and makes `BottomSheet` call `ref.current.close()`. Unguarded,
   * this callback then ran a beat later and overwrote the step the CTA had
   * just set, so BOTH exits from the sheet landed back on `collect`:
   * "Use these N items" never reached `adapting` (the scan result was
   * discarded and nothing was ever adapted) and "Edit the full equipment list"
   * never reached the pre-seeded checklist. Device-verified 2026-08-02; no
   * test could catch it because Jest mocks gorhom, so `onClose` never fires.
   *
   * Read the step from `getState()` rather than the subscribed `step` above:
   * this closure is invoked from the animation callback, after the store has
   * already moved on. A close that still finds the flow on `"scan"` is the
   * only one that is a genuine user dismissal.
   *
   * `ScanBarcodeSheetContainer`, `QuickAddSheetContainer` and
   * `SnapAISheetContainer` guard the same gorhom hazard with the render-time
   * `if (visible)` form instead. Both are correct — `ref.current.close()` runs
   * in an effect AFTER the render that dropped `visible`, so the closure gorhom
   * captured is the post-CTA one either way — but this sheet's step lives in a
   * store rather than a prop, so reading it directly is the closer statement of
   * the rule.
   */
  const onSheetClose = useCallback(() => {
    if (useLoadoutFlow.getState().step !== "scan") return;
    goToStep("collect");
  }, [goToStep]);

  const goManual = useCallback(() => {
    onPickManually(confirmedIds());
    goToStep("manual");
  }, [confirmedIds, onPickManually, goToStep]);

  return (
    <EquipmentScanSheetPresenter
      visible={visible}
      onClose={onSheetClose}
      stage={scan.stage}
      draft={scanDraft}
      deselectedIds={deselectedIds}
      errorKind={scan.errorKind}
      hasCameraPermission={scan.hasCameraPermission}
      offline={!online}
      onRequestPermission={scan.onRequestPermission}
      onTakePhoto={scan.onTakePhoto}
      onPickFromLibrary={scan.onPickFromLibrary}
      onToggleDetection={toggleScanDetection}
      onUseDraft={onUseDraft}
      onRetry={scan.reset}
      onPickManually={goManual}
      onUpgrade={onUpgrade}
    />
  );
}
