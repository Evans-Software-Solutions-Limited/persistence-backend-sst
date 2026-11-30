import type { ReactNode } from "react";
import type { RosterClient } from "../api/types";
import { FrameSection, Slot } from "./frame";

/**
 * PER-151: what other tickets put on the client's Overview (C3, K2a). Every
 * slot is optional; an empty one shows its titled section with a neutral
 * line. A filled slot replaces that section, heading included.
 */
export interface ClientOverviewSlots {
  /** PER-127: the "This week" band that leads the page (C10f), per area. */
  thisWeek?: ReactNode;
  /** PER-128: the AI weekly summary grid (headline, areas, "Worth a check-in"). */
  aiSummary?: ReactNode;
  /** Training · last 7 days: sessions, volume, the week strip. */
  lastSevenDays?: ReactNode;
  /** PER-142: Worked map, "Muscles hit · last 7 days", "+N more", PRs. */
  muscles?: ReactNode;
  /** Goal and weight trend. */
  body?: ReactNode;
  /** Nutrition · last 7 days against the set target, and meal plans. */
  nutrition?: ReactNode;
  /** Latest check-in, with Review. */
  checkIn?: ReactNode;
  /** Latest progress photos, with Compare. */
  photos?: ReactNode;
  /** Habits · 7 days. */
  habits?: ReactNode;
  /** Coach notes. */
  notes?: ReactNode;
}

/**
 * C3 Overview on the web (K2a / C3a): the "This week" band, then three
 * columns in the canvas order. Column 1: AI summary, training, muscles.
 * Column 2: programmes, body, nutrition. Column 3: check-in, photos, habits,
 * notes. Programmes shows the roster's programme today; the rest are slots.
 */
export function ClientOverviewView({
  client,
  slots = {},
}: {
  client: RosterClient;
  slots?: ClientOverviewSlots;
}) {
  const tab = (segment: string) => `/coach/clients/${client.id}/${segment}`;
  const training = { label: "Training", to: tab("training") };
  return (
    <div data-frame="client-overview">
      <Slot id="this-week" title="This week" content={slots.thisWeek} />
      <div className="grid-3" style={{ marginTop: 8 }}>
        <div>
          <Slot
            id="ai-summary"
            title="AI weekly summary"
            content={slots.aiSummary}
          />
          <Slot
            id="last-7-days"
            title="Training · last 7 days"
            link={training}
            content={slots.lastSevenDays}
          />
          <Slot
            id="muscles"
            title="Muscles · last 7 days"
            link={training}
            content={slots.muscles}
          />
        </div>
        <div>
          <FrameSection id="programmes" title="Programmes" link={training}>
            <p className="sub" style={{ margin: "4px 0 8px" }}>
              {client.programLabel ?? "No programme"}
            </p>
          </FrameSection>
          <Slot id="body" title="Body" content={slots.body} />
          <Slot
            id="nutrition"
            title="Nutrition · last 7 days"
            link={{ label: "Nutrition", to: tab("nutrition") }}
            content={slots.nutrition}
          />
        </div>
        <div>
          <Slot
            id="check-in"
            title="Latest check-in"
            link={{ label: "Check-ins", to: tab("check-ins") }}
            content={slots.checkIn}
          />
          <Slot
            id="photos"
            title="Progress photos"
            link={{ label: "Compare", to: tab("photos") }}
            content={slots.photos}
          />
          <Slot id="habits" title="Habits · 7 days" content={slots.habits} />
          <Slot id="notes" title="Coach notes" content={slots.notes} />
        </div>
      </div>
    </div>
  );
}
