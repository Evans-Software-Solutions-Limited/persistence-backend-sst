import { CoachAvatar, Eyebrow, WarnNote } from "../coachingKit";
import {
  darkColoursIn,
  renderInLight,
} from "../../../../../__tests__/test-utils";

describe("coaching parts in light", () => {
  it("draws no dark-only colour", () => {
    const view = renderInLight(
      <>
        <CoachAvatar initials="EH" size={64} fontSize={22} />
        <Eyebrow>Your coach</Eyebrow>
        <WarnNote>Careful.</WarnNote>
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });
});
