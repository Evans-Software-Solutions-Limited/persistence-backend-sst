import { View } from "@tamagui/core";
import { FlatRow } from "@/ui/components/composite/Flat";

/**
 * Modal home screen — a section list of filter axes. Each row navigates
 * to the detail screen for that axis, with a subtitle showing the
 * current selection count (or the selected value for single-select axes).
 * PER-247 (canvas T6): flat rows between hairlines.
 */

export type FilterSectionRow = {
  key: string;
  label: string;
  subtitle: string;
  onPress: () => void;
};

export type FilterSectionListPresenterProps = {
  rows: FilterSectionRow[];
};

export function FilterSectionListPresenter({
  rows,
}: FilterSectionListPresenterProps) {
  return (
    <View
      flex={1}
      paddingHorizontal={16}
      paddingTop={14}
      testID="filter-section-list"
    >
      {rows.map((row, i) => (
        <FlatRow
          key={row.key}
          first={i === 0}
          title={row.label}
          detail={row.subtitle}
          onPress={row.onPress}
          testID={`filter-section-${row.key}`}
        />
      ))}
    </View>
  );
}
