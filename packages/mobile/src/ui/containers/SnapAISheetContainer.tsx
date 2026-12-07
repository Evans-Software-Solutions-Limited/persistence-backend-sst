import { useCallback, useEffect, useRef, useState } from "react";
import { useFuelSheets, type SnapPhoto } from "@/state/fuel-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useSearchFoods } from "@/ui/hooks/useSearchFoods";
import { useMealChoice } from "@/ui/hooks/useMealChoice";
import {
  draftItemsFromEstimate,
  useAiDraftItems,
} from "@/ui/hooks/useAiDraftItems";
import {
  captureSnapPhoto,
  chooseAndCaptureSnapPhoto,
  SNAP_CAMERA_UNAVAILABLE,
  SNAP_PHOTO_UNREADABLE,
  type SnapCaptureResult,
} from "@/ui/hooks/useSnapPhotoCapture";
import type { Food, MealSlot } from "@/domain/models/nutrition";
import {
  SnapAISheetPresenter,
  type SnapPhotoView,
  type SnapStage,
} from "@/ui/presenters/SnapAISheetPresenter";

/** The photo as the sheet draws it (PER-174). */
function photoView(photo: SnapPhoto): SnapPhotoView {
  return {
    uri: `data:${photo.mediaType};base64,${photo.base64}`,
    width: photo.width,
    height: photo.height,
  };
}

/**
 * <SnapAISheetContainer> — root-mounted M9.5 Tier B AI photo recognition
 * sheet. Runs the `estimateFromPhoto` call and delegates the confirm draft-card
 * state (toggle/edit/log) to the shared `useAiDraftItems` hook — the same one
 * the Quick-add free-text flow uses.
 *
 * PER-165: the camera or library opens BEFORE this sheet, from the entry
 * point's one tap (`useSnapPhotoCapture`: choice, permission, phone camera or
 * library, downscale ≤1080px long edge, JPEG 0.7). The sheet opens with the
 * outcome in `snapStart`: a photo goes straight to analysing; a refused camera
 * shows the denied stage; a camera that couldn't open, or a photo that couldn't
 * be read, shows the error stage. There is no capture stage any more.
 *
 * Every open, close and estimate call bumps a request id; a response whose id
 * is no longer current is dropped, so a late estimate for an earlier photo can
 * never fill the confirm list for a later one (Inspector Brad, #608).
 *
 * PER-175 (canvas N2b): "Add missing" opens food search inside this sheet
 * (the `search` stage, the same `useSearchFoods` Quick add uses). A picked
 * food joins the same draft (`addFood`) and the sheet returns to the review
 * rows, so it logs with the rest on "Log N · X kcal".
 *
 * Online-only: the AI call never enters the sync queue. The callers
 * (useMealQuickActions / QuickAddSheetContainer) gate the camera on online +
 * `aiGate.allowed`; this container defends independently against the offline
 * case for "Choose another photo".
 *
 * Implements: specs/13-nutrition-tracking/design.md § Revised 2026-07-03
 *             › Mobile flow (SnapAISheet)
 *             specs/13-nutrition-tracking/tasks.md T-13.11.1, T-13.11.2
 */

/** Same copy the presenter's offline state shows. */
const OFFLINE = "Snap needs a connection — try Quick Add instead.";

export function SnapAISheetContainer() {
  const { api } = useAdapters();
  const sheet = useFuelSheets((s) => s.sheet);
  const slotFromStore = useFuelSheets((s) => s.slot);
  const snapStart = useFuelSheets((s) => s.snapStart);
  const close = useFuelSheets((s) => s.close);
  const notifyMutated = useFuelSheets((s) => s.notifyMutated);
  const visible = sheet === "snap";

  // Guard convention shared with Scan/Quick-add: only a genuine dismiss of
  // THIS sheet (still visible) clears the store — a controlled handoff to
  // another root sheet is a no-op (see fuel-sheets.ts § FuelSheet).
  const onSheetClose = useCallback(() => {
    if (visible) close();
  }, [visible, close]);

  const online = useOnlineStatus();
  const draft = useAiDraftItems();

  const [stage, setStage] = useState<SnapStage>("recognizing");
  // PER-174: the draft logs into one of Your meals.
  const choice = useMealChoice(visible);
  const slot = choice.meal.logSlot;
  const [photo, setPhoto] = useState<SnapPhotoView | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // "Add missing" search (PER-175).
  const [query, setQuery] = useState("");
  const search = useSearchFoods(query);
  // Retained so "Retry" can re-send the same photo without recapturing.
  const lastPhotoRef = useRef<SnapPhoto | null>(null);
  // One in-sheet choice at a time.
  const capturingRef = useRef(false);
  // The current open / estimate call; older responses are dropped.
  const requestIdRef = useRef(0);

  const { setItems } = draft;

  const runEstimate = useCallback(
    async (photo: SnapPhoto, mealType: MealSlot) => {
      const requestId = ++requestIdRef.current;
      lastPhotoRef.current = photo;
      setPhoto(photoView(photo));
      setStage("recognizing");
      const result = await api.estimateFromPhoto({
        imageBase64: photo.base64,
        mediaType: photo.mediaType,
        mealType,
      });
      // Closed, reopened, or superseded while this call was in flight.
      if (requestId !== requestIdRef.current) return;
      if (!result.ok) {
        // 402 entitlement_denied shouldn't normally arrive here (the caller
        // gates the camera on aiGate.allowed), but handle it defensively with
        // the same generic error copy — the gate is the primary defence, not
        // this fallback. 429 = the daily AI ceiling (cross-cuts § 4.3 Revised
        // 2026-07-05) — name it, since "try again" would be wrong advice for
        // the rest of the day.
        setErrorMessage(
          result.error.status === 429
            ? "Daily AI limit reached — it resets tomorrow. Log with Quick Add instead."
            : "Couldn't read this photo — try Quick Add instead.",
        );
        setStage("error");
        return;
      }
      setItems(draftItemsFromEstimate(result.value));
      setStage("confirm");
    },
    [api, setItems],
  );

  useEffect(() => {
    // Any open or close makes in-flight estimates stale.
    requestIdRef.current += 1;
    if (!visible) return;
    setItems([]);
    setQuery("");
    setErrorMessage(null);
    setPhoto(null);
    lastPhotoRef.current = null;
    if (snapStart?.kind === "photo") {
      void runEstimate(snapStart.photo, slotFromStore);
    } else if (snapStart?.kind === "cameraUnavailable") {
      setErrorMessage(SNAP_CAMERA_UNAVAILABLE);
      setStage("error");
    } else if (snapStart?.kind === "photoUnreadable") {
      setErrorMessage(SNAP_PHOTO_UNREADABLE);
      setStage("error");
    } else {
      // Camera access refused (a null start is never opened by the app).
      setStage("permission");
    }
  }, [visible, snapStart, slotFromStore, setItems, runEstimate]);

  /** Apply a capture made from inside the sheet. Cancel leaves it as it is. */
  const applyCapture = useCallback(
    (result: SnapCaptureResult) => {
      if (result.status === "photo") {
        void runEstimate(result.photo, slot);
        return;
      }
      if (result.status === "cancelled") return;
      // Any other outcome replaces what the sheet shows: drop pending calls.
      requestIdRef.current += 1;
      lastPhotoRef.current = null;
      setPhoto(null);
      if (result.status === "cameraDenied") {
        setStage("permission");
        return;
      }
      setErrorMessage(
        result.status === "cameraUnavailable"
          ? SNAP_CAMERA_UNAVAILABLE
          : SNAP_PHOTO_UNREADABLE,
      );
      setStage("error");
    },
    [runEstimate, slot],
  );

  const captureInSheet = useCallback(
    async (capture: () => Promise<SnapCaptureResult>) => {
      if (capturingRef.current) return;
      capturingRef.current = true;
      try {
        applyCapture(await capture());
      } finally {
        capturingRef.current = false;
      }
    },
    [applyCapture],
  );

  // "Choose another photo": the same one-tap choice, over the open sheet.
  const onChooseAnother = useCallback(async () => {
    if (!online) {
      // AI calls are online-only: don't open the camera or library.
      requestIdRef.current += 1;
      setErrorMessage(OFFLINE);
      setStage("error");
      return;
    }
    await captureInSheet(chooseAndCaptureSnapPhoto);
  }, [online, captureInSheet]);

  const onRetry = useCallback(() => {
    const last = lastPhotoRef.current;
    if (!last) {
      // No photo yet (the camera couldn't open): choose again.
      void onChooseAnother();
      return;
    }
    void runEstimate(last, slot);
  }, [onChooseAnother, runEstimate, slot]);

  const onAddMissing = useCallback(() => {
    setQuery("");
    setStage("search");
  }, []);

  const { addFood } = draft;
  const onPickFood = useCallback(
    (food: Food) => {
      addFood(food);
      setStage("confirm");
    },
    [addFood],
  );

  const onCloseSearch = useCallback(() => setStage("confirm"), []);

  const { confirm } = draft;
  const { target } = choice;
  const onConfirm = useCallback(async () => {
    const count = await confirm(target);
    if (count === 0) return;
    notifyMutated();
    setStage("added");
    setTimeout(() => {
      close();
    }, 900);
  }, [confirm, target, notifyMutated, close]);

  return (
    <SnapAISheetPresenter
      visible={visible}
      onClose={onSheetClose}
      stage={stage}
      offline={!online}
      onRequestPermission={() =>
        void captureInSheet(() => captureSnapPhoto("camera"))
      }
      onPickFromLibrary={() =>
        void captureInSheet(() => captureSnapPhoto("library"))
      }
      items={draft.items}
      onEditGrams={draft.onEditGrams}
      totalKcal={draft.totalKcal}
      meals={choice.meals}
      mealKey={choice.meal.id}
      onMealChange={choice.setMealKey}
      photo={photo}
      onConfirm={() => void onConfirm()}
      confirming={draft.confirming}
      errorMessage={errorMessage}
      onRetry={onRetry}
      onChooseAnother={() => void onChooseAnother()}
      onAddMissing={onAddMissing}
      query={query}
      onQueryChange={setQuery}
      results={search.results}
      isSearching={search.isSearching}
      onPickFood={onPickFood}
      onCloseSearch={onCloseSearch}
    />
  );
}
