import type { ReactNode } from "react";
import { Link } from "react-router";
import { NOT_SHARED, onlyTheyCanChange } from "../../lib/sharing";
import { SectionLine, type SectionState } from "./parts";

/** PER-159: a section's non-ready states, worded for it; null when ready. */
export function stateLine<T>(
  state: SectionState<T>,
  words: {
    /** "training" → "We couldn't load Sam's training." */
    what: string;
    clientFirst: string;
    /** "Habits are switched off for Sam." */
    off?: string;
    settingsHref?: string;
  },
): ReactNode | null {
  switch (state.kind) {
    case "ready":
      return null;
    case "loading":
      return <SectionLine>Loading…</SectionLine>;
    case "off":
      return (
        <SectionLine
          action={
            words.settingsHref ? (
              <Link className="lk" to={words.settingsHref}>
                Settings
              </Link>
            ) : undefined
          }
        >
          {words.off}
        </SectionLine>
      );
    case "notShared":
      return (
        <SectionLine>
          {`${NOT_SHARED}. ${onlyTheyCanChange(words.clientFirst)}`}
        </SectionLine>
      );
    case "error":
      return (
        <SectionLine
          action={
            <button type="button" className="lk" onClick={state.retry}>
              Retry
            </button>
          }
        >
          {state.offline
            ? `You're offline. ${words.clientFirst}'s ${words.what} will show when you're back online.`
            : `We couldn't load ${words.clientFirst}'s ${words.what}.`}
        </SectionLine>
      );
  }
}
