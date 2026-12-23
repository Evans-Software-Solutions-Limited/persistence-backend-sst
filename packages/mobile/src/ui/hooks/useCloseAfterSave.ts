import { useCallback, useEffect, useRef } from "react";

/** One save, tied to the open of the sheet it started in. */
export type SheetSave = {
  /** False once that open has been closed, even if the sheet is open again. */
  isOpen: () => boolean;
  /** Close the sheet, now or after `delayMs`, if that open is still showing. */
  close: (delayMs?: number) => void;
};

/**
 * For a sheet that saves, then closes itself. The sheets share one store, so
 * its `close` shuts whichever sheet is open. A save can outlast the sheet (a
 * slow connection, or the "added" message), and by then the person may have
 * closed it and opened another. Call the returned function when the save
 * starts, and close through what it gives back.
 *
 * If the sheet unmounts mid-save (sign-out), it closes straight away: the
 * store outlives it, so it would otherwise be open for the next sign-in.
 */
export function useCloseAfterSave(
  visible: boolean,
  close: () => void,
): () => SheetSave {
  const closeRef = useRef(close);
  closeRef.current = close;
  // Goes up each time the sheet opens or closes.
  const openId = useRef(0);
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Before the effect below, whose clean-up forgets the save.
  useEffect(
    () => () => {
      if (saving.current) closeRef.current();
    },
    [],
  );
  useEffect(
    () => () => {
      openId.current += 1;
      saving.current = false;
      clearTimeout(timer.current);
    },
    [visible],
  );

  return useCallback(() => {
    const id = openId.current;
    const isOpen = () => id === openId.current;
    saving.current = true;
    return {
      isOpen,
      close: (delayMs = 0) => {
        if (!isOpen()) return;
        if (delayMs === 0) {
          closeRef.current();
          return;
        }
        clearTimeout(timer.current);
        timer.current = setTimeout(() => closeRef.current(), delayMs);
      },
    };
  }, []);
}
