import { act } from "@testing-library/react-native";
import { useFuelSheets, type SnapStart } from "@/state/fuel-sheets";
import { localDayISO } from "@/shared/utils";
import type { NutritionEntry } from "@/domain/models/nutrition";

const PHOTO_START: SnapStart = {
  kind: "photo",
  photo: { base64: "B64", mediaType: "image/jpeg" },
};

function reset() {
  act(() =>
    useFuelSheets.setState({
      sheet: null,
      slot: "breakfast",
      date: localDayISO(),
      rev: 0,
    }),
  );
}

describe("useFuelSheets", () => {
  beforeEach(reset);

  it("opens the scan sheet with a slot", () => {
    act(() => useFuelSheets.getState().openScan("lunch"));
    expect(useFuelSheets.getState().sheet).toBe("scan");
    expect(useFuelSheets.getState().slot).toBe("lunch");
  });

  it("opens the quick-add sheet, defaulting the slot to breakfast", () => {
    act(() => useFuelSheets.getState().openQuickAdd());
    expect(useFuelSheets.getState().sheet).toBe("quickAdd");
    expect(useFuelSheets.getState().slot).toBe("breakfast");
  });

  it("opens the food view for a logged entry, and close forgets it (PER-173)", () => {
    act(() => useFuelSheets.getState().openFood("e-1", "Bagel"));
    expect(useFuelSheets.getState().sheet).toBe("food");
    expect(useFuelSheets.getState().foodEntryId).toBe("e-1");
    expect(useFuelSheets.getState().foodTitle).toBe("Bagel");
    act(() => useFuelSheets.getState().close());
    expect(useFuelSheets.getState().sheet).toBeNull();
    expect(useFuelSheets.getState().foodEntryId).toBeNull();
  });

  it("keeps a copy of the tapped entry for the food view, and close forgets it (PER-173)", () => {
    const tapped = { id: "local-1", servings: 1 } as NutritionEntry;
    act(() => useFuelSheets.getState().openFood("local-1", "Bagel", tapped));
    const kept = useFuelSheets.getState().foodTapped;
    expect(kept).toEqual(tapped);
    expect(kept).not.toBe(tapped);
    act(() => useFuelSheets.getState().close());
    expect(useFuelSheets.getState().foodTapped).toBeNull();
  });

  it("closes the open sheet", () => {
    act(() => useFuelSheets.getState().openQuickAdd("dinner"));
    act(() => useFuelSheets.getState().close());
    expect(useFuelSheets.getState().sheet).toBeNull();
  });

  it("opens the snap sheet with a slot and what it starts with (PER-165)", () => {
    act(() => useFuelSheets.getState().openSnap(PHOTO_START, "dinner"));
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().slot).toBe("dinner");
    expect(useFuelSheets.getState().snapStart).toEqual(PHOTO_START);
  });

  it("opens the snap sheet, defaulting the slot to breakfast", () => {
    act(() => useFuelSheets.getState().openSnap({ kind: "cameraDenied" }));
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().slot).toBe("breakfast");
  });

  it("close drops the snap photo so a later open never reuses it", () => {
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    act(() => useFuelSheets.getState().close());
    expect(useFuelSheets.getState().snapStart).toBeNull();
  });

  it("a quickAdd→snap handoff does not clobber the store (guard convention)", () => {
    // Mirrors the quickAdd→scan handoff: opening snap while quickAdd is open
    // flips `sheet` to "snap" — the quickAdd container's guarded onClose
    // (only clears when ITS `visible` is true) must see `sheet !== "quickAdd"`
    // and no-op, matching the ScanBarcodeSheetContainer/QuickAddSheetContainer
    // convention documented at the top of this file.
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => useFuelSheets.getState().openSnap(PHOTO_START));
    expect(useFuelSheets.getState().sheet).toBe("snap");
    expect(useFuelSheets.getState().slot).toBe("breakfast");
  });

  it("bumps the mutation revision", () => {
    act(() => useFuelSheets.getState().notifyMutated());
    act(() => useFuelSheets.getState().notifyMutated());
    expect(useFuelSheets.getState().rev).toBe(2);
  });

  it("defaults the active day to today", () => {
    expect(useFuelSheets.getState().date).toBe(localDayISO());
  });

  it("setDate updates the active day (QA-20)", () => {
    act(() => useFuelSheets.getState().setDate("2026-07-01"));
    expect(useFuelSheets.getState().date).toBe("2026-07-01");
  });

  it("a quickAdd→scan handoff does not touch the active day", () => {
    act(() => useFuelSheets.getState().setDate("2026-06-15"));
    act(() => useFuelSheets.getState().openQuickAdd("lunch"));
    act(() => useFuelSheets.getState().openScan());
    expect(useFuelSheets.getState().sheet).toBe("scan");
    expect(useFuelSheets.getState().date).toBe("2026-06-15");
  });
});
