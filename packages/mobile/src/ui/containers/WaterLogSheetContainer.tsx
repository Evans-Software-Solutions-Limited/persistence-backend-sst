import { useCallback, useEffect, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import { useDashboard } from "@/ui/hooks/useDashboard";
import { useGetWaterToday } from "@/ui/hooks/useGetWaterToday";
import { useSetWater } from "@/ui/hooks/useSetWater";
import { useToday } from "@/ui/hooks/useToday";
import { preferredVolumeUnit } from "@/shared/utils";
import { WaterLogSheetPresenter } from "@/ui/presenters/WaterLogSheetPresenter";
import { useHomeSheets } from "@/state/home-sheets";

/**
 * <WaterLogSheetContainer> — wires the Home quick-log Water sheet to the M9
 * water log (absolute cups, last-write-wins). Seeds from today's cached water,
 * fires a selection haptic per tap, and queues the optimistic mutation.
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
  const setWater = useSetWater();
  // Device-QA #5/#7 — reuses the already-cached dashboard payload (Home's own
  // data source) for the display-unit preference rather than adding a new
  // field.
  const dashboard = useDashboard(visible);
  const volumeUnit = preferredVolumeUnit(
    dashboard.payload?.profile.preferredUnits,
  );

  const serverCups = water.data?.cups ?? 0;
  const goal = water.data?.goal ?? 8;
  const [cups, setCups] = useState(serverCups);

  // Seed local cups from the cached value: on open, and as the cache hydrates
  // (userId/auth resolves async, so serverCups can arrive after first paint) —
  // but stop the moment the user edits, so a background useGetFuelToday refresh
  // landing mid-edit can't discard their in-progress taps.
  //
  // Opening re-reads the phone's copy of the day first: this sheet stays
  // mounted, so what it last read misses anything logged since (here or in
  // Fuel), and the next tap would write a total built on the old number. A new
  // day counts as opening afresh, so yesterday's cups never carry over.
  const reloadWater = water.reload;
  const openDate = useRef<string | null>(null);
  const dirty = useRef(false);
  useEffect(() => {
    if (!visible) {
      openDate.current = null;
      return;
    }
    if (openDate.current !== date) {
      openDate.current = date;
      dirty.current = false;
      reloadWater();
    }
    if (!dirty.current) setCups(serverCups);
  }, [visible, date, serverCups, reloadWater]);

  const onSetCups = useCallback(
    (next: number) => {
      const clamped = Math.max(0, next);
      dirty.current = true;
      setCups(clamped);
      void Haptics.selectionAsync();
      void setWater.mutate({ date, cups: clamped });
    },
    [setWater, date],
  );

  return (
    <WaterLogSheetPresenter
      visible={visible}
      onClose={onClose}
      cups={cups}
      goal={goal}
      onSetCups={onSetCups}
      volumeUnit={volumeUnit}
    />
  );
}
