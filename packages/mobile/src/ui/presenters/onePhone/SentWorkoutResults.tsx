import { IconCheck, IconClock, IconX } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import { TogetherBtn } from "../TogetherBtn";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { GhostBtn, Notice, ResultScreen } from "./onePhoneKit";
import { personNames } from "./onePhoneCopy";

const icon = { size: 24, strokeWidth: 1.75 };
const back = (onDone: () => void) => (
  <TogetherBtn variant="quiet" onPress={onDone}>
    Back to Together
  </TogetherBtn>
);
interface Result {
  workoutName: string;
  senderName: string | null | undefined;
  onDone(): void;
}

/** Canvas P9: offered once, after the first save from a partner. Off until chosen. */
export function PreviousNumbersOffer(p: {
  senderName: string | null | undefined;
  busy: boolean;
  notice?: string;
  onShow(): void;
  onNotNow(): void;
}) {
  const { first } = personNames(p.senderName);
  return (
    <ResultScreen
      success
      icon={<IconCheck {...icon} color={color.$success} />}
      eyebrow={<TogetherEyebrow>Saved to your history</TogetherEyebrow>}
      title={`Show ${first} your previous numbers next time?`}
      lead={`When ${first} logs for you on one phone, your last sets show beside each exercise. Only ${first} sees them, only on workouts you do together.`}
      note="Off unless you turn it on. Change it any time in Together settings."
      testID="sent-workout-offer"
      footer={
        <>
          <Notice>{p.notice}</Notice>
          <TogetherBtn onPress={p.onShow} disabled={p.busy}>
            Show my previous numbers
          </TogetherBtn>
          <GhostBtn onPress={p.onNotNow} disabled={p.busy}>
            Not now
          </GhostBtn>
        </>
      }
    />
  );
}

/** Saved, with nothing to offer. The canvas's own words on its result layout. */
export function SavedResult(p: Omit<Result, "senderName">) {
  return (
    <ResultScreen
      success
      icon={<IconCheck {...icon} color={color.$success} />}
      eyebrow={<TogetherEyebrow>Saved to your history</TogetherEyebrow>}
      title={p.workoutName}
      onBack={p.onDone}
      testID="sent-workout-saved"
      footer={back(p.onDone)}
    />
  );
}

/** Canvas P12. */
export function NotSavedResult(p: Result) {
  return (
    <ResultScreen
      icon={<IconX {...icon} color={color.$text3} />}
      title="Not saved"
      lead={`${p.workoutName} won’t be added to your history. ${personNames(p.senderName).first} sees it as not saved.`}
      onBack={p.onDone}
      testID="sent-workout-not-saved"
      footer={back(p.onDone)}
    />
  );
}

/** Canvas P13; with no workout to name (withdrawn, or not theirs) only its title. */
export function RemovedResult(p: Partial<Result> & { onDone(): void }) {
  const { first } = personNames(p.senderName);
  return (
    <ResultScreen
      icon={<IconClock {...icon} color={color.$text3} />}
      title="This workout was removed"
      lead={
        p.workoutName &&
        `${first}’s ${p.workoutName} waited 2 days and wasn’t saved. ${first}’s own workout isn’t affected.`
      }
      note={
        p.workoutName &&
        "If you want it, log it yourself from Library › Workouts."
      }
      onBack={p.onDone}
      testID="sent-workout-removed"
      footer={back(p.onDone)}
    />
  );
}
