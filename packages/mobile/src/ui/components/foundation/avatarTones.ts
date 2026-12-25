import { themed } from "@/ui/theme/ColourMode";

/**
 * The C6c avatar tints in the app's mode, in `avatarToneIndex()` order: blue,
 * violet, green, orange and grey. Dark is `AVATAR_TONES` in chat.service.
 */
export const useAvatarTones = themed(({ color, pick, wash }) => [
  { bg: wash("info", 0.16), fg: pick("#93C5FD", color.$infoText) },
  { bg: wash("accentTrainer", 0.16), fg: color.$accentTrainerBright },
  { bg: wash("success", 0.14), fg: pick("#6EE7B7", color.$successText) },
  { bg: wash("ember", 0.14), fg: pick("#FDBA74", color.$emberText) },
  { bg: color.$surface3, fg: color.$text2 },
]);
