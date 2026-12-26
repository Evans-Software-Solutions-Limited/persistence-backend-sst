import { PastCheckInsContainer } from "@/ui/containers/PastCheckInsContainer";

/**
 * `/forms/past?coachId=`: the athlete's answered check-ins from before this
 * week with one coach (PER-247). Opened from Train › Plan.
 */
export default function PastCheckInsScreen() {
  return <PastCheckInsContainer />;
}
