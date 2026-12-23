import type { ReactNode } from "react";
import { useT } from "@/lib/useT";
import type { RosterClient } from "../api/types";
import { Slot } from "./frame";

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
  /** PER-221: "Expected this week" under the AI summary (C10f). */
  expectedThisWeek?: ReactNode;
  /** Training · last 7 days: sessions, volume, the days, the small map. */
  lastSevenDays?: ReactNode;
  /**
   * PER-142: the small Worked map, its top muscles and the PR line. PER-203
   * (K2a): drawn inside Training · last 7 days, not as its own section.
   */
  muscles?: ReactNode;
  /** PER-203: every programme the client is on, with Assign. */
  programmes?: ReactNode;
  /** Goal and weight trend. */
  body?: ReactNode;
  /** PER-219: Nutrition, days on target over the last 7 days, and plans. */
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
 * columns in the canvas order. Column 1: AI summary, Expected this week
 * (C10f, PER-221), training (with its small muscle map). Column 2: programmes, body, nutrition. Column 3:
 * check-in, photos, habits, notes.
 */
export function ClientOverviewView({
  client,
  slots = {},
}: {
  client: RosterClient;
  slots?: ClientOverviewSlots;
}) {
  const t = useT();
  const tab = (segment: string) => `/coach/clients/${client.id}/${segment}`;
  const training = { label: t("webCoach:say.training"), to: tab("training") };
  return (
    <div data-frame="client-overview">
      <Slot
        id="this-week"
        title={t("webCoach:clientPage.thisWeek")}
        content={slots.thisWeek}
      />
      <div className="grid-3 ov-grid">
        <div className="ov-col">
          <Slot
            id="ai-summary"
            title={t("webCoach:aiSummary.title")}
            content={slots.aiSummary}
          />
          <Slot
            id="expected-week"
            title={t("webCoach:expected.title")}
            content={slots.expectedThisWeek}
          />
          <Slot
            id="last-7-days"
            title={t("webCoach:clientPage.trainingLastSeven")}
            link={training}
            content={slots.lastSevenDays}
          />
        </div>
        <div className="ov-col">
          <Slot
            id="programmes"
            title={t("webCoach:say.programmes")}
            link={training}
            content={slots.programmes}
          />
          <Slot id="body" title={t("webCoach:say.body")} content={slots.body} />
          <Slot
            id="nutrition"
            title={t("webCoach:say.nutrition")}
            link={{ label: t("webCoach:say.nutrition"), to: tab("nutrition") }}
            content={slots.nutrition}
          />
        </div>
        <div className="ov-col">
          <Slot
            id="check-in"
            title={t("webCoach:clientPage.latestCheckIn")}
            link={{ label: t("webCoach:say.checkIns"), to: tab("check-ins") }}
            content={slots.checkIn}
          />
          <Slot
            id="photos"
            title={t("webCoach:say.progressPhotos")}
            link={{
              label: t("webCoach:clientPage.compare"),
              to: tab("photos"),
            }}
            content={slots.photos}
          />
          <Slot
            id="habits"
            title={t("webCoach:clientPage.habitsSeven")}
            content={slots.habits}
          />
          <Slot
            id="notes"
            title={t("webCoach:clientPage.coachNotes")}
            content={slots.notes}
          />
        </div>
      </div>
    </div>
  );
}
