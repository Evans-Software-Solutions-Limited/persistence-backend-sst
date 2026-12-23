import type { Translate } from "@persistence/i18n";
import type { CatalogTier } from "@persistence/subscription-catalog";

/**
 * What a plan says about itself, in the language on screen (PER-246). Its name
 * is a brand and is never translated. The English is the subscription
 * catalogue's own; a test compares the two line by line, so a plan can't
 * change there and keep its old wording here.
 */
export function planText(
  tier: CatalogTier,
  t: Translate,
): { tagline: string; features: string[] } {
  const line = (key: string) =>
    t(`marketing:plans.${tier.id}.${key}` as "marketing:plans.free.tagline");
  return {
    tagline: line("tagline"),
    features: tier.features.map((_, i) => line(`feature${i + 1}`)),
  };
}
