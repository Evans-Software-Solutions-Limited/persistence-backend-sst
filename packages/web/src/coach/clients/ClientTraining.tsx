import type { ReactNode } from "react";
import { useT } from "@/lib/useT";
import type { RosterClient } from "../api/types";
import { FrameSection, Slot } from "./frame";

/**
 * PER-151: what other tickets put on the client's Training tab (C3.1, K3a).
 * Every slot is optional; an empty one shows its titled section with a
 * neutral line. A filled slot replaces that section, heading included.
 */
export interface ClientTrainingSlots {
  /** PER-140: programmes in order with Next, single workouts, Start session. */
  programmes?: ReactNode;
  /** Last 7 days: the week strip, sessions and totals. */
  lastSevenDays?: ReactNode;
  /** Coach changes to the programme. */
  coachChanges?: ReactNode;
  /** PER-142: Worked / Strength · 4 weeks map, muscles hit, PRs carousel. */
  muscles?: ReactNode;
  /** Records. */
  records?: ReactNode;
}

/**
 * C3.1 Training on the web (K3a / C3.1a), PER-204: three columns, as the
 * canvas draws them: programmes | last 7 days and coach changes | muscles
 * (then records). Until PER-140 fills it, Programmes shows the roster's
 * programme.
 */
export function ClientTrainingView({
  client,
  slots = {},
}: {
  client: RosterClient;
  slots?: ClientTrainingSlots;
}) {
  const t = useT();
  return (
    <div className="grid-k3" data-frame="client-training">
      <div>
        {slots.programmes ?? (
          <FrameSection id="programmes" title={t("webCoach:say.programmes")}>
            <p className="sub" style={{ margin: "4px 0 8px" }}>
              {client.programLabel ?? t("webCoach:say.noProgramme")}
            </p>
          </FrameSection>
        )}
      </div>
      <div>
        <Slot
          id="last-7-days"
          title={t("webCoach:clientPage.lastSeven")}
          content={slots.lastSevenDays}
        />
        <Slot
          id="coach-changes"
          title={t("webCoach:clientPage.coachChanges")}
          content={slots.coachChanges}
        />
      </div>
      <div>
        <Slot
          id="muscles"
          title={t("webCoach:clientPage.muscles")}
          content={slots.muscles}
        />
        <Slot
          id="records"
          title={t("webCoach:clientPage.records")}
          content={slots.records}
        />
      </div>
    </div>
  );
}
