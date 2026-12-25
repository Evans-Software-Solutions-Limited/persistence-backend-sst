// Persistence — Lucide icon vocabulary
//
// Implements 01-design-system/requirements.md STORY-008 (AC 8.1–8.5) and
// design.md § "Lucide icon migration" + the 2026-05-29 revision note
// (Lucide 1.x renames).
//
// Re-exports `lucide-react-native` components under the prototype's IconXxx
// names so the adoption sweep (STORY-007) is a one-line swap per call-site.
// The IconXxx names are the stable contract downstream specs consume; only
// the underlying Lucide export name tracks upstream renames.
//
// Five icons were renamed in Lucide 1.x (old aliases dropped):
//   Home -> House, BarChart3 -> ChartColumn, MoreHorizontal -> Ellipsis,
//   MoreVertical -> EllipsisVertical, Filter -> ListFilter.

import {
  Apple as IconApple,
  ArrowLeft as IconBack,
  ArrowLeftRight as IconSwap,
  ArrowRight as IconArrowR,
  ArrowUp as IconArrowUp,
  Barcode as IconBarcode,
  Bell as IconBell,
  BookOpen as IconBook,
  Calendar as IconCalendar,
  Camera as IconCamera,
  MapPin as IconPin,
  ChartColumn as IconChart,
  Check as IconCheck,
  Languages as IconLanguage,
  ChevronDown as IconChevronD,
  ChevronLeft as IconChevronL,
  ChevronRight as IconChevronR,
  ChevronUp as IconChevronUp,
  CircleAlert as IconAlert,
  Clipboard as IconClipboard,
  Clock as IconClock,
  Crown as IconCrown,
  Droplet as IconDroplet,
  Dumbbell as IconDumbbell,
  Eye as IconEye,
  EyeOff as IconEyeOff,
  Ellipsis as IconMore,
  EllipsisVertical as IconMore_v,
  Flame as IconFlame,
  Footprints as IconFootprints,
  Grid3x3 as IconGrid,
  GripVertical as IconGrip,
  Heart as IconHeart,
  HeartPulse as IconHealth,
  House as IconHome,
  Info as IconInfo,
  Layers as IconLayers,
  Link as IconLink,
  List as IconList,
  ListFilter as IconFilter,
  Lock as IconLock,
  LogOut as IconLogout,
  Mail as IconMail,
  Medal as IconMedal,
  MessageCircle as IconMessage,
  Minus as IconMinus,
  Moon as IconMoon,
  Pause as IconPause,
  Pencil as IconEdit,
  Play as IconPlay,
  Plus as IconPlus,
  Search as IconSearch,
  Settings as IconSettings,
  Share as IconShareUp,
  Share2 as IconShare,
  ShoppingBasket as IconBasket,
  SunMoon as IconAppearance,
  SlidersHorizontal as IconSliders,
  Sparkles as IconSparkles,
  StickyNote as IconNote,
  Tag as IconTag,
  Target as IconTarget,
  Timer as IconTimer,
  Trash2 as IconTrash,
  TrendingUp as IconTrending,
  TriangleAlert as IconWarning,
  User as IconUser,
  Users as IconUsers,
  WifiOff as IconWifiOff,
  X as IconX,
  Zap as IconBolt,
} from "lucide-react-native";

export {
  IconAlert,
  IconApple,
  IconArrowR,
  IconArrowUp,
  IconBack,
  IconBarcode,
  IconAppearance,
  IconBasket,
  IconBell,
  IconBolt,
  IconBook,
  IconCalendar,
  IconCamera,
  IconPin,
  IconChart,
  IconCheck,
  IconLanguage,
  IconChevronD,
  IconChevronL,
  IconChevronR,
  IconChevronUp,
  IconClipboard,
  IconClock,
  IconCrown,
  IconDroplet,
  IconDumbbell,
  IconEye,
  IconEyeOff,
  IconEdit,
  IconFilter,
  IconSliders,
  IconFlame,
  IconFootprints,
  IconGrid,
  IconGrip,
  IconHealth,
  IconHeart,
  IconHome,
  IconInfo,
  IconLayers,
  IconLink,
  IconList,
  IconLock,
  IconLogout,
  IconMail,
  IconMedal,
  IconMessage,
  IconMinus,
  IconMoon,
  IconMore,
  IconMore_v,
  IconNote,
  IconPause,
  IconPlay,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShare,
  IconShareUp,
  IconSparkles,
  IconSwap,
  IconTag,
  IconTarget,
  IconTimer,
  IconTrash,
  IconTrending,
  IconUser,
  IconUsers,
  IconWarning,
  IconWifiOff,
  IconX,
};

// Alias per design-source/icons.jsx:51 — IconFire is IconFlame.
export { IconFlame as IconFire };

// 18-habit-setup new icons (habit-setup.jsx defines IconMoon + IconSteps): Sleep
// uses the crescent Moon; Steps uses Footprints (the prototype's two-stride
// glyph). IconMoon is exported directly above; IconSteps aliases Footprints.
export { IconFootprints as IconSteps };

// PER-186 (canvas C2b): the coach Today queue badge for answers to review,
// and the Next line's video call.
export {
  ClipboardCheck as IconClipboardCheck,
  Video as IconVideo,
} from "lucide-react-native";

// PER-190 (canvas C3b, C10n): the client Overview's Goals quick action and
// the first week's "So far" form row.
export {
  Flag as IconFlag,
  UserPlus as IconUserPlus,
} from "lucide-react-native";

// PER-194 (canvas C11i): the invited client's "Weekly check-in" row.
export { Repeat as IconRepeat } from "lucide-react-native";

// PER-185 (canvas C2b): the coach tab bar's Today tab is an inbox tray.
export { Inbox as IconInbox } from "lucide-react-native";

// Chat composer's Send button (a paper plane — the speech bubble read as
// "email" on device).
export { Send as IconSend } from "lucide-react-native";

// ────────────────────────────────────────────────────────────
// Defaults (STORY-008 AC 8.4 + 8.5)
// ────────────────────────────────────────────────────────────

/**
 * Standardised icon sizes matching the prototype's `<Ico size={...}>` usage.
 * No free-floating icon size values are permitted in primitive code — pick
 * from this scale.
 */
export type IconSize = 14 | 16 | 18 | 20 | 22 | 24;

/**
 * Default stroke widths. Lucide's own default is 2; the prototype renders
 * unselected icons lighter (1.75) and emphasised/selected icons at 2.
 */
export const ICON_STROKE = {
  /** Unselected / resting state. */
  default: 1.75,
  /** Selected / emphasised state. */
  active: 2,
} as const;

/**
 * Default icon colour. `currentColor` lets the parent primitive
 * (`<TabBar>`, `<Btn>`, `<IconBtn>`, …) drive colour via the passed
 * `color` prop / Tamagui token theming.
 */
export const ICON_COLOR_DEFAULT = "currentColor";

/**
 * Shared default props for a Lucide icon rendered inside a primitive.
 * Spread onto an icon element to apply the resting-state defaults:
 *   <IconHome {...iconDefaults()} />
 *   <IconHome {...iconDefaults({ size: 24, active: true })} />
 */
export function iconDefaults(opts?: { size?: IconSize; active?: boolean }) {
  return {
    size: opts?.size ?? 22,
    strokeWidth: opts?.active ? ICON_STROKE.active : ICON_STROKE.default,
    color: ICON_COLOR_DEFAULT,
  } as const;
}
// One phone: a partner's sets logged on this phone (PER-254).
export { QrCode as IconQr, Smartphone as IconPhone } from "lucide-react-native";

// PER-242 (canvas FA7): the quick actions' Weigh in row.
export { Scale as IconScales } from "lucide-react-native";

// PER-246 (canvas M3): "Copy translation" on a held message.
export { Copy as IconCopy } from "lucide-react-native";
