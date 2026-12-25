import { ScreenShell } from "@/ui/components/ScreenShell";
import { View } from "@tamagui/core";
import { EmptyState, PLogoDrawLoader } from "@/ui/components";
import { IconInfo } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * What the Edit recipe / Edit meal page shows until the form can open: a
 * loader while the full recipe or meal loads, or a note when its contents
 * can't be read (an edit replaces the whole list, so it never starts from a
 * partial copy).
 */
export function LibraryEditGatePresenter({
  title,
  state,
  onBack,
  testID = "library-edit-gate",
}: {
  /** "Edit recipe" / "Edit meal". */
  title: string;
  state: "loading" | "unavailable";
  onBack: () => void;
  testID?: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={title}
      onBack={onBack}
      backTestID={`${testID}-back`}
      testID={testID}
    >
      {state === "loading" ? (
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      ) : (
        <EmptyState
          icon={<IconInfo size={24} color={color.$text3} />}
          title={t("fuel:mealsGate.title")}
          description={t("fuel:mealsGate.body")}
          testID={`${testID}-unavailable`}
        />
      )}
    </ScreenShell>
  );
}
