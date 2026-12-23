import { useCallback, useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import { useDashboard } from "@/ui/hooks/useDashboard";
import { useGetWaterToday } from "@/ui/hooks/useGetWaterToday";
import { useAddWater } from "@/ui/hooks/useAddWater";
import { useToday } from "@/ui/hooks/useToday";
import { preferredVolumeUnit } from "@/shared/utils";
import { WaterLogSheetPresenter } from "@/ui/presenters/WaterLogSheetPresenter";
import { useHomeSheets } from "@/state/home-sheets";

/** How long an empty sheet waits for the first read before taking taps. */
const FIRST_READ_WAIT_MS = 4000;

/**
 * <WaterLogSheetContainer> — wires the Home quick-log Water sheet to the M9
 * water log. Shows today's cached water, fires a selection haptic per tap, and
 * queues the cups added.
 *
 * Implements: specs/06-progress-goals/design.md § Home quick-log
 */
export function WaterLogSheetContainer() {
  // Root-mounted (sibling of the tab Stack), so open-state comes from the
  // shared store rather than props — same as the Fuel sheets and the drawer.
  const visible = useHomeSheets((s) => s.sheet === "water");
  const onClose = useHomeSheets((s) => s.close);
  const date = useToday();
  // Root-mounted (feedback_sheets_mount_at_root), so gate both reads on
  // `visible` — otherwise they fire on every cold launch regardless of
  // whether this sheet was ever opened (launch fan-out reduction).
  const water = useGetWaterToday(date, visible);
  const addWater = useAddWater();
  // Device-QA #5/#7 — reuses the already-cached dashboard payload (Home's own
  // data source) for the display-unit preference rather than adding a new
  // field.
  const dashboard = useDashboard(visible);
  const volumeUnit = preferredVolumeUnit(
    dashboard.payload?.profile.preferredUnits,
  );

  const cups = water.data?.cups ?? 0;
  const goal = water.data?.goal ?? 8;

  // Opening re-reads the phone's copy of the day: this sheet stays mounted, so
  // what it last read misses anything logged since.
  const reloadWater = water.reload;
  const latestReload = useRef(reloadWater);
  latestReload.current = reloadWater;
  useEffect(() => {
    if (visible) reloadWater();
  }, [visible, reloadWater]);

  // With no copy of today, wait for the first read before taking a tap. That
  // ends if it fails or is slow, so water can still be logged offline: the
  // cups are added to the server's total when they're sent.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    setWaited(false);
    if (!visible) return;
    const timer = setTimeout(() => setWaited(true), FIRST_READ_WAIT_MS);
    return () => clearTimeout(timer);
  }, [visible, date]);
  const loading = water.data === null && water.error === null && !waited;

  const onSetCups = useCallback(
    (next: number) => {
      void Haptics.selectionAsync();
      const sent = addWater.mutate({ date, cups: Math.max(0, next) - cups });
      reloadWater();
      // The answer may hold water logged on another phone. By then the date
      // may have moved on, so use the current read.
      void sent.then(() => latestReload.current());
    },
    [addWater, date, cups, reloadWater],
  );

  return (
    <WaterLogSheetPresenter
      visible={visible}
      onClose={onClose}
      loading={loading}
      cups={cups}
      goal={goal}
      onSetCups={onSetCups}
      volumeUnit={volumeUnit}
    />
  );
}
