import { StayDark } from "@/ui/theme/AppMode";
import { ProgressPhotoCompareContainer } from "@/ui/containers/progressPhotos/ProgressPhotoCompareContainer";

/** The athlete's own photo compare — `/(app)/progress-photos-compare` (Brad, 15 Dec). */
export default function ProgressPhotoCompareRoute() {
  return (
    <StayDark>
      <ProgressPhotoCompareContainer />
    </StayDark>
  );
}
