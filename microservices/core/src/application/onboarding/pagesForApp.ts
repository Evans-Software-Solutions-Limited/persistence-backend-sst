import {
  ONBOARDING_PAGES,
  type OnboardingPage,
  type OnboardingStateDTO,
} from "../repositories/onboardingStateRepository";

/** Pages added after apps were released without them (PER-242). */
const ADDED_PAGES: readonly OnboardingPage[] = ["language", "health"];

/**
 * The state as this app can open it.
 *
 * Apps up to 1.4.0 go straight to the screen named by `currentPage`. They have
 * no screen for an added page, so they would never get past it. Those apps get
 * the next page they do have. An app that has the added pages says so with
 * `?pages=language,health`.
 *
 * Only `currentPage` changes. Every version just passes the completed and
 * skipped lists back, so an older app's save keeps the added names in them.
 */
export function forApp(
  state: OnboardingStateDTO | null,
  pages: string | undefined,
): OnboardingStateDTO | null {
  if (!state) return state;
  const has = new Set(pages?.split(","));
  const currentPage = ONBOARDING_PAGES.slice(
    Math.max(0, ONBOARDING_PAGES.indexOf(state.currentPage)),
  ).find((page) => !ADDED_PAGES.includes(page) || has.has(page));
  return { ...state, currentPage: currentPage ?? "recommendation" };
}
