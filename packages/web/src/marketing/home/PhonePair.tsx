import type { ScreenName } from "../phone/extras";
import { Phone } from "../phone/Phone";

/** One phone in front of another. On a narrow screen, only the front one. */
export function PhonePair({
  front,
  behind,
  flip = false,
}: {
  front: ScreenName;
  behind: ScreenName;
  /** The one behind stands on the right. */
  flip?: boolean;
}) {
  return (
    <div className={`hm-pair${flip ? " flip" : ""}`} data-reveal>
      <div className="hm-glow" />
      <Phone className="behind" screen={behind} />
      <Phone className="front" screen={front} />
    </div>
  );
}
