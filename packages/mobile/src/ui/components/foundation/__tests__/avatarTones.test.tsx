import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AVATAR_TONE_COUNT } from "@/domain/services/chat.service";
import { PaletteMode } from "@/ui/theme/ColourMode";
import { lightColours } from "@/ui/theme/colours";
import { useAvatarTones } from "../avatarTones";

describe("useAvatarTones", () => {
  it("is the chat tints, in the same order, in dark", () => {
    const { result } = renderHook(() => useAvatarTones());
    expect(result.current).toEqual([
      { bg: "rgba(96,165,250,0.16)", fg: "#93C5FD" },
      { bg: "rgba(167,139,250,0.16)", fg: "#C4B5FD" },
      { bg: "rgba(52,211,153,0.14)", fg: "#6EE7B7" },
      { bg: "rgba(251,146,60,0.14)", fg: "#FDBA74" },
      { bg: "#232735", fg: "#C2C2CE" },
    ]);
    expect(result.current).toHaveLength(AVATAR_TONE_COUNT);
  });

  it("puts readable words on each tint in light", () => {
    const { result } = renderHook(() => useAvatarTones(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <PaletteMode mode="light">{children}</PaletteMode>
      ),
    });
    expect(result.current.map((tone) => tone.fg)).toEqual([
      lightColours.$infoText,
      lightColours.$accentTrainerBright,
      lightColours.$successText,
      lightColours.$emberText,
      lightColours.$text2,
    ]);
  });
});
