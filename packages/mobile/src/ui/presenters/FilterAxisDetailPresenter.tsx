import { Text, View } from "@tamagui/core";
import { Pressable } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useFlatHairline } from "@/ui/components/composite/Flat";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { IconCheck } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * Pure presenter for a single filter axis (muscles, equipment, difficulty,
 * created-by). Shared across all four axis screens to keep visual parity
 * and ensure the checklist semantics are identical.
 *
 * Layout (PER-247, canvas T7: flat rows with a square check):
 *   - Optional search input at the top (long lists only; `searchable` prop).
 *   - Scrollable checklist below.
 *   - Checklist items show the item's display name + a check icon when
 *     selected. Tap toggles.
 *
 * Selection model: callers decide multi-vs-single select. Presenter is
 * display-only — it just highlights selected items and invokes onToggle.
 *
 * FlashList (spec-12.5, PER-163): the muscles and equipment axes are long
 * catalogue lists, so the checklist virtualises like the exercise library.
 * Rows are a memoised `FilterAxisRow` given a stable toggle (it passes its
 * own key back and always calls the latest `onToggle`, which the filter
 * screens create inline), so toggling one row or typing in the search
 * re-renders only the rows whose `selected` changed. The "No matches" state is unchanged
 * (rendered outside the list, as before).
 */

export type FilterAxisItem = {
  /** Key passed back to onToggle. Any string-coercible domain value works. */
  key: string;
  /** Main label. */
  label: string;
  /** Optional secondary label (e.g. a description or subtitle). */
  sublabel?: string;
};

export type FilterAxisDetailPresenterProps = {
  /** All candidate items to render in the checklist. */
  items: FilterAxisItem[];
  /** Keys currently selected. Order doesn't matter. */
  selectedKeys: string[];
  /** Fires with a key when the user taps a row. */
  onToggle: (key: string) => void;
  /** Whether to render the search bar at the top. Muscles + equipment only. */
  searchable?: boolean;
  /** Placeholder text for the search bar. */
  searchPlaceholder?: string;
  /** Controlled search value. */
  searchValue?: string;
  /** Change handler for the search input. */
  onSearchChange?: (text: string) => void;
  /** testID prefix used for row keys (e.g. "filter-muscles"). */
  testID?: string;
};

type FilterAxisRowProps = {
  item: FilterAxisItem;
  selected: boolean;
  first: boolean;
  onToggle: (key: string) => void;
  testIDPrefix: string;
};

function FilterAxisRowBase({
  item,
  selected,
  first,
  onToggle,
  testIDPrefix,
}: FilterAxisRowProps) {
  const { color, line, pick } = usePalette();
  const hairline = useFlatHairline();
  return (
    <Pressable
      onPress={() => onToggle(item.key)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={item.label}
      testID={`${testIDPrefix}-row-${item.key}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        minHeight={48}
        borderTopWidth={first ? 0 : 1}
        style={{ borderTopColor: hairline }}
      >
        <View flex={1}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={14}
            lineHeight={18}
            color="$text"
          >
            {item.label}
          </Text>
          {item.sublabel ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {item.sublabel}
            </Text>
          ) : null}
        </View>
        <View
          width={22}
          height={22}
          borderRadius={7}
          borderWidth={1.5}
          alignItems="center"
          justifyContent="center"
          style={{
            backgroundColor: selected ? color.$primary : "transparent",
            borderColor: selected
              ? color.$primaryLine
              : pick(line(0.22), color.$controlLine),
          }}
        >
          {selected ? (
            <IconCheck size={14} color={color.$primaryInk} strokeWidth={3} />
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** spec-12.5 (T-12.5.2): memoised checklist row. */
export const FilterAxisRow = memo(FilterAxisRowBase);

function keyExtractor(item: FilterAxisItem): string {
  return item.key;
}

export function FilterAxisDetailPresenter({
  items,
  selectedKeys,
  onToggle,
  searchable,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  testID,
}: FilterAxisDetailPresenterProps) {
  const t = useT();
  // Local filter — keep case-insensitive + trim so users can paste whole
  // words without precision. We don't score / rank here; legacy UX was a
  // simple contains-filter.
  const visibleItems = useMemo(() => {
    const query = (searchValue ?? "").trim().toLowerCase();
    if (!searchable || query.length === 0) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(query) ||
        item.sublabel?.toLowerCase().includes(query),
    );
  }, [items, searchable, searchValue]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const testIDPrefix = testID ?? "filter-axis";

  // A stable identity for the memoised rows that still calls the newest
  // `onToggle` (the axis screens pass a fresh arrow each render).
  const onToggleRef = useRef(onToggle);
  useEffect(() => {
    onToggleRef.current = onToggle;
  }, [onToggle]);
  const toggle = useCallback((key: string) => onToggleRef.current(key), []);

  const renderItem = useCallback(
    ({ item, index }: { item: FilterAxisItem; index: number }) => (
      <FilterAxisRow
        item={item}
        selected={selectedSet.has(item.key)}
        first={index === 0}
        onToggle={toggle}
        testIDPrefix={testIDPrefix}
      />
    ),
    [selectedSet, toggle, testIDPrefix],
  );

  return (
    <View flex={1} testID={testID}>
      {searchable && onSearchChange ? (
        <View paddingHorizontal={16} paddingTop={14} paddingBottom={6}>
          <SearchBar
            tall
            placeholder={
              searchPlaceholder ?? t("train:exercise.filters.search")
            }
            value={searchValue ?? ""}
            onChangeText={onSearchChange}
            testID={`${testID ?? "filter-axis"}-search`}
          />
        </View>
      ) : null}
      {visibleItems.length === 0 ? (
        <View padding={24} alignItems="center">
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("train:exercise.filters.noMatches")}
          </Text>
        </View>
      ) : (
        <FlashList
          data={visibleItems}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          extraData={selectedSet}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
        />
      )}
    </View>
  );
}
