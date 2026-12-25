import { IconCheck, IconClock, IconX } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { TogetherBtn } from "../TogetherBtn";
import { TogetherEyebrow } from "../TogetherEyebrow";
import { GhostBtn, Notice, ResultScreen } from "./onePhoneKit";
import { personNames } from "./onePhoneCopy";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

const icon = { size: 24, strokeWidth: 1.75 };
const back = (onDone: () => void) => (
  <TogetherBtn variant="quiet" onPress={onDone}>
    {t("together:back.together")}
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
  const { color } = usePalette();
  const t = useT();
  const { first } = personNames(p.senderName);
  return (
    <ResultScreen
      success
      icon={<IconCheck {...icon} color={color.$successText} />}
      eyebrow={
        <TogetherEyebrow>{t("together:review.savedTo")}</TogetherEyebrow>
      }
      title={t("together:onePhone.offer.title", { name: first })}
      lead={t("together:onePhone.offer.lead", { name: first })}
      note={t("together:onePhone.offer.note")}
      testID="sent-workout-offer"
      footer={
        <>
          <Notice>{p.notice}</Notice>
          <TogetherBtn onPress={p.onShow} disabled={p.busy}>
            {t("together:onePhone.numbers.showMine")}
          </TogetherBtn>
          <GhostBtn onPress={p.onNotNow} disabled={p.busy}>
            {t("together:notNow")}
          </GhostBtn>
        </>
      }
    />
  );
}

/** Saved, with nothing to offer. The canvas's own words on its result layout. */
export function SavedResult(p: Omit<Result, "senderName">) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ResultScreen
      success
      icon={<IconCheck {...icon} color={color.$successText} />}
      eyebrow={
        <TogetherEyebrow>{t("together:review.savedTo")}</TogetherEyebrow>
      }
      title={p.workoutName}
      onBack={p.onDone}
      testID="sent-workout-saved"
      footer={back(p.onDone)}
    />
  );
}

/** Canvas P12. */
export function NotSavedResult(p: Result) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ResultScreen
      icon={<IconX {...icon} color={color.$text3} />}
      title={t("together:onePhone.sent.notSaved")}
      lead={t("together:review.declined", {
        workout: p.workoutName,
        name: personNames(p.senderName).first,
      })}
      onBack={p.onDone}
      testID="sent-workout-not-saved"
      footer={back(p.onDone)}
    />
  );
}

/** Canvas P13; with no workout to name (withdrawn, or not theirs) only its title. */
export function RemovedResult(p: Partial<Result> & { onDone(): void }) {
  const { color } = usePalette();
  const t = useT();
  const { first } = personNames(p.senderName);
  return (
    <ResultScreen
      icon={<IconClock {...icon} color={color.$text3} />}
      title={t("together:review.removed")}
      lead={
        p.workoutName &&
        t("together:review.expired", { name: first, workout: p.workoutName })
      }
      note={p.workoutName && t("together:review.logYourself")}
      onBack={p.onDone}
      testID="sent-workout-removed"
      footer={back(p.onDone)}
    />
  );
}
