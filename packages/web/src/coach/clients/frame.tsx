import type { ReactNode } from "react";
import { Link } from "react-router";
import { useT } from "@/lib/useT";

/**
 * PER-151: the shared pieces of the C3 / C3.1 / C8 frames (K · Balanced
 * pass). Each section is full-bleed, divided by a hairline, with a
 * sentence-case title and at most one link.
 *
 * A **slot** is a section another ticket fills (PER-127 adherence, PER-128
 * AI summary, PER-142 muscle map, …). A filled slot replaces the whole
 * placeholder section, heading included, so the filling ticket draws its own
 * heading as the canvas does (for example "AI weekly summary · 21–27 Oct").
 * An empty slot shows the section's title and a neutral line.
 */

export interface SectionLink {
  label: string;
  to: string;
}

/** A K-layout section: hairline, title (and one link), then the body. */
export function FrameSection({
  id,
  title,
  link,
  children,
}: {
  /** Stable id, used for `data-slot` and the heading's id. */
  id: string;
  title: string;
  link?: SectionLink;
  children: ReactNode;
}) {
  const headingId = `slot-${id}-h`;
  return (
    <section className="sec-block" aria-labelledby={headingId} data-slot={id}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          justifyContent: "space-between",
        }}
      >
        <h2 id={headingId} className="st" style={{ margin: 0 }}>
          {title}
        </h2>
        {link && (
          <Link className="lk" to={link.to}>
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** The neutral line in a section that isn't built on the web yet. */
export const NOT_YET_KEY = "webCoach:clientPage.notOnWeb";

/** A slot: the filled content, or the titled section with {@link NOT_YET_KEY}. */
export function Slot({
  id,
  title,
  link,
  content,
}: {
  id: string;
  title: string;
  link?: SectionLink;
  content: ReactNode | undefined;
}) {
  const t = useT();
  if (content != null) return <>{content}</>;
  return (
    <FrameSection id={id} title={title} link={link}>
      <p className="hint" style={{ margin: "2px 0 6px" }}>
        {t(NOT_YET_KEY)}
      </p>
    </FrameSection>
  );
}
