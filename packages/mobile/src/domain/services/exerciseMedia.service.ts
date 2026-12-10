/**
 * Exercise media — what the library card and the detail screen can show.
 *
 * An exercise carries two optional URLs: `thumbnailUrl` (a photo; spec 16
 * stores uploaded images here) and `videoUrl`. Older and coach-entered rows
 * sometimes hold an animated GIF or a still in `videoUrl`, so a `videoUrl`
 * that points at an image is shown inline as the image instead of as a link.
 *
 * The app has no in-app video player (no expo-video / expo-av), so a real
 * video opens externally; images and GIFs render inline with expo-image.
 */

export type ExerciseMedia = {
  /** Shown inline (photo or animated GIF), or null. */
  imageUrl: string | null;
  /** Opened externally ("Watch demonstration"), or null. */
  videoUrl: string | null;
};

const IMAGE_EXTENSIONS = /\.(gif|png|jpe?g|webp|avif|heic)$/i;

function usableUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  return trimmed && /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

/** True when the URL's path ends in an image extension (query ignored). */
export function isImageUrl(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0] ?? "";
  return IMAGE_EXTENSIONS.test(path);
}

export function exerciseMedia(ex: {
  thumbnailUrl: string | null;
  videoUrl: string | null;
}): ExerciseMedia {
  const thumbnail = usableUrl(ex.thumbnailUrl);
  const video = usableUrl(ex.videoUrl);
  if (video && isImageUrl(video)) {
    // A GIF demo beats a still thumbnail; nothing left to open externally.
    return { imageUrl: video, videoUrl: null };
  }
  return { imageUrl: thumbnail, videoUrl: video };
}

export function hasExerciseMedia(media: ExerciseMedia): boolean {
  return media.imageUrl !== null || media.videoUrl !== null;
}
