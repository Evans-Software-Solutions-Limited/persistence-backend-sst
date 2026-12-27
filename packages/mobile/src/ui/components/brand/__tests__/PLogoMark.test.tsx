import { Path } from "react-native-svg";

import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { darkColours, lightColours } from "../../../theme/colours";
import { PLogoMark } from "../PLogoMark";

const fill = (view: ReturnType<typeof renderWithTheme>) =>
  view.UNSAFE_getAllByType(Path).find((n) => n.props.fill)?.props.fill;

describe("PLogoMark", () => {
  it("is cyan in dark and readable cyan in light", () => {
    expect(fill(renderWithTheme(<PLogoMark />))).toBe(darkColours.$primary);
    const light = renderInLight(<PLogoMark />);
    expect(fill(light)).toBe(lightColours.$primaryText);
    expect(darkColoursIn(light)).toEqual([]);
  });

  it("keeps a colour the caller gives", () => {
    expect(fill(renderInLight(<PLogoMark color="#123456" />))).toBe("#123456");
  });
});
