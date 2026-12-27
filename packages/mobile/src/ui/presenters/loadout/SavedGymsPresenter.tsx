import { currentLanguage } from "@persistence/i18n";
import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import type { SavedGym } from "@/domain/models/loadout";
import { itemLabel } from "@/shared/utils";
import {
  FlatRow,
  PageButton,
  RowIcon,
  SectionHeading,
} from "@/ui/components/composite";
import { IconPin, IconPlus } from "@/ui/components/icons";
import { GymsLoader } from "./GymsLoader";
import { useT } from "@/ui/hooks/useT";

/**
 * <SavedGymsPresenter> — the Gyms list (T-2.9, AC-7.1/7.2; PER-247, canvas
 * GY1 and GY2). New gym and a tap on a gym both open the gym editor, a page of
 * its own; deleting lives there too.
 *
 * ⚠ **Hub BODY content, not a Stack screen** (AC-7.2, revised 2026-08-02). It
 * renders no safe area and no header: `TrainHubContainer` owns the chrome.
 */

export type SavedGymsPresenterProps = {
  readonly gyms: readonly SavedGym[];
  readonly isLoading: boolean;
  readonly loadError: string | null;
  /** Resolves a gym's ids to names for the row's second line. */
  readonly equipmentNameById: ReadonlyMap<string, string>;
  readonly onNewGym: () => void;
  readonly onOpenGym: (gymId: string) => void;
};

/** Kit names shown before "+3". */
const KIT_NAMES = 5;

/**
 * "EZ bar" and "TRX" keep their capitals inside a sentence. So does every
 * name in German, which writes nouns with a capital.
 */
const midSentence = (name: string) =>
  currentLanguage() === "en" && /^[A-Z][a-z]/.test(name)
    ? name[0]!.toLowerCase() + name.slice(1)
    : name;

/**
 * "Barbell, dumbbells, bench, squat rack, cable machine +3". Names, not a
 * count, because "8 items" doesn't say whether this is the right gym.
 */
export function summariseKit(
  equipmentTypeIds: readonly string[],
  equipmentNameById: ReadonlyMap<string, string>,
): string {
  const names = equipmentTypeIds
    .map((id) => equipmentNameById.get(id))
    .filter((name): name is string => Boolean(name));
  // Either an empty gym or a reference cache that has not loaded. Both read
  // better as a count than as an empty line.
  if (names.length === 0) return itemLabel(equipmentTypeIds.length);
  const shown = names
    .slice(0, KIT_NAMES)
    .map((name, i) => (i === 0 ? name : midSentence(name)))
    .join(", ");
  const more = names.length - KIT_NAMES;
  return more > 0 ? `${shown} +${more}` : shown;
}

export function SavedGymsPresenter({
  gyms,
  isLoading,
  loadError,
  equipmentNameById,
  onNewGym,
  onOpenGym,
}: SavedGymsPresenterProps) {
  const t = useT();
  if (isLoading && gyms.length === 0)
    return <GymsLoader testID="saved-gyms-loading" />;
  return (
    <View flex={1} testID="saved-gyms">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 8,
          // 140 like the sibling Train hub bodies.
          paddingBottom: 140,
          gap: 14,
        }}
      >
        <PageButton
          look="soft"
          icon={IconPlus}
          onPress={onNewGym}
          testID="saved-gyms-create"
        >
          {t("account:gym.new")}
        </PageButton>

        {loadError !== null ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$errorText"
            testID="saved-gyms-error"
          >
            {loadError}
          </Text>
        ) : null}

        {loadError === null && gyms.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            testID="saved-gyms-empty"
          >
            {t("account:gym.empty")}
          </Text>
        ) : null}

        {gyms.length > 0 ? (
          <>
            <View gap={6}>
              <SectionHeading
                title={t("account:gym.yours")}
                meta={gyms.length}
              />
              <View>
                {gyms.map((gym, i) => (
                  <FlatRow
                    key={gym.id}
                    first={i === 0}
                    leading={<RowIcon icon={IconPin} />}
                    title={gym.name}
                    detail={summariseKit(
                      gym.equipmentTypeIds,
                      equipmentNameById,
                    )}
                    onPress={() => onOpenGym(gym.id)}
                    accessibilityLabel={t("account:gym.editName", {
                      name: gym.name,
                    })}
                    testID={`saved-gym-${gym.id}`}
                  />
                ))}
              </View>
            </View>
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
            >
              {t("account:gym.listNote")}
            </Text>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
