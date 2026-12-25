import { ScreenShell } from "@/ui/components/ScreenShell";
import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { IconCamera } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  AddPhotosButton,
  EmptyPhotoRow,
  PhotoRow,
  type PhotoPoseLabel,
  type PhotoTileView,
} from "./PhotoTile";
import { useT } from "@/ui/hooks/useT";

/**
 * <ProgressPhotosGalleryPresenter> — canvas Y3 Gallery (PER-137): back,
 * "Gallery", a cyan camera button; "Add photos"; then each date's set of
 * three, newest first, with that date's weight on the right. With two or
 * more dates, "Compare photos" opens the compare (Brad, 15 Dec).
 *
 * Brad, 15 Dec (second pass): a tile opens the compare on that date
 * against the latest (the container decides; with one date it is the
 * viewer), and each date's "Edit" opens it to change its day or delete it.
 * Pure.
 */

export type GallerySetView = {
  id: string;
  /** "25 Oct" */
  dateLabel: string;
  /** The weight ("82.4 kg"), or the upload state for a set on the phone. */
  detail: string;
  photos: PhotoTileView[];
};

export type ProgressPhotosGalleryPresenterProps = {
  sets: readonly GallerySetView[];
  /**
   * Shown while sets wait to upload: without `expo-file-system` they're
   * kept in the phone's temporary storage (design F fallback).
   */
  pendingWarning: string | null;
  isRefreshing: boolean;
  onRefresh(): void;
  onBack(): void;
  onAdd(): void;
  onOpenPhoto(setId: string, pose: PhotoPoseLabel): void;
  /** Change the date's day or delete it. */
  onEditSet(setId: string): void;
  /** Opens the side-by-side compare; null with fewer than two dates. */
  onCompare: (() => void) | null;
};

export function ProgressPhotosGalleryPresenter(
  p: ProgressPhotosGalleryPresenterProps,
) {
  const t = useT();
  const { color, edge } = usePalette();
  return (
    <ScreenShell
      template="pushed"
      title={t("train:photos.gallery.title")}
      onBack={p.onBack}
      backTestID="photo-gallery-back"
      action={
        <HeaderIconButton
          icon={IconCamera}
          label={t("train:photos.addPhotos")}
          onPress={p.onAdd}
          testID="photo-gallery-add-icon"
        />
      }
      testID="photo-gallery-screen"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 60,
        }}
        refreshControl={
          <RefreshControl
            refreshing={p.isRefreshing}
            onRefresh={p.onRefresh}
            tintColor={color.$primaryLine}
          />
        }
      >
        <AddPhotosButton onPress={p.onAdd} testID="photo-gallery-add" />
        {p.onCompare && (
          <Pressable
            onPress={p.onCompare}
            accessibilityRole="button"
            testID="photo-gallery-compare"
          >
            <View
              height={48}
              marginTop={10}
              borderRadius={14}
              borderWidth={1}
              borderColor={edge("primary", 0.45)}
              backgroundColor="$primaryDim"
              alignItems="center"
              justifyContent="center"
            >
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={15}
                lineHeight={18}
                color="$primaryBright"
              >
                {t("train:photos.gallery.compare")}
              </Text>
            </View>
          </Pressable>
        )}

        {p.pendingWarning && (
          <Text
            marginTop={12}
            fontFamily="$body"
            fontSize={12}
            lineHeight={17}
            color="$text3"
            testID="photo-gallery-pending-warning"
          >
            {p.pendingWarning}
          </Text>
        )}

        {p.sets.length === 0 && (
          <EmptyPhotoRow marginTop={18} testID="photo-gallery-empty" />
        )}

        {p.sets.map((set) => (
          <View key={set.id} testID={`photo-set-${set.id}`}>
            <View
              flexDirection="row"
              alignItems="baseline"
              justifyContent="space-between"
              marginTop={18}
            >
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={15}
                color="$text"
              >
                {set.dateLabel}
              </Text>
              <View flexDirection="row" alignItems="baseline" gap={14}>
                <Text fontFamily="$mono" fontSize={12} color="$text3">
                  {set.detail}
                </Text>
                <Pressable
                  onPress={() => p.onEditSet(set.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t("train:photos.gallery.editLabel", {
                    date: set.dateLabel,
                  })}
                  hitSlop={10}
                  testID={`photo-set-${set.id}-edit`}
                >
                  <Text
                    fontFamily="$body"
                    fontWeight="600"
                    fontSize={13}
                    color="$primaryText"
                  >
                    {t("train:photos.gallery.edit")}
                  </Text>
                </Pressable>
              </View>
            </View>
            <PhotoRow
              photos={set.photos}
              dateLabel={set.dateLabel}
              onOpen={(pose) => p.onOpenPhoto(set.id, pose)}
              testID={`photo-set-${set.id}-tiles`}
            />
          </View>
        ))}
      </ScrollView>
    </ScreenShell>
  );
}
