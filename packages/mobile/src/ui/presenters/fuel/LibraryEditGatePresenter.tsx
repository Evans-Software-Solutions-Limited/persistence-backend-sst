import { ScreenShell } from "@/ui/components/ScreenShell";
import { View } from "@tamagui/core";
import { EmptyState, PLogoDrawLoader } from "@/ui/components";
import { IconInfo } from "@/ui/components/icons";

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
          icon={<IconInfo size={24} color="#8A8A98" />}
          title="Can’t edit this right now"
          description="Its contents haven’t loaded. Open it again when you’re online."
          testID={`${testID}-unavailable`}
        />
      )}
    </ScreenShell>
  );
}
