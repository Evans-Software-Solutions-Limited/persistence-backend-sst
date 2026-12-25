import type { AvatarTone } from "@/domain/services/chat.service";
import { themed } from "@/ui/theme/ColourMode";

/** The C6c avatar tints, by the name `avatarTone` gives a person. */
export const useAvatarColours = themed(
  ({
    color,
    pick,
    wash,
  }): Readonly<Record<AvatarTone, { bg: string; fg: string }>> => ({
    blue: { bg: wash("info", 0.16), fg: pick("#93C5FD", color.$infoText) },
    violet: {
      bg: wash("accentTrainer", 0.16),
      fg: color.$accentTrainerBright,
    },
    green: {
      bg: wash("success", 0.14),
      fg: pick("#6EE7B7", color.$successText),
    },
    orange: { bg: wash("ember", 0.14), fg: pick("#FDBA74", color.$emberText) },
    grey: { bg: color.$surface3, fg: color.$text2 },
  }),
);
