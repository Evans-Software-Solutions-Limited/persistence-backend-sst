import { View } from "react-native";
import { KeyboardToolbar as LibraryKeyboardToolbar } from "react-native-keyboard-controller";

import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";
import { withPlatform } from "../../../../../__tests__/platform-utils";
import { IconBell } from "../../icons";
import { darkColours, lightColours } from "../../../theme/colours";
import { Avatar } from "../Avatar";
import { Bar } from "../Bar";
import { Field } from "../Field";
import { IconBtn, iconBtnForeground } from "../IconBtn";
import { KeyboardToolbar } from "../KeyboardToolbar";
import { LinearSlider } from "../LinearSlider";
import { Pill } from "../Pill";
import { RepRange } from "../RepRange";
import { MultiRing, Ring } from "../Ring";
import { Stat } from "../Stat";

const noop = () => undefined;
const TONES = [
  "primary",
  "gold",
  "trainer",
  "ember",
  "success",
  "error",
  "neutral",
] as const;

describe("shared foundation parts in light", () => {
  it("draws every pill and icon button with no dark colours", () => {
    const view = renderInLight(
      <View>
        {TONES.map((tone) => (
          <View key={tone}>
            <Pill tone={tone}>{tone}</Pill>
            <Pill tone={tone} filled>
              {tone}
            </Pill>
            <IconBtn tone={tone} icon={<IconBell />} />
          </View>
        ))}
        <IconBtn tone="ghost" icon={<IconBell />} onPress={noop} />
        <IconBtn active badgeCount={120} icon={<IconBell />} testID="bell" />
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("draws avatars, fields, stats and charts with no dark colours", () => {
    const view = renderInLight(
      <View>
        {(["primary", "gold", "trainer"] as const).map((tone) => (
          <Avatar key={tone} tone={tone} initials="BE" />
        ))}
        {(["success", "warning", "error"] as const).map((dot) => (
          <Avatar key={dot} initials="AB" dot={dot} testID={dot} />
        ))}
        <Avatar initials="CO" badge="COACH" />
        <Avatar initials="PT" badge="PT" badgeTone="neutral" onPress={noop} />
        <Field label="Name" required optional>
          <RepRange min={1} max={2} onMin={noop} onMax={noop} />
        </Field>
        {(["text", "primary", "gold", "trainer", "ember"] as const).map(
          (tone, i) => (
            <Stat key={tone} tone={tone} value={1} trend={i % 2 ? -1 : 1} />
          ),
        )}
        <Bar pct={0.5} glow />
        <Ring pct={0.5} glow />
        <MultiRing
          rings={[{ pct: 0.5, color: lightColours.$primaryLine }]}
          glow={false}
        />
        <LinearSlider
          min={0}
          max={1}
          value={1}
          onValueChange={noop}
          thumbBorderColor={lightColours.$primaryLine}
        />
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("gives the old icon colour helper dark's values", () => {
    expect(iconBtnForeground("neutral")).toBe(darkColours.$text2);
    expect(iconBtnForeground("gold")).toBe(darkColours.$gold);
    expect(iconBtnForeground("gold", true)).toBe(darkColours.$primary);
  });

  it("gives the keyboard toolbar light colours in both schemes", () => {
    withPlatform({ OS: "ios", Version: "18.5" }, () => {
      const view = renderInLight(<KeyboardToolbar />);
      const { theme } = view.UNSAFE_getByType(LibraryKeyboardToolbar).props;
      expect(theme.dark).toEqual(theme.light);
      expect(theme.light).toEqual({
        primary: lightColours.$primaryText,
        disabled: lightColours.$text4,
        background: lightColours.$surface2,
        ripple: lightColours.$primaryDim,
      });
    });
  });
});
