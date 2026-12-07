import type { ReactNode } from "react";

/**
 * PER-159: what a section shows. `off` is its C3.9 switch; `error` covers a
 * failed or offline read (the web keeps no offline copy). `notShared`
 * (PER-225) is an area the client hasn't shared with this coach (PER-212).
 */
export type SectionState<T> =
  | { kind: "loading" }
  | { kind: "off" }
  | { kind: "notShared" }
  | { kind: "error"; offline: boolean; retry: () => void }
  | { kind: "ready"; data: T };

/** A section's one-line state: loading, switched off, failed, empty. */
export function SectionLine({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <p className="hint" style={{ margin: "2px 0 6px" }}>
      {children}
      {action && <> {action}</>}
    </p>
  );
}
