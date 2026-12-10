import { Pressable } from "react-native";
import { View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyState, PLogoDrawLoader } from "@/ui/components";
import { HeaderBar } from "@/ui/components/foundation";
import { IconBack, IconInfo } from "@/ui/components/icons";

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
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID={testID}>
      <HeaderBar
        title={title}
        leading={
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID={`${testID}-back`}
            style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
          >
            <IconBack size={18} color="#B8B8C4" />
          </Pressable>
        }
      />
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
    </View>
  );
}
