import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useFuelSheets,
  type SnapPhoto,
  type SnapPreview,
} from "@/state/fuel-sheets";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useSearchFoods } from "@/ui/hooks/useSearchFoods";
import { useMealChoice } from "@/ui/hooks/useMealChoice";
import {
  describeRow,
  draftItemsFromEstimate,
  useAiDraftItems,
} from "@/ui/hooks/useAiDraftItems";
import {
  amountChoices,
  amountPreview,
  amountUnits,
  editedAmount,
  openAmountEdit,
  pickAmountMultiple,
  switchAmountUnit,
  type AmountEdit,
} from "@/ui/hooks/aiDraftAmount";
import {
  captureSnapPhoto,
  chooseAndCaptureSnapPhoto,
  SNAP_CAMERA_UNAVAILABLE_KEY,
  SNAP_PHOTO_UNREADABLE_KEY,
  type SnapCaptureResult,
} from "@/ui/hooks/useSnapPhotoCapture";
import type { Food, MealSlot } from "@/domain/models/nutrition";
import { isFoundItem } from "@/ui/presenters/AiDraftConfirmPresenter";
import {
  SnapAISheetPresenter,
  type SnapPhotoView,
  type SnapStage,
} from "@/ui/presenters/SnapAISheetPresenter";
import { useRewriteNumbers } from "@/ui/hooks/useRewriteNumbers";
import { useT } from "@/ui/hooks/useT";
import { showLoggedFood } from "@/ui/navigation/showLogged";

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
 * Brad, 15 Dec: the sheet shows the photo with "Recognizing…" the moment the
 * camera or library returns it (a `preparing` start, or `onPicked` for an
 * in-sheet capture), before the slow downscale and encode. Review rows can
 * be unticked; the amount pill opens the `amount` stage (the typed amount is
 * kept here and previewed live; Done puts it on the row); a food's name
 * opens the `fix` stage. Brad, 27 Dec: that stage asks "What is it?". The
 * typed food goes to the AI with the row's portion and only that row changes;
 * a food picked from the search under it replaces the row instead (it then
 * logs as that food).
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

/** The error stage's messages, held as keys so they follow the language. */
type SnapErrorKey =
  | typeof SNAP_CAMERA_UNAVAILABLE_KEY
  | typeof SNAP_PHOTO_UNREADABLE_KEY
  | "fuel:snap.offline"
  | "fuel:snap.limit"
  | "fuel:snap.readFailed";

/** Why "Estimate again" didn't change the row. */
type DescribeErrorKey = "fuel:snap.describeLimit" | "fuel:snap.describeFailed";

/** Same copy the presenter's offline state shows. */
const OFFLINE = "fuel:snap.offline";

export function SnapAISheetContainer() {
  const t = useT();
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
  const startSave = useCloseAfterSave(visible, close);

  const online = useOnlineStatus();
  const draft = useAiDraftItems();

  const [stage, setStage] = useState<SnapStage>("recognizing");
  // PER-174: the draft logs into one of Your meals.
  const choice = useMealChoice(visible);
  const slot = choice.meal.logSlot;
  const [photo, setPhoto] = useState<SnapPhotoView | null>(null);
  const [errorKey, setErrorMessage] = useState<SnapErrorKey | null>(null);
  // "Add missing" and "fix" search (PER-175; Brad, 15 Dec).
  const [query, setQuery] = useState("");
  // The row being fixed, and the amount being typed (Brad, 15 Dec).
  const [fixIndex, setFixIndex] = useState<number | null>(null);
  const [amountEdit, setAmountEdit] = useState<AmountEdit | null>(null);
  const search = useSearchFoods(query);
  // "Estimate again" for the row being fixed. The ref is the call in flight:
  // leaving the stage clears it, so its answer is dropped.
  const [describing, setDescribing] = useState(false);
  const [describeError, setDescribeError] = useState<DescribeErrorKey | null>(
    null,
  );
  const describeRef = useRef<object | null>(null);
  const endDescribe = useCallback(() => {
    describeRef.current = null;
    setDescribing(false);
    setDescribeError(null);
  }, []);
  // Retained so "Retry" can re-send the same photo without recapturing.
  const lastPhotoRef = useRef<SnapPhoto | null>(null);
  // One in-sheet choice at a time.
  const capturingRef = useRef(false);
  // The current open / estimate call; older responses are dropped.
  const requestIdRef = useRef(0);
  // Bumped on every open and close: an in-sheet capture that outlives its
  // open is dropped rather than sent to the AI.
  const openRef = useRef(0);

  const { setItems } = draft;

  /** The picked photo, shown at once while it is downscaled (Brad, 15 Dec). */
  const showPreparing = useCallback(
    (preview: SnapPreview) => {
      // Whatever was in flight is for an earlier photo now.
      requestIdRef.current += 1;
      setItems([]);
      setErrorMessage(null);
      setPhoto(preview);
      setStage("recognizing");
    },
    [setItems],
  );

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
            ? "fuel:snap.limit"
            : "fuel:snap.readFailed",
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
    // Any open or close makes in-flight estimates and captures stale.
    requestIdRef.current += 1;
    openRef.current += 1;
    endDescribe();
    if (!visible) return;
    setItems([]);
    setQuery("");
    setFixIndex(null);
    setAmountEdit(null);
    setErrorMessage(null);
    setPhoto(null);
    lastPhotoRef.current = null;
    if (snapStart?.kind === "preparing") {
      // The photo is still being downscaled: show it reading straight away.
      setPhoto(snapStart.preview);
      setStage("recognizing");
    } else if (snapStart?.kind === "photo") {
      void runEstimate(snapStart.photo, slotFromStore);
    } else if (snapStart?.kind === "cameraUnavailable") {
      setErrorMessage(SNAP_CAMERA_UNAVAILABLE_KEY);
      setStage("error");
    } else if (snapStart?.kind === "photoUnreadable") {
      setErrorMessage(SNAP_PHOTO_UNREADABLE_KEY);
      setStage("error");
    } else {
      // Camera access refused (a null start is never opened by the app).
      setStage("permission");
    }
  }, [visible, snapStart, slotFromStore, setItems, runEstimate, endDescribe]);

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
          ? SNAP_CAMERA_UNAVAILABLE_KEY
          : SNAP_PHOTO_UNREADABLE_KEY,
      );
      setStage("error");
    },
    [runEstimate, slot],
  );

  const captureInSheet = useCallback(
    async (
      capture: (
        onPicked: (preview: SnapPreview) => void,
      ) => Promise<SnapCaptureResult>,
    ) => {
      if (capturingRef.current) return;
      capturingRef.current = true;
      const open = openRef.current;
      // A picked photo shows only on the open it was picked from.
      const onPicked = (preview: SnapPreview) => {
        if (open === openRef.current) showPreparing(preview);
      };
      try {
        const result = await capture(onPicked);
        // Closed (or reopened) while the photo was downscaled: drop it.
        if (open !== openRef.current) return;
        applyCapture(result);
      } finally {
        capturingRef.current = false;
      }
    },
    [applyCapture, showPreparing],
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

  const {
    addFood,
    replaceWithFood,
    replaceWithEstimate,
    restoreAi,
    rename,
    basisAt,
    onEditGrams,
  } = draft;
  /** Back to the review rows from the fix or the search. */
  const leaveFix = useCallback(() => {
    endDescribe();
    setFixIndex(null);
    setStage("confirm");
  }, [endDescribe]);
  const onPickFood = useCallback(
    (food: Food) => {
      if (stage === "fix" && fixIndex !== null) replaceWithFood(fixIndex, food);
      else addFood(food);
      leaveFix();
    },
    [stage, fixIndex, addFood, replaceWithFood, leaveFix],
  );

  // Fix a wrong food: an empty box, so the right one can just be typed.
  const items = draft.items;
  const onFixFood = useCallback(
    (index: number) => {
      const item = items[index];
      // Only a found food can be fixed (not one added from search).
      if (!item || !isFoundItem(item)) return;
      setFixIndex(index);
      setQuery("");
      setStage("fix");
    },
    [items],
  );

  const fixItem = fixIndex === null ? undefined : items[fixIndex];
  const onKeepAi = useCallback(() => {
    if (fixIndex !== null && fixItem?.aiOriginal) restoreAi(fixIndex);
    leaveFix();
  }, [fixIndex, fixItem, restoreAi, leaveFix]);

  const onQueryChange = useCallback((text: string) => {
    setQuery(text);
    setDescribeError(null);
  }, []);

  /** "Estimate again": the AI works out the typed food for this row only. */
  const onDescribe = useCallback(async () => {
    const typed = query.trim();
    if (fixIndex === null || !fixItem || typed.length < 2) return;
    // Online-only, one call at a time; the sheet says so when offline.
    if (!online || describeRef.current) return;
    const call = {};
    describeRef.current = call;
    setDescribing(true);
    setDescribeError(null);
    const result = await api.estimateFromText({
      description: describeRow(fixItem, typed),
    });
    // The person went back, picked a food or closed the sheet meanwhile.
    if (describeRef.current !== call) return;
    if (result.ok && replaceWithEstimate(fixIndex, typed, result.value)) {
      leaveFix();
      return;
    }
    describeRef.current = null;
    setDescribing(false);
    setDescribeError(
      !result.ok && result.error.status === 429
        ? "fuel:snap.describeLimit"
        : "fuel:snap.describeFailed",
    );
  }, [api, fixIndex, fixItem, leaveFix, online, query, replaceWithEstimate]);

  const onRename = useCallback(
    (name: string) => {
      if (fixIndex !== null) {
        // A row that became a listed food goes back to the AI's estimate under
        // the new name; one estimated again keeps its new calories.
        if (fixItem?.foodId) restoreAi(fixIndex);
        rename(fixIndex, name);
      }
      leaveFix();
    },
    [fixIndex, fixItem, restoreAi, rename, leaveFix],
  );

  // The amount editor.
  const onOpenAmount = useCallback(
    (index: number) => {
      const item = items[index];
      if (!item) return;
      setAmountEdit(openAmountEdit(index, item));
      setStage("amount");
    },
    [items],
  );

  // The typed amount is written again when the language changes. The new
  // object also rebuilds the editor, so its unit labels follow.
  useRewriteNumbers(
    useCallback(
      (again: (text: string) => string) =>
        setAmountEdit((e) => (e ? { ...e, text: again(e.text) } : e)),
      [],
    ),
  );

  const amountBasis =
    amountEdit === null
      ? undefined
      : (basisAt(amountEdit.index) ?? items[amountEdit.index]);

  const closeAmount = useCallback(() => {
    setAmountEdit(null);
    setStage("confirm");
  }, []);

  const onAmountDone = useCallback(() => {
    if (amountEdit && amountBasis) {
      const amount = editedAmount(amountBasis, amountEdit);
      if (amount !== null) onEditGrams(amountEdit.index, amount);
    }
    closeAmount();
  }, [amountEdit, amountBasis, onEditGrams, closeAmount]);

  const amountEditor = useMemo(() => {
    if (!amountEdit || !amountBasis) return null;
    const preview = amountPreview(amountBasis, amountEdit);
    return {
      name: amountBasis.name,
      text: amountEdit.text,
      onChangeText: (text: string) =>
        setAmountEdit((e) => (e ? { ...e, text } : e)),
      units: amountUnits(amountBasis),
      unitKey: amountEdit.unitKey,
      onSelectUnit: (key: string) =>
        setAmountEdit((e) => (e ? switchAmountUnit(amountBasis, e, key) : e)),
      choices: amountChoices(amountBasis, amountEdit),
      onPickChoice: (value: number) =>
        setAmountEdit((e) =>
          e ? pickAmountMultiple(amountBasis, e, value) : e,
        ),
      macros: {
        kcal: preview.kcal,
        proteinG: preview.proteinG,
        carbsG: preview.carbsG,
        fatG: preview.fatG,
      },
      canDone: editedAmount(amountBasis, amountEdit) !== null,
      onDone: onAmountDone,
      onCancel: closeAmount,
    };
  }, [amountEdit, amountBasis, onAmountDone, closeAmount]);

  const { confirm } = draft;
  const { target } = choice;
  const onConfirm = useCallback(async () => {
    const save = startSave();
    const { fromQuickActions, date } = useFuelSheets.getState();
    const count = await confirm(target);
    if (count === 0) return;
    notifyMutated();
    if (!save.isOpen()) return;
    if (fromQuickActions) showLoggedFood(target, date);
    setStage("added");
    save.close(900);
  }, [confirm, target, notifyMutated, startSave]);

  return (
    <SnapAISheetPresenter
      visible={visible}
      onClose={onSheetClose}
      stage={stage}
      offline={!online}
      onRequestPermission={() =>
        void captureInSheet((onPicked) => captureSnapPhoto("camera", onPicked))
      }
      onPickFromLibrary={() =>
        void captureInSheet((onPicked) => captureSnapPhoto("library", onPicked))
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
      errorMessage={errorKey === null ? null : t(errorKey)}
      onRetry={onRetry}
      onChooseAnother={() => void onChooseAnother()}
      onAddMissing={onAddMissing}
      query={query}
      onQueryChange={onQueryChange}
      results={search.results}
      isSearching={search.isSearching}
      onPickFood={onPickFood}
      onCloseSearch={leaveFix}
      onToggle={draft.toggle}
      onOpenAmount={onOpenAmount}
      onFixFood={onFixFood}
      amountEditor={amountEditor}
      fixName={fixItem ? (fixItem.aiOriginal ?? fixItem).name : ""}
      fixReplaced={fixItem?.aiOriginal !== undefined}
      onKeepAi={onKeepAi}
      onRename={onRename}
      onDescribe={() => void onDescribe()}
      describing={describing}
      describeError={describeError === null ? null : t(describeError)}
    />
  );
}
