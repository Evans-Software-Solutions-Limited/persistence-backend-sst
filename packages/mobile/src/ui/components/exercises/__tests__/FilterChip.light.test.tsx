import { View } from "react-native";

import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";
import { IconDumbbell } from "../../icons";
import { FilterChip } from "../FilterChip/FilterChip";

describe("FilterChip in light", () => {
  it("has no dark colours, on or off", () => {
    const view = renderInLight(
      <View>
        <FilterChip active onPress={jest.fn()} icon={<IconDumbbell />}>
          On
        </FilterChip>
        <FilterChip onPress={jest.fn()} icon={<IconDumbbell />}>
          Off
        </FilterChip>
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });
});
