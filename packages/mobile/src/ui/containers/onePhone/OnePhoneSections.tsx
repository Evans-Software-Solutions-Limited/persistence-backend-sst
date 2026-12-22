import { router } from "expo-router";
import { useOnePhoneSharing } from "@/ui/hooks/useOnePhoneSharing";
import { useOnePhoneWaiting } from "@/ui/hooks/useOnePhoneWaiting";
import { openTogether } from "@/ui/navigation/openTogether";
import {
  MutedPartnersPresenter,
  PreviousNumbersPresenter,
} from "@/ui/presenters/onePhone/OnePhonePeoplePages";
import { OnePhoneSettingsSection } from "@/ui/presenters/onePhone/OnePhoneSettingsSection";
import {
  HomeWaitingWorkouts,
  HubNoneWaiting,
  HubWaitingWorkouts,
} from "@/ui/presenters/onePhone/WaitingWorkouts";

/**
 * The one-phone sections that sit inside other screens, and the two pages
 * behind the settings rows (PER-254). Each reads its own data, so its host
 * only places it.
 */
const openReview = (id: string) =>
  router.push(`/(app)/together/sent-workouts/${id}` as never);
const COULD_NOT_LOAD =
  "Could not load this. Check your connection and try again.";

/** Top of the Together page; nothing when none wait. */
export function HubWaitingSection() {
  const { waiting, now } = useOnePhoneWaiting();
  if (!waiting.length) return null;
  return <HubWaitingWorkouts waiting={waiting} now={now} onOpen={openReview} />;
}
/** Foot of the Together page, only while none wait. */
export function HubWaitingFootnote() {
  const { waiting } = useOnePhoneWaiting();
  return waiting.length ? null : <HubNoneWaiting />;
}
/** Under Home's rings; nothing when none wait. */
export function HomeWaitingSection() {
  const { waiting, now } = useOnePhoneWaiting();
  if (!waiting.length) return null;
  return (
    <HomeWaitingWorkouts
      waiting={waiting}
      now={now}
      onOpen={openReview}
      onTogether={openTogether}
    />
  );
}

/** "On one phone" in Together settings. */
export function OnePhoneSettings() {
  const sharing = useOnePhoneSharing();
  if (!sharing.available) return null;
  const { settings, permissions } = sharing;
  return (
    <OnePhoneSettingsSection
      partnersCanLogForMe={settings?.partnersCanLogForMe ?? null}
      numbersShared={permissions?.filter((row) => row.allowed).length ?? 0}
      partnersCount={permissions?.length ?? 0}
      mutedCount={settings?.muted.length ?? 0}
      busy={sharing.busy}
      notice={
        sharing.notice || (sharing.failed && !settings ? COULD_NOT_LOAD : "")
      }
      onPartnersCanLog={sharing.setPartnersCanLog}
      onPreviousNumbers={() =>
        router.push("/(app)/together/previous-numbers" as never)
      }
      onMuted={() => router.push("/(app)/together/muted" as never)}
    />
  );
}
export function PreviousNumbersContainer() {
  const sharing = useOnePhoneSharing();
  return (
    <PreviousNumbersPresenter
      rows={sharing.permissions}
      busy={sharing.busy}
      notice={
        sharing.notice ||
        (sharing.failed && !sharing.permissions ? COULD_NOT_LOAD : "")
      }
      onChange={sharing.setPreviousNumbers}
      onBack={() => router.back()}
    />
  );
}
export function MutedPartnersContainer() {
  const sharing = useOnePhoneSharing();
  return (
    <MutedPartnersPresenter
      rows={sharing.settings?.muted ?? null}
      busy={sharing.busy}
      notice={
        sharing.notice ||
        (sharing.failed && !sharing.settings ? COULD_NOT_LOAD : "")
      }
      onUnmute={(person) => sharing.setMuted(person, false)}
      onBack={() => router.back()}
    />
  );
}
