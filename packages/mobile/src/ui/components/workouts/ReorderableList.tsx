import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dimensions, View, type StyleProp, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import {
  GestureDetector,
  LegacyScrollView as GestureScrollView,
} from "react-native-gesture-handler";
import {
  DropProvider,
  useSortable,
  useSortableList,
} from "react-native-reanimated-dnd";

/**
 * The list shown while a screen is in REORDER MODE (PER-67, Brad 10 Nov 2026).
 *
 * The active session, the workout editor and the workout creator each have a
 * "Reorder" button. Tapping it swaps the cards for this list: one compact row
 * per exercise (a superset is one row), each with a visible drag handle, under
 * a bar with Done. Outside reorder mode there is no drag at all: the cards
 * are an ordinary scroll view, so no tap, hold or delete can start one.
 *
 * This replaces a single-gesture design (hold the grip on a card: every card
 * collapsed on a 90 ms long press while the library's own 200 ms pan was
 * still pending, through an invisible target laid over each card's corner).
 * Any gesture that ended in between could leave some cards collapsed and
 * others not, which is what PER-67 and Brad's "two sets" report were.
 *
 * Because every row here is the same known height and there is nothing above
 * the rows in this scroller, none of that design's workarounds are needed:
 * no measuring, no compensation for a header, no collapse timing.
 *
 * The one library quirk that still matters: `useSortable` freezes
 * `containerHeight` on its first render and derives the auto-scroll edge from
 * it, so it is taken from the window at mount and clamped to the rows'
 * height. NEVER 0 — the library would read every drag as "scroll down" and
 * commit it at the last index.
 *
 * `react-native-reanimated-dnd` is only used here.
 */
const AnimatedScrollView = Animated.createAnimatedComponent(GestureScrollView);

export type ReorderableItem = { id: string };

export type ReorderableRowProps = {
  index: number;
  /**
   * Wrap the row's grip in this. It attaches the drag (a 200 ms hold on the
   * handle, then move) to that grip and nothing else in the row.
   */
  wrapHandle: (handle: ReactNode) => ReactNode;
  /** True while this row is dragged, until it has slid into its place. */
  lifted: boolean;
  /**
   * True while a row above this one slides home. The library draws the rows
   * after it on top by then, so ones with no fill need one until it's clear,
   * or their words print over its own. Usually only the next row is over it,
   * but after a quick drag up the one after that can still be moving too. No
   * more than those two: the fill hides the glow behind the screen.
   *
   * Also while rows trade places without a drag (VoiceOver's Move up and Move
   * down), for each of them that is drawn over another.
   */
  covering: boolean;
};

export type ReorderableListProps<TItem extends ReorderableItem> = {
  data: TItem[];
  /** Height of every row, including its spacing. */
  rowHeight: number;
  renderRow: (item: TItem, props: ReorderableRowProps) => ReactNode;
  /**
   * Fired once on drop with the item that moved, its new index and the whole
   * committed order. Not per displaced row: the library's `onMove` is not a
   * commit hook.
   */
  onReorder: (movedId: string, toIndex: number, orderedIds: string[]) => void;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

/** How long the library slides a dropped row into its place. */
export const SETTLE_MS = 300;

/** Rows that move without a drag spring there, which takes longer. */
export const SPRING_MS = 550;

const itemId = (item: ReorderableItem) => item.id;

/** Each row's place, as the library keeps them. */
const placesOf = (order: readonly string[]): Record<string, number> =>
  Object.fromEntries(order.map((id, index) => [id, index]));

/** The order with one row moved, and nothing else. */
const movedTo = (order: readonly string[], id: string, index: number) => {
  const rest = order.filter((other) => other !== id);
  return [...rest.slice(0, index), id, ...rest.slice(index)];
};

/**
 * `positions` inside `useSortableList` is seeded once, so the hook remounts
 * when the id SET changes. A plain reorder re-seeds in place instead (see
 * below), which keeps the scroll offset after a drop.
 */
export function ReorderableList<TItem extends ReorderableItem>(
  props: ReorderableListProps<TItem>,
) {
  const identityKey = props.data
    .map((item) => item.id)
    .sort()
    .join("|");
  return <ReorderableListInner key={identityKey} {...props} />;
}

function ReorderableListInner<TItem extends ReorderableItem>({
  data,
  rowHeight,
  renderRow,
  onReorder,
  style,
  contentContainerStyle,
  testID,
}: ReorderableListProps<TItem>) {
  const windowHeight = useRef(Dimensions.get("window").height).current;
  /** The one row being dragged. The ref is for callbacks between renders. */
  const draggingRef = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  const {
    positions,
    scrollViewRef,
    dropProviderRef,
    handleScroll,
    handleScrollEnd,
    contentHeight,
    getItemProps,
  } = useSortableList<TItem>({
    data,
    itemHeight: rowHeight,
    estimatedItemHeight: rowHeight,
    itemKeyExtractor: itemId,
  });

  /**
   * Re-seed the position map from the rendered order when it changes outside
   * a drag (a VoiceOver Move up / Move down), or the next drop would commit
   * against the stale map.
   */
  const orderKey = data.map((item) => item.id).join("|");
  const [slidingIds, setSlidingIds] = useState<readonly string[]>([]);
  const sliding = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(sliding.current), []);
  /** The order the rows are in, or on their way to after a drop. */
  const orderRef = useRef(data.map(itemId));
  useEffect(() => {
    const before = orderRef.current;
    const now = dataRef.current.map(itemId);
    orderRef.current = now;
    if (draggingRef.current !== null) return;
    // Later rows are drawn on top, so the first one to move needs no fill.
    const over = now.filter((id, index) => id !== before[index]).slice(1);
    if (over.length > 0) {
      clearTimeout(sliding.current);
      setSlidingIds(over);
      sliding.current = setTimeout(() => setSlidingIds([]), SPRING_MS);
    }
    positions.value = placesOf(now);
  }, [orderKey, positions]);

  const [landingId, setLandingId] = useState<string | null>(null);
  const landed = useCallback(
    (id: string) =>
      setLandingId((current) => (current === id ? null : current)),
    [],
  );

  const landingIndex = data.findIndex((item) => item.id === landingId);

  const containerHeight = Math.min(
    windowHeight,
    Math.max(data.length * rowHeight, 1),
  );

  const handleDragStart = useCallback(
    (id: string) => {
      // Two fingers held two grips and this one came second.
      if (draggingRef.current !== null && draggingRef.current !== id)
        return false;
      draggingRef.current = id;
      setDraggingId(id);
      // Picked up again on its way home.
      landed(id);
      return true;
    },
    [landed],
  );

  /**
   * Two grips held at the same moment both start in the library, and the second
   * row can move before its drag is turned off. Only the first row's move
   * counts, so any other goes back.
   */
  const putBack = useCallback(
    (order: readonly string[], places: Record<string, number>) => {
      if (order.some((id, index) => places[id] !== index))
        positions.value = placesOf(order);
    },
    [positions],
  );

  const handleDrop = useCallback(
    (id: string, position: number, allPositions?: Record<string, number>) => {
      // Gesture Handler finalizes FAILED and CANCELLED pans too, and the
      // library forwards them here: only the pan that started commits. A
      // second finger on another grip ends here too, mid-drag.
      const dragging = draggingRef.current;
      if (dragging !== id) {
        if (allPositions)
          putBack(
            dragging === null
              ? orderRef.current
              : movedTo(orderRef.current, dragging, allPositions[dragging]),
            allPositions,
          );
        return;
      }
      draggingRef.current = null;
      setDraggingId(null);
      setLandingId(id);
      if (!allPositions) return;
      const ordered = movedTo(orderRef.current, id, position);
      putBack(ordered, allPositions);
      if (orderRef.current.indexOf(id) === position) return;
      orderRef.current = ordered;
      onReorder(id, position, ordered);
    },
    [onReorder, putBack],
  );

  return (
    <DropProvider ref={dropProviderRef}>
      <AnimatedScrollView
        ref={scrollViewRef}
        testID={testID}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onScrollEndDrag={handleScrollEnd}
        onMomentumScrollEnd={handleScrollEnd}
        showsVerticalScrollIndicator={false}
        style={[{ flex: 1 }, style]}
        contentContainerStyle={contentContainerStyle}
        simultaneousHandlers={dropProviderRef}
      >
        <View style={{ height: contentHeight }}>
          {data.map((item, index) => (
            <ReorderableRow
              key={item.id}
              item={item}
              index={index}
              itemProps={getItemProps(item, index)}
              rowHeight={rowHeight}
              containerHeight={containerHeight}
              onDragStart={handleDragStart}
              onDrop={handleDrop}
              onLanded={landed}
              canDrag={draggingId === null || draggingId === item.id}
              covering={
                slidingIds.includes(item.id) ||
                (landingIndex >= 0 &&
                  index > landingIndex &&
                  index <= landingIndex + 2)
              }
              renderRow={renderRow}
            />
          ))}
        </View>
      </AnimatedScrollView>
    </DropProvider>
  );
}

type ItemProps = ReturnType<
  ReturnType<typeof useSortableList<ReorderableItem>>["getItemProps"]
>;

function ReorderableRow<TItem extends ReorderableItem>({
  item,
  index,
  itemProps,
  rowHeight,
  containerHeight,
  onDragStart,
  onDrop,
  onLanded,
  canDrag,
  covering,
  renderRow,
}: {
  item: TItem;
  index: number;
  itemProps: ItemProps;
  rowHeight: number;
  containerHeight: number;
  /** Answers false when another row is already being dragged. */
  onDragStart: (id: string) => boolean;
  onDrop: (
    id: string,
    position: number,
    allPositions?: Record<string, number>,
  ) => void;
  onLanded: (id: string) => void;
  /** False while another row is dragged: the rows share one set of places. */
  canDrag: boolean;
  covering: boolean;
  renderRow: (item: TItem, props: ReorderableRowProps) => ReactNode;
}) {
  const [lifted, setLifted] = useState(false);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(settling.current), []);
  const handleDragStart = useCallback(() => {
    if (!onDragStart(item.id)) return;
    clearTimeout(settling.current);
    setLifted(true);
  }, [onDragStart, item.id]);
  // Called as the finger lifts, for a cancelled drag too. The row still has to
  // slide home, so it keeps its box until it is there.
  const handleDrop = useCallback<typeof onDrop>(
    (...args) => {
      clearTimeout(settling.current);
      settling.current = setTimeout(() => {
        setLifted(false);
        onLanded(item.id);
      }, SETTLE_MS);
      onDrop(...args);
    },
    [onDrop, onLanded, item.id],
  );

  const { animatedStyle, handlePanGestureHandler, registerHandle } =
    useSortable<TItem>({
      ...itemProps,
      itemHeight: rowHeight,
      estimatedItemHeight: rowHeight,
      containerHeight,
      onDragStart: handleDragStart,
      onDrop: handleDrop,
    });

  // Only the handle drags; the rest of the row scrolls the list.
  useEffect(() => {
    registerHandle(true);
  }, [registerHandle]);

  const wrapHandle = (handle: ReactNode) => (
    <GestureDetector gesture={handlePanGestureHandler.enabled(canDrag)}>
      <View collapsable={false} testID={`sortable-handle-${item.id}`}>
        {handle}
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View
      style={[animatedStyle, { height: rowHeight }]}
      testID={`sortable-item-${item.id}`}
    >
      {renderRow(item, { index, wrapHandle, lifted, covering })}
    </Animated.View>
  );
}
