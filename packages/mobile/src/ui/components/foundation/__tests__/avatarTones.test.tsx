import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AVATAR_TONES } from "@/domain/services/chat.service";
import { PaletteMode } from "@/ui/theme/ColourMode";
import { lightColours } from "@/ui/theme/colours";
import { useAvatarTones } from "../avatarTones";

describe("useAvatarTones", () => {
  it("is the chat tints, in the same order, in dark", () => {
    const { result } = renderHook(() => useAvatarTones());
    expect(result.current).toEqual(AVATAR_TONES);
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
