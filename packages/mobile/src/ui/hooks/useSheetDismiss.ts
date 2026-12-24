import { useCallback, useRef } from "react";

/**
 * `onClose` for a <BottomSheet> that must only hear the person close it: a
 * swipe down, a tap outside or Android back. gorhom also calls `onClose` once
 * a sheet hidden from code has slid away, with whichever callback it held when
 * the slide began. Every showing gets its own token, so a callback from an
 * earlier showing, or from after the hide, does nothing.
 */
export function useSheetDismiss(
  visible: boolean,
  onDismiss: () => void,
): () => void {
  const showing = useRef<object | null>(null);
  if (!visible) showing.current = null;
  else showing.current ??= {};
  const token = showing.current;
  return useCallback(() => {
    if (token && token === showing.current) onDismiss();
  }, [token, onDismiss]);
}
