import {
  forwardRef,
  useImperativeHandle,
  useRef,
  type ComponentType,
  type ReactNode,
} from "react";
import { Pressable, View } from "react-native";

/** How long the stand-in sheet takes to slide away. */
export const SHEET_SLIDE_MS = 250;

/**
 * `@gorhom/bottom-sheet` that really closes, for tests of what `onClose` does.
 * The shared mock in setup.ts has no ref, so nothing ever closes there. This
 * follows gorhom 5.2 (`BottomSheet.tsx`, `animateToPosition`): a close from
 * code, a swipe and a backdrop tap all slide the same way, holding the
 * callbacks from when the slide began, and call `onChange(-1)` then `onClose`
 * when it ends. Reopening stops the slide, and neither is called.
 */
export function closingSheetMock() {
  type Props = {
    index: number;
    onChange?(index: number): void;
    onClose?(): void;
    enablePanDownToClose?: boolean;
    backdropComponent?(p: object): { props: { pressBehavior?: string } };
    children?: ReactNode;
  };
  const Sheet = forwardRef(function ClosingSheet(p: Props, ref) {
    const slide = useRef<ReturnType<typeof setTimeout> | null>(null);
    const at = useRef(p.index);
    const close = () => {
      if (at.current === -1 || slide.current) return;
      const { onChange, onClose } = p;
      slide.current = setTimeout(() => {
        slide.current = null;
        at.current = -1;
        onChange?.(-1);
        onClose?.();
      }, SHEET_SLIDE_MS);
    };
    useImperativeHandle(ref, () => ({
      close,
      expand: () => {
        if (slide.current) clearTimeout(slide.current);
        slide.current = null;
        at.current = 0;
      },
    }));
    const backdrop = p.backdropComponent?.({});
    return (
      <View testID="gorhom-bottom-sheet">
        <Pressable
          testID="sheet-backdrop"
          onPress={() => {
            if (backdrop?.props.pressBehavior === "close") close();
          }}
        />
        <Pressable
          testID="sheet-swipe-down"
          onPress={() => {
            if (p.enablePanDownToClose) close();
          }}
        />
        {p.children}
      </View>
    );
  });
  const Part: ComponentType<{ testID?: string; children?: ReactNode }> = (
    p,
  ) => <View testID={p.testID}>{p.children}</View>;
  return {
    __esModule: true,
    default: Sheet,
    BottomSheetView: Part,
    BottomSheetScrollView: Part,
    BottomSheetBackdrop: Part,
    BottomSheetTextInput: Part,
    useBottomSheetInternal: () => null,
  };
}
