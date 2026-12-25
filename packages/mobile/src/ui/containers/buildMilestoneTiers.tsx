import type { ReactNode } from "react";
import { toneTokens, type Tone } from "@/ui/components/foundation/tones";
import type { ColourName } from "@/ui/theme/colours";
import { PALETTES, type Palette } from "@/ui/theme/palette";
import {
  IconFlame,
  IconBolt,
  IconDumbbell,
  IconMedal,
  IconCrown,
} from "@/ui/components/icons";
import type { Achievement } from "@/domain/models/achievement";
import type { MilestoneTier } from "@/ui/presenters/MilestonesRowPresenter";
import { t } from "@persistence/i18n";

/**
 * Shared workout-streak → milestone-tier mapping (06-progress-goals,
 * STORY-003 AC 3.3). Originally local to <YouContainer>; extracted so the
 * go-live Achievements screen (drawer "Achievements" row) can render the
 * same 5-tier badge row without duplicating the mapping. <YouContainer>
 * re-exports `buildMilestoneTiers` from here for its existing callers/tests.
 */
const WORKOUT_TIERS: {
  threshold: number;
  label: string;
  tone: Tone;
  Icon: typeof IconFlame;
}[] = [
  {
    threshold: 1,
    get label() {
      return t("account:page.tier.week1");
    },
    tone: "ember",
    Icon: IconFlame,
  },
  {
    threshold: 2,
    get label() {
      return t("account:page.tier.week2");
    },
    tone: "primary",
    Icon: IconBolt,
  },
  {
    threshold: 4,
    get label() {
      return t("account:page.tier.week4");
    },
    tone: "gold",
    Icon: IconDumbbell,
  },
  {
    threshold: 8,
    get label() {
      return t("account:page.tier.month2");
    },
    tone: "trainer",
    Icon: IconMedal,
  },
  {
    threshold: 12,
    get label() {
      return t("account:page.tier.month3");
    },
    tone: "gold",
    Icon: IconCrown,
  },
];

/**
 * Map unlocked workout-streak achievements to the 5 milestone tier cells.
 * Pass `usePalette()` so the icons follow the mode; dark without it.
 */
export function buildMilestoneTiers(
  achievements: Achievement[],
  { color }: Palette = PALETTES.dark,
): MilestoneTier[] {
  const earned = new Set(
    achievements
      .filter(
        (a) =>
          a.category === "streak" &&
          a.requirements?.streak_type === "workout_streak",
      )
      .map((a) => Number(a.requirements?.threshold)),
  );
  return WORKOUT_TIERS.map((t): MilestoneTier => {
    const isEarned = earned.has(t.threshold);
    return {
      label: t.label,
      earned: isEarned,
      tone: t.tone,
      // Icons need a concrete colour, not a `$token`.
      icon: (
        <t.Icon
          size={20}
          color={
            isEarned
              ? color[toneTokens(t.tone).text as ColourName]
              : color.$text3
          }
        />
      ) as ReactNode,
    };
  });
}
