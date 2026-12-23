import { Text, View } from "@tamagui/core";
import type { PersonalRecord } from "@/domain/models/record";
import type { WeightUnit } from "@/shared/utils";
import { SectionHeading } from "@/ui/components/composite";
import { PRCarouselPresenter } from "./PRCarouselPresenter";
import { useT } from "@/ui/hooks/useT";

/**
 * <RecentPRsSection> — "Recent PRs" with the shipped gold carousel, on Home
 * and, after Badges, on You (PER-247, canvas H2, H5 and Y1). With no
 * records it says so and offers no link.
 */
export function RecentPRsSection(p: {
  prs: PersonalRecord[];
  weightUnit?: WeightUnit;
  /** "All" on Home, "PR history" on You. */
  linkLabel: string;
  onOpenAll(): void;
  testID: string;
}) {
  const t = useT();
  const some = p.prs.length > 0;
  return (
    <View gap={some ? 12 : 6}>
      <SectionHeading
        title={t("train:records.recent")}
        link={
          some
            ? {
                label: p.linkLabel,
                accessibilityLabel: t("train:records.allLabel"),
                onPress: p.onOpenAll,
                testID: `${p.testID}-all`,
              }
            : null
        }
      />
      {some ? (
        <PRCarouselPresenter prs={p.prs} weightUnit={p.weightUnit} />
      ) : (
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
          testID={`${p.testID}-empty`}
        >
          {t("train:records.none")}
        </Text>
      )}
    </View>
  );
}
