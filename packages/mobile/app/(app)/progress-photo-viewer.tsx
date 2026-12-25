import { StayDark } from "@/ui/components/StayDark";
import { ProgressPhotoViewerContainer } from "@/ui/containers/progressPhotos/ProgressPhotoViewerContainer";

/** Y3c photo viewer, portrait — `/(app)/progress-photo-viewer` (PER-137). */
export default function ProgressPhotoViewerRoute() {
  return (
    <StayDark>
      <ProgressPhotoViewerContainer />
    </StayDark>
  );
}
