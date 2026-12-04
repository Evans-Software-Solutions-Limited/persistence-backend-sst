import type { ReactNode } from "react";
import type { FeedIcon, FeedTone } from "./lib";

/**
 * The C10e row and pill icons (Lucide, as drawn on the canvas). Kept beside
 * the notifications screens so the shared `ui/icons.tsx` stays as other
 * tickets left it.
 */
function Svg({ size, children }: { size: 14 | 16; children: ReactNode }) {
  return (
    <svg className={`ic s${size}`} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

const PATHS: Record<FeedIcon, ReactNode> = {
  // clipboard-check
  checkin: (
    <>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </>
  ),
  // dumbbell
  workout: (
    <>
      <path d="M14.4 14.4 9.6 9.6" />
      <path d="M18.66 21.49a2 2 0 1 1-2.83-2.83l-1.77 1.77a2 2 0 1 1-2.83-2.83l6.36-6.36a2 2 0 1 1 2.83 2.83l-1.77 1.77a2 2 0 1 1 2.83 2.83z" />
      <path d="M6.4 12.77a2 2 0 1 1-2.83-2.83l1.77-1.77a2 2 0 1 1-2.83-2.83l2.83-2.83a2 2 0 1 1 2.83 2.83l1.77-1.77a2 2 0 1 1 2.83 2.83z" />
    </>
  ),
  // user-plus
  client: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </>
  ),
  // camera
  photo: (
    <>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  // utensils
  meal: (
    <>
      <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20" />
      <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7" />
    </>
  ),
  // flame
  habit: (
    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  ),
  // users
  seat: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  // message-square
  message: (
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  ),
  // calendar
  session: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
};

/** A feed row's type icon, violet, 16px (C10e). */
export function RowIcon({ icon }: { icon: FeedIcon }) {
  return (
    <span className="nt-ricon" data-icon={icon}>
      <Svg size={16}>{PATHS[icon]}</Svg>
    </span>
  );
}

/** A status pill's icon: a clock for what's outstanding, else a check. */
export function PillIcon({ tone }: { tone: FeedTone }) {
  return (
    <Svg size={14}>
      {tone === "outstanding" ? (
        <>
          <circle cx="12" cy="12" r="10" />
          <path d="M12 6v6l4 2" />
        </>
      ) : (
        <path d="M20 6 9 17l-5-5" />
      )}
    </Svg>
  );
}

/** The client filter's leading icon (users), 16px. */
export function UsersIcon() {
  return <Svg size={16}>{PATHS.seat}</Svg>;
}

/** A dropdown's chevron, 14 or 16px. */
export function ChevronDown({ size }: { size: 14 | 16 }) {
  return (
    <Svg size={size}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

/** A dropdown option's check, 14px. */
export function CheckIcon() {
  return (
    <Svg size={14}>
      <path d="M20 6 9 17l-5-5" />
    </Svg>
  );
}
