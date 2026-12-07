import type { ReactNode } from "react";
import type { SetupSection } from "../api/types";

/**
 * The C11d row icons, one per set-up section (Lucide, as drawn on the
 * canvas). Kept beside the invited page so the shared `ui/icons.tsx` stays
 * as other tickets left it.
 */
function Svg({ children }: { children: ReactNode }) {
  return (
    <svg className="ic s18" viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

const APPLE = (
  <>
    <path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-4 1.44-5 2-1-.56-2.78-2-5-2a4.9 4.9 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z" />
    <path d="M10 2c1 .5 2 2 2 5" />
  </>
);

const PATHS: Record<SetupSection, ReactNode> = {
  // user-plus
  starter_form: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <line x1="19" x2="19" y1="8" y2="14" />
      <line x1="22" x2="16" y1="11" y2="11" />
    </>
  ),
  // repeat
  repeating_form: (
    <>
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </>
  ),
  // dumbbell
  programme: (
    <>
      <path d="M14.4 14.4 9.6 9.6" />
      <path d="M18.66 21.49a2 2 0 1 1-2.83-2.83l-1.77 1.77a2 2 0 1 1-2.83-2.83l6.36-6.36a2 2 0 1 1 2.83 2.83l-1.77 1.77a2 2 0 1 1 2.83 2.83z" />
      <path d="M6.4 12.77a2 2 0 1 1-2.83-2.83l1.77-1.77a2 2 0 1 1-2.83-2.83l2.83-2.83a2 2 0 1 1 2.83 2.83l1.77-1.77a2 2 0 1 1 2.83 2.83z" />
    </>
  ),
  nutrition_target: APPLE,
  meal_plan: APPLE,
  // book-open
  resource: (
    <>
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </>
  ),
  // message-circle
  welcome_message: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
};

export function SectionIcon({ section }: { section: SetupSection }) {
  return <Svg>{PATHS[section]}</Svg>;
}
